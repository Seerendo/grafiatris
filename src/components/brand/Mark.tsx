/** A graph with a pulse through it. Its colour is that of the theme (`--color-mark`). */
export function Mark({ className = "size-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <g
        fill="none"
        stroke="var(--color-mark)"
        strokeWidth="1.15"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M10.8 6h10.4l5.2 10-5.2 10H10.8L5.6 16Z" />
        <path d="M5.6 16H11l2.7-5.5 3.6 10.6L20 16h6.4" />
      </g>
      <g fill="var(--color-mark)">
        <circle cx="10.8" cy="6" r="1.65" />
        <circle cx="21.2" cy="6" r="1.65" />
        <circle cx="26.4" cy="16" r="1.65" />
        <circle cx="21.2" cy="26" r="1.65" />
        <circle cx="10.8" cy="26" r="1.65" />
        <circle cx="5.6" cy="16" r="1.65" />
      </g>
    </svg>
  );
}
