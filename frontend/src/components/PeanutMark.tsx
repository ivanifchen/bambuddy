// peanut's 🥜 (the peanut homepage's icon), shown beside Bambuddy's logo to mark
// this fork's build.
export function PeanutMark({ className = '' }: { className?: string }) {
  return (
    <span role="img" aria-label="peanut" title="peanut" className={`leading-none select-none ${className}`}>
      🥜
    </span>
  );
}
