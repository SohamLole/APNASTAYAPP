"use client";
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="admin-panel" role="alert">
      <h2>Property operations could not be loaded</h2>
      <p>
        The server couldn’t load these records. Try again. If the problem
        continues, share the reference below with support.
      </p>
      {error.digest && <p>Reference: {error.digest}</p>}
      <button className="admin-button" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
