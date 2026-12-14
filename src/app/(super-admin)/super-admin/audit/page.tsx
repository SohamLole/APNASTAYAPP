import Link from "next/link";
import {
  BusinessHeader,
  Pagination,
  TimeStamp,
  label,
} from "@/frontend/components/super-admin/ui";
import {
  getAuditLog,
  type SearchParams,
} from "@/server/repositories/super-admin";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const data = await getAuditLog(params);
  const query = new URLSearchParams(
    Object.entries(params).filter(([, value]) => typeof value === "string") as [
      string,
      string,
    ][],
  );
  return (
    <div className="sa-page">
      <BusinessHeader
        eyebrow="Append-only record"
        title="Audit Logs"
        description="Safe, redacted activity metadata for APNASTAY business and owned-property contexts. Events cannot be edited or deleted."
      />
      <form className="sa-toolbar audit" method="get">
        <label>
          <span>From</span>
          <input type="date" name="from" defaultValue={data.from} />
        </label>
        <label>
          <span>To</span>
          <input type="date" name="to" defaultValue={data.to} />
        </label>
        <label>
          <span>Property</span>
          <select name="property" defaultValue={data.propertyId}>
            <option value="">All / business context</option>
            {data.properties.map((property) => (
              <option key={property.id} value={property.id}>
                {property.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Actor</span>
          <select name="actor" defaultValue={data.actor}>
            <option value="">All actors</option>
            {data.actors.map((actor) => (
              <option key={actor.id} value={actor.id}>
                {actor.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Event type</span>
          <select name="action" defaultValue={data.action}>
            <option value="">All events</option>
            {data.actions.map((action) => (
              <option key={action} value={action}>
                {label(action)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Resource</span>
          <input
            name="resource"
            defaultValue={data.resource}
            placeholder="Type or safe reference"
          />
        </label>
        <button className="sa-button" type="submit">
          Filter
        </button>
        <Link href="/super-admin/audit">Clear</Link>
      </form>
      <section className="sa-panel wide">
        <div className="sa-section-heading">
          <h2>{data.count} events</h2>
          <span>Redacted structured metadata</span>
        </div>
        <div className="sa-table-wrap">
          <table className="sa-table audit">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Property / context</th>
                <th>Resource</th>
                <th>Safe metadata</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((event) => {
                const metadata =
                  event.metadata &&
                  typeof event.metadata === "object" &&
                  !Array.isArray(event.metadata)
                    ? Object.entries(event.metadata as Record<string, unknown>)
                    : [];
                return (
                  <tr key={event.id}>
                    <td data-label="Timestamp">
                      <TimeStamp value={event.createdAt} />
                    </td>
                    <td data-label="Actor">{event.actor?.name ?? "System"}</td>
                    <td data-label="Action">
                      <strong>{label(event.action)}</strong>
                    </td>
                    <td data-label="Property / context">
                      {event.property?.name ?? "APNASTAY business"}
                    </td>
                    <td data-label="Resource">
                      <span>{event.subjectType}</span>
                      <small>{event.subjectId}</small>
                    </td>
                    <td data-label="Safe metadata">
                      {metadata.length
                        ? metadata.map(([key, value]) => (
                            <span className="sa-metadata" key={key}>
                              {label(key)}: {String(value)}
                            </span>
                          ))
                        : "—"}
                    </td>
                  </tr>
                );
              })}
              {!data.rows.length && (
                <tr>
                  <td className="sa-empty" colSpan={6}>
                    No audit events match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <Pagination
        page={data.page}
        count={data.count}
        pageSize={50}
        href={(next) => {
          query.set("page", String(next));
          return `?${query}`;
        }}
      />
    </div>
  );
}
