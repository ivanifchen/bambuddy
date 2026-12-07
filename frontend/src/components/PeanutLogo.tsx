// peanut's branding for this fork, in place of Bambuddy's logo: the 🥜 from the
// peanut homepage and the app's name. The tab title and icon are in index.html.
const APP_NAME = 'Peabambuddy';

interface PeanutLogoProps {
  size: 'sm' | 'lg';
  iconOnly?: boolean;
  className?: string;
}

export function PeanutLogo({ size, iconOnly = false, className = '' }: PeanutLogoProps) {
  return (
    <div role="img" aria-label={APP_NAME} className={`flex items-center gap-2 select-none ${className}`}>
      <span aria-hidden="true" className={`leading-none ${size === 'lg' ? 'text-3xl' : 'text-2xl'}`}>
        🥜
      </span>
      {!iconOnly && (
        <span
          className={`font-bold tracking-tight ${size === 'lg' ? 'text-2xl' : 'text-xl'}`}
          style={{ color: 'var(--text-primary)' }}
        >
          {APP_NAME}
        </span>
      )}
    </div>
  );
}
