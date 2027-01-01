/** The wordmark's disc: the moon over the sun, as in public/icon.svg. The ring shows the sun on a field of its colour. */
export function Mark() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="15" fill="var(--sun)" stroke="var(--on-field)" strokeWidth="1.5" />
      <circle cx="13" cy="18" r="11" fill="var(--moon)" />
    </svg>
  );
}
