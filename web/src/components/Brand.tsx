/** The TirelessInvest mark and wordmark: an accent ring with a rising benchmark-amber line. */
export function Brand({ size = 26 }: { size?: number }) {
  return (
    <>
      <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
        <circle cx="13" cy="13" r="12" fill="none" stroke="var(--acc)" strokeWidth="2" />
        <path d="M6 16 L11 11 L14 14 L20 8" stroke="var(--bm)" strokeWidth="2.2" fill="none"
          strokeLinecap="round" />
      </svg>
      <span>
        TIRELESS<span className="brand-accent">INVEST</span>
      </span>
    </>
  );
}
