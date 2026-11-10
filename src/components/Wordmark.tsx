/** "mastipop" with the o drawn as a pink balloon (docs/design-tokens.md § Logo). */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex items-end font-display text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink ${className}`}
      aria-label="MastiPop"
      role="img"
    >
      <span aria-hidden="true">mastip</span>
      <svg aria-hidden="true" width="15" height="22" viewBox="0 0 14.6 21.3" className="mx-px translate-y-[6px]">
        <circle cx="7.28" cy="7.28" r="7.28" fill="#D6336C" />
        <circle cx="4.5" cy="4.4" r="1.5" fill="#FFFFFF" fillOpacity="0.5" />
        <path d="M7.28 14.56c-1.1 2.3 1.1 4 0 6.6" stroke="#2B1A12" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </svg>
      <span aria-hidden="true">p</span>
    </span>
  );
}
