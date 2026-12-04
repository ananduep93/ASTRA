// Shown instantly while an admin page loads, so every click gets immediate feedback.
export default function Loading() {
  return (
    <div className="adm-loading" role="status" aria-live="polite">
      <span className="adm-spinner" aria-hidden="true" /> Loading…
    </div>
  );
}
