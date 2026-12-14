import type { occupancy } from "@/domain/admin/domain";
import { Status } from "./ui";
export function OccupancySummary({
  summary,
}: {
  summary: ReturnType<typeof occupancy>;
}) {
  return (
    <section className="occupancy-summary" aria-label="Current occupancy">
      <div className="occupancy-number">
        <span className="admin-eyebrow">LIVE OCCUPANCY</span>
        <strong>
          {summary.percent}
          <small>%</small>
        </strong>
        <span>
          {summary.OCCUPIED} of {summary.operational} operational beds
        </span>
      </div>
      <div className="occupancy-counts">
        {(
          [
            "OCCUPIED",
            "VACANT",
            "RESERVED",
            "MAINTENANCE",
            "UNAVAILABLE",
          ] as const
        ).map((s) => (
          <div key={s}>
            <Status value={s} />
            <strong data-testid={`count-${s}`}>{summary[s]}</strong>
          </div>
        ))}
      </div>
      <p className="occupancy-definition">
        Occupied ÷ (occupied + vacant + reserved). Maintenance and unavailable
        beds are excluded. {summary.total} beds configured.
      </p>
    </section>
  );
}
