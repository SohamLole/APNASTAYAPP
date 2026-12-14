import Link from "next/link";
export default function NotFound() {
  return (
    <section className="admin-panel">
      <h1>Record unavailable</h1>
      <p className="admin-help">
        This record is not available in your property workspace.
      </p>
      <Link className="admin-button" href="/admin/tenants">
        Return to tenants
      </Link>
    </section>
  );
}
