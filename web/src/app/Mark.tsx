/**
 * The wordmark's disc: the moon over the sun, drawn as in public/icon.svg. The sun is pale here, because the field has
 * the icon's amber. In private mode only the ring is left.
 */
export function Mark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="15" fill="var(--ground)" />
      <circle cx="13" cy="18" r="11" fill="var(--moon)" />
      <circle cx="16" cy="16" r="15" fill="none" stroke="var(--on-field)" strokeWidth="1.5" />
    </svg>
  );
}
