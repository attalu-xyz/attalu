/** The wordmark's disc: the moon almost over the sun. public/icon.svg is the same, in the colours of day. */
export function Mark() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <circle cx="14" cy="14" r="13" fill="var(--ground)" />
      <circle cx="12" cy="16" r="11" fill="var(--moon)" />
      <circle cx="14" cy="14" r="13" fill="none" stroke="var(--on-field)" strokeWidth="1.5" />
    </svg>
  );
}
