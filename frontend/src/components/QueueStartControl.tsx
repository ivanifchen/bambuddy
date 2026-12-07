import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Hand, Loader2, Play, X } from 'lucide-react';
import type { PrintQueueItem } from '../api/client';
import { parseUTCDate, toDateTimeLocalValue, type TimeFormat } from '../utils/date';
import { isPlaceholderDate } from '../utils/amsHelpers';
import {
  formatStartTime,
  formatTimeUntil,
  nextOccurrence,
  recentStartTimes,
  rememberStartTime,
  resolveTypedStart,
} from '../utils/startTime';

/** What the user picked for when a queued job starts. */
export type StartChoice =
  | { kind: 'now' }
  | { kind: 'at'; at: Date }
  | { kind: 'hold' };

interface QueueStartControlProps {
  item: Pick<PrintQueueItem, 'id' | 'manual_start' | 'scheduled_time'>;
  timeFormat: TimeFormat;
  /** The viewer may change this job. Otherwise the status is shown read-only. */
  canChange: boolean;
  /** The viewer's jobs wait for staff review (#1620): they may set a time but
   *  can neither release the job nor hold it, since it is held already. */
  awaitingReview: boolean;
  onChange: (choice: StartChoice) => void;
  busy?: boolean;
}

const EDGE = 8;
const PANEL_WIDTH = 304;

/**
 * The queue card's "when does this start" status, which is also the control
 * that changes it. Each choice saves at once.
 *
 * It replaces the edit dialog's ASAP / Queue / Schedule tabs for existing jobs.
 * There, the "wait for me" checkbox only existed on one tab, so unticking it
 * and moving to Schedule saved the job still waiting, and it took a save on
 * each tab to get a job onto a timer.
 */
export function QueueStartControl({
  item,
  timeFormat,
  canChange,
  awaitingReview,
  onChange,
  busy = false,
}: QueueStartControlProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [typed, setTyped] = useState('');
  const [draft, setDraft] = useState<Date | null>(null);
  const [pickedPast, setPickedPast] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const scheduled =
    item.scheduled_time && !isPlaceholderDate(item.scheduled_time) ? parseUTCDate(item.scheduled_time) : null;
  const held = item.manual_start;
  const overdue = !held && scheduled != null && scheduled.getTime() - Date.now() < -60_000;

  let label: string;
  let Icon = Clock;
  let tone = 'bg-bambu-dark text-bambu-gray border-bambu-dark-tertiary';
  if (held) {
    Icon = Hand;
    tone =
      'bg-purple-50 dark:bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-500/20';
    label = awaitingReview ? t('queue.badges.awaitingReview') : t('queue.when.waitingForYou');
    if (scheduled) label += ` · ${formatStartTime(scheduled, timeFormat, t, new Date())}`;
  } else if (overdue) {
    tone =
      'bg-yellow-50 dark:bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-500/20';
    label = t('queue.time.overdue');
  } else if (scheduled) {
    Icon = Calendar;
    tone = 'bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-500/20';
    label = t('queue.when.startsAt', { time: formatStartTime(scheduled, timeFormat, t, new Date()) });
  } else {
    label = t('queue.time.whenFree');
  }
  const title = scheduled && scheduled.getTime() > Date.now()
    ? t('queue.when.inDuration', { duration: formatTimeUntil(scheduled, new Date()) })
    : undefined;

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const screenWidth = document.documentElement.clientWidth || window.innerWidth;
    const width = Math.min(PANEL_WIDTH, screenWidth - 2 * EDGE);
    const height = panelRef.current?.offsetHeight ?? 0;
    const below = window.innerHeight - rect.bottom;
    const flip = below < height + EDGE && rect.top > below;
    setCoords({
      top: flip ? Math.max(EDGE, rect.top - height - 4) : rect.bottom + 4,
      left: Math.max(EDGE, Math.min(rect.left, screenWidth - EDGE - width)),
      width,
    });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place, typed, draft]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    // "Today" and "in 3h" are read against this, so keep it current while open.
    const tick = window.setInterval(() => setNow(new Date()), 30_000);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  const openPanel = () => {
    setNow(new Date());
    setTyped('');
    setDraft(null);
    setPickedPast(false);
    setOpen(true);
  };

  const choose = (choice: StartChoice) => {
    if (choice.kind === 'at') rememberStartTime(choice.at);
    setOpen(false);
    onChange(choice);
  };

  const handleTyped = (value: string) => {
    setTyped(value);
    setPickedPast(false);
    setDraft(resolveTypedStart(value, new Date(), timeFormat));
  };

  const handlePicked = (value: string) => {
    const at = value ? new Date(value) : null;
    if (!at || isNaN(at.getTime())) return;
    setTyped('');
    if (at.getTime() <= Date.now()) {
      setDraft(null);
      setPickedPast(true);
      return;
    }
    setPickedPast(false);
    setDraft(at);
  };

  const shiftDay = (days: number) => {
    if (!draft) return;
    const next = new Date(draft);
    next.setDate(next.getDate() + days);
    if (next.getTime() > Date.now()) setDraft(next);
  };

  const canGoEarlier = draft != null && draft.getTime() - 86_400_000 > now.getTime();
  const inOneHour = new Date(now.getTime() + 60 * 60_000);
  inOneHour.setSeconds(0, 0);
  const quickTimes = recentStartTimes().map((clock) => nextOccurrence(clock, now));

  const pill = (
    <>
      {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Icon className="w-3 h-3" />}
      <span className="truncate">{label}</span>
      {canChange && <ChevronDown className="w-3 h-3 opacity-70" />}
    </>
  );
  const pillClass = `inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full border text-[11px] sm:text-xs ${tone}`;

  if (!canChange) {
    return (
      <span className={pillClass} title={title} data-testid="queue-start-status">
        {pill}
      </span>
    );
  }

  const optionClass =
    'w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left text-white hover:bg-bambu-dark-tertiary';
  const chipClass =
    'px-2 py-1 rounded-full border border-bambu-dark-tertiary text-xs text-white hover:border-bambu-green hover:text-bambu-green';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${pillClass} hover:brightness-110 focus:outline-none focus:ring-1 focus:ring-bambu-green disabled:opacity-60`}
        onClick={() => (open ? setOpen(false) : openPanel())}
        disabled={busy}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title ?? t('queue.when.change')}
        data-testid="queue-start-status"
      >
        {pill}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={t('queue.when.change')}
            className="fixed z-[60] rounded-lg border border-bambu-dark-tertiary bg-bambu-dark-secondary p-2 shadow-xl space-y-2"
            style={coords ? { top: coords.top, left: coords.left, width: coords.width } : { visibility: 'hidden', top: 0, left: 0 }}
          >
            <div className="space-y-0.5">
              {awaitingReview ? (
                scheduled && (
                  <button type="button" className={optionClass} onClick={() => choose({ kind: 'now' })}>
                    <X className="w-4 h-4 text-bambu-gray" />
                    <span className="flex-1">{t('queue.when.clearTime')}</span>
                  </button>
                )
              ) : (
                <>
                  <button type="button" className={optionClass} onClick={() => choose({ kind: 'now' })}>
                    <Play className="w-4 h-4 text-bambu-green" />
                    <span className="flex-1">{t('queue.when.startNow')}</span>
                    {!held && !scheduled && <Check className="w-4 h-4 text-bambu-green" />}
                  </button>
                  <button type="button" className={optionClass} onClick={() => choose({ kind: 'hold' })}>
                    <Hand className="w-4 h-4 text-purple-700 dark:text-purple-400" />
                    <span className="flex-1">{t('queue.when.hold')}</span>
                    {held && <Check className="w-4 h-4 text-bambu-green" />}
                  </button>
                </>
              )}
            </div>

            <div className="border-t border-bambu-dark-tertiary pt-2 space-y-2">
              <div className="flex items-center gap-1.5 px-1 text-xs text-bambu-gray">
                <Calendar className="w-3.5 h-3.5" />
                <span className="flex-1">{t('queue.when.startAt')}</span>
                {!held && scheduled && <Check className="w-4 h-4 text-bambu-green" />}
              </div>
              <div className="flex flex-wrap gap-1.5 px-1">
                <button type="button" className={chipClass} onClick={() => choose({ kind: 'at', at: inOneHour })}>
                  {t('queue.when.inOneHour')}
                </button>
                {quickTimes.map((at) => (
                  <button
                    key={at.getTime()}
                    type="button"
                    className={chipClass}
                    onClick={() => choose({ kind: 'at', at })}
                  >
                    {formatStartTime(at, timeFormat, t, now)}
                  </button>
                ))}
              </div>
              <form
                className="flex gap-1.5 px-1"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft) choose({ kind: 'at', at: draft });
                }}
              >
                <input
                  type="text"
                  value={typed}
                  onChange={(e) => handleTyped(e.target.value)}
                  placeholder={t('queue.when.typePlaceholder')}
                  aria-label={t('queue.when.typePlaceholder')}
                  // A phone would raise its keyboard over the choices above.
                  autoFocus={typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches}
                  className="flex-1 min-w-0 px-2 py-1.5 bg-bambu-dark border border-bambu-dark-tertiary rounded-md text-sm text-white focus:outline-none focus:border-bambu-green"
                />
                <button
                  type="submit"
                  disabled={!draft}
                  className="px-3 py-1.5 rounded-md bg-bambu-green text-white text-sm disabled:opacity-40"
                >
                  {t('queue.when.set')}
                </button>
              </form>
              {draft ? (
                <div className="flex items-center gap-1 px-1 text-xs" data-testid="queue-start-preview">
                  <button
                    type="button"
                    onClick={() => shiftDay(-1)}
                    disabled={!canGoEarlier}
                    aria-label={t('queue.when.dayEarlier')}
                    className="p-0.5 rounded text-bambu-gray hover:text-white disabled:opacity-30"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="flex-1 text-center text-white">
                    {formatStartTime(draft, timeFormat, t, now)}
                    <span className="text-bambu-gray">
                      {' · '}
                      {t('queue.when.inDuration', { duration: formatTimeUntil(draft, now) })}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => shiftDay(1)}
                    aria-label={t('queue.when.dayLater')}
                    className="p-0.5 rounded text-bambu-gray hover:text-white"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                (typed.trim() || pickedPast) && (
                  <p className="px-1 text-xs text-red-700 dark:text-red-400">
                    {pickedPast ? t('queue.when.timePassed') : t('queue.when.unreadable')}
                  </p>
                )
              )}
              <label className="flex items-center gap-1.5 px-1 text-xs text-bambu-gray">
                <span>{t('queue.when.pickDate')}</span>
                <input
                  type="datetime-local"
                  min={toDateTimeLocalValue(now)}
                  onChange={(e) => handlePicked(e.target.value)}
                  className="flex-1 min-w-0 px-1.5 py-1 bg-bambu-dark border border-bambu-dark-tertiary rounded-md text-xs text-white focus:outline-none focus:border-bambu-green dark:[color-scheme:dark]"
                />
              </label>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
