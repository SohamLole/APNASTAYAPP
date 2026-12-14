"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import type { AdminInventory } from "@/server/repositories/admin";
import { bedStates, label } from "@/domain/admin/domain";
import { Day, Status, Empty } from "./ui";
export function OccupancyMap({ inventory }: { inventory: AdminInventory }) {
  const [buildingId, setBuilding] = useState(inventory.buildings[0]?.id ?? "");
  const building =
    inventory.buildings.find((b) => b.id === buildingId) ??
    inventory.buildings[0];
  const [floorId, setFloor] = useState("");
  const floor =
    building?.floors.find((f) => f.id === floorId) ?? building?.floors[0];
  const [filter, setFilter] = useState("ALL"),
    [search, setSearch] = useState("");
  type Room = NonNullable<typeof floor>["rooms"][number];
  const [selection, setSelection] = useState<{
    bed: Room["beds"][number];
    room: Room;
  } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const rooms =
    floor?.rooms.filter(
      (r) =>
        r.name.toLowerCase().includes(search.toLowerCase()) &&
        (filter === "ALL" || r.beds.some((b) => b.state === filter)),
    ) ?? [];
  return (
    <section aria-label="Visual bed occupancy" className="bed-map">
      <div className="map-location">
        {inventory.buildings.length > 1 ? (
          <label>
            Building
            <select
              value={building?.id}
              onChange={(e) => {
                setBuilding(e.target.value);
                setFloor("");
              }}
            >
              {inventory.buildings.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.status === "INACTIVE" ? " · Inactive" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <h2>{building?.name ?? "Your inventory"}</h2>
        )}
        <div className="floor-tabs" aria-label="Floors">
          {building?.floors.map((f) => (
            <button
              className="admin-button"
              key={f.id}
              aria-pressed={floor?.id === f.id}
              onClick={() => setFloor(f.id)}
            >
              {f.name}
              {f.status === "INACTIVE" && " · Inactive"}
            </button>
          ))}
        </div>
      </div>
      <div className="map-filters">
        <div className="state-filters" aria-label="Bed status filters">
          {["ALL", ...bedStates].map((s) => (
            <button
              key={s}
              aria-pressed={filter === s}
              onClick={() => setFilter(s)}
            >
              {label(s)}
            </button>
          ))}
        </div>
        <label>
          Room search
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Room number"
          />
        </label>
      </div>
      <div className="map-caption">
        <span>
          {floor?.name ?? "No floors configured"} · {rooms.length} rooms shown
        </span>
        <span>Select a bed to inspect its stay</span>
      </div>
      <div className="room-grid">
        {rooms.map((r) => (
          <article className="room-card" key={r.id}>
            <header>
              <div>
                <h3>Room {r.name}</h3>
                <p>{r.roomType.name}</p>
              </div>
              <span className="room-ratio">
                {r.beds.filter((b) => b.state === "OCCUPIED").length}
                <small>/{r.capacity}</small>
              </span>
            </header>
            <div className="bed-positions">
              {r.beds
                .filter((b) => filter === "ALL" || b.state === filter)
                .map((b) => (
                  <button
                    key={b.id}
                    className={`bed-position status-${b.state.toLowerCase()}`}
                    aria-label={`Room ${r.name}, Bed ${b.bedCode}, ${label(b.state)}`}
                    aria-pressed={selection?.bed.id === b.id}
                    onClick={() => {
                      setSelection({ bed: b, room: r });
                      dialog.current?.showModal();
                    }}
                  >
                    <span aria-hidden="true" className="bed-marker">
                      ▰
                    </span>
                    <strong>{b.bedCode}</strong>
                    <span>{label(b.state)}</span>
                  </button>
                ))}
            </div>
            <footer>
              <Status value={r.status} />
              <Link href={`/admin/occupancy/manage?room=${r.id}`}>
                Manage room
              </Link>
            </footer>
          </article>
        ))}
      </div>
      {!rooms.length && (
        <Empty
          title={
            floor?.rooms.length
              ? "No rooms match these filters"
              : "No rooms configured"
          }
        >
          {floor?.rooms.length ? (
            "Try another status, floor, or room number."
          ) : (
            <Link href="/admin/occupancy/manage">
              Add your first room and beds.
            </Link>
          )}
        </Empty>
      )}
      <dialog
        ref={dialog}
        className="admin-drawer"
        onClose={() => setSelection(null)}
        aria-labelledby="bed-detail-title"
      >
        <div className="drawer-heading">
          <span className="admin-eyebrow">BED DETAILS</span>
          <button
            className="admin-button"
            onClick={() => dialog.current?.close()}
            aria-label="Close bed details"
          >
            Close ×
          </button>
        </div>
        {selection && (
          <>
            <h2 id="bed-detail-title">
              Room {selection.room.name} · Bed {selection.bed.bedCode}
            </h2>
            <p>
              {building?.name} / {floor?.name}
            </p>
            <Status value={selection.bed.state} />
            <div className="bed-detail-body">
              {selection.bed.resident ? (
                <>
                  <h3>{selection.bed.resident.name}</h3>
                  <Status value={selection.bed.resident.lifecycle} />
                  <dl>
                    <dt>Checked in</dt>
                    <dd>
                      <Day value={selection.bed.resident.checkIn} />
                    </dd>
                    <dt>Expected checkout</dt>
                    <dd>
                      <Day value={selection.bed.resident.checkout} />
                    </dd>
                  </dl>
                  <Link
                    className="admin-button"
                    href={`/admin/tenants/${selection.bed.resident.tenantId}`}
                  >
                    Open resident profile
                  </Link>
                </>
              ) : selection.bed.booking ? (
                <>
                  <h3>{selection.bed.booking.name}</h3>
                  <dl>
                    <dt>Planned check-in</dt>
                    <dd>
                      <Day value={selection.bed.booking.checkIn} />
                    </dd>
                    <dt>Expected checkout</dt>
                    <dd>
                      <Day value={selection.bed.booking.checkout} />
                    </dd>
                  </dl>
                  <Link
                    className="admin-button"
                    href="/admin/bookings?status=CONFIRMED"
                  >
                    Manage reservation
                  </Link>
                </>
              ) : (
                <>
                  <h3>
                    {selection.bed.state === "VACANT"
                      ? "Ready for a resident"
                      : "Unavailable for assignment"}
                  </h3>
                  <p>
                    {selection.bed.state === "VACANT"
                      ? "This bed is currently eligible for a booking. Availability is checked again when you save."
                      : "Review the bed, room, floor and building availability before assigning a resident."}
                  </p>
                  <Link
                    className="admin-button"
                    href={
                      selection.bed.state === "VACANT"
                        ? "/admin/bookings/new"
                        : "/admin/occupancy/manage"
                    }
                  >
                    {selection.bed.state === "VACANT"
                      ? "Create booking"
                      : "Manage inventory"}
                  </Link>
                </>
              )}
            </div>
          </>
        )}
      </dialog>
    </section>
  );
}
