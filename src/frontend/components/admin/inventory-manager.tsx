"use client";
import { useState } from "react";
import type { AdminInventory } from "@/server/repositories/admin";
import { MutationForm, type Field } from "./mutation-form";
import { label } from "@/domain/admin/domain";
const opts = (values: string[]) =>
  values.map((v) => ({ value: v, label: label(v) }));
export function InventoryManager({
  inventory,
  initialRoom,
  initialLevel,
}: {
  inventory: AdminInventory;
  initialRoom?: string;
  initialLevel?: string;
}) {
  const [kind, setKind] = useState(
      initialRoom ? "room" : initialLevel === "room" ? "room" : "building",
    ),
    [selected, setSelected] = useState(initialRoom ?? "");
  const floors = inventory.buildings.flatMap((b) =>
    b.floors.map((f) => ({
      ...f,
      buildingId: b.id,
      caption: `${b.name} / ${f.name}`,
    })),
  );
  const rooms = floors.flatMap((f) =>
    f.rooms.map((r) => ({
      ...r,
      floorId: f.id,
      caption: `${f.caption} / ${r.name}`,
    })),
  );
  const beds = rooms.flatMap((r) =>
    r.beds.map((b) => ({
      ...b,
      roomId: r.id,
      caption: `${r.caption} / ${b.bedCode}`,
    })),
  );
  const lists: Record<
    string,
    { id: string; name?: string; caption?: string }[]
  > = {
    building: inventory.buildings,
    floor: floors,
    room: rooms,
    bed: beds,
    roomType: [],
  };
  const b = inventory.buildings.find((b) => b.id === selected),
    f = floors.find((f) => f.id === selected),
    r = rooms.find((r) => r.id === selected),
    bed = beds.find((b) => b.id === selected);
  const text = (
    name: string,
    label: string,
    value?: string | number | null,
  ): Field => ({ name, label, value, required: true });
  const select = (
    name: string,
    label: string,
    options: { value: string; label: string }[],
    value?: string,
  ): Field => ({
    name,
    label,
    type: "select",
    options,
    value: value ?? options[0]?.value,
    required: true,
  });
  const status = (values: string[], value = "ACTIVE") =>
    select("status", "Operational availability", opts(values), value);
  let fields: Field[] = [],
    fixed: Record<string, unknown> = {
      action: `${kind}.${kind === "roomType" ? "create" : "save"}`,
      ...(selected ? { id: selected } : {}),
    };
  if (kind === "building")
    fields = [
      text("name", "Building name", b?.name),
      text("code", "Building code", b?.code),
      {
        ...text("sortOrder", "Display order", b?.sortOrder ?? 0),
        type: "number",
      },
      status(["ACTIVE", "INACTIVE"], b?.status),
    ];
  if (kind === "floor")
    fields = [
      select(
        "buildingId",
        "Building",
        inventory.buildings.map((b) => ({ value: b.id, label: b.name })),
        f?.buildingId,
      ),
      text("name", "Floor label", f?.name),
      { ...text("number", "Floor number", f?.number ?? 1), type: "number" },
      {
        ...text("sortOrder", "Display order", f?.sortOrder ?? 0),
        type: "number",
      },
      status(["ACTIVE", "INACTIVE"], f?.status),
    ];
  if (kind === "roomType")
    fields = [
      text("name", "Type name"),
      {
        ...text("slug", "Type code"),
        pattern: "[a-z0-9-]+",
        hint: "Lowercase letters, numbers and hyphens.",
      },
      {
        ...text("sharingCapacity", "Sharing capacity", 2),
        type: "number",
        min: 1,
        max: 20,
      },
    ];
  if (kind === "room") {
    fields = [
      select(
        "floorId",
        "Floor",
        floors.map((f) => ({ value: f.id, label: f.caption })),
        r?.floorId,
      ),
      text("name", "Room number / name", r?.name),
      select(
        "roomTypeId",
        "Room type",
        inventory.types.map((t) => ({
          value: t.id,
          label: `${t.name} · ${t.sharingCapacity} beds`,
        })),
        r?.roomTypeId,
      ),
      {
        ...text(
          "capacity",
          "Capacity",
          r?.capacity ?? inventory.types[0]?.sharingCapacity ?? 1,
        ),
        type: "number",
        min: 1,
        max: 20,
        hint: "Must match the selected room type.",
      },
      {
        name: "monthlyRent",
        label: "Monthly rent (₹)",
        value: r?.monthlyRent,
        pattern: "[0-9]+([.][0-9]{1,2})?",
        hint: "Optional override; uses the room type rent when empty.",
      },
      {
        name: "deposit",
        label: "Deposit (₹)",
        value: r?.deposit,
        pattern: "[0-9]+([.][0-9]{1,2})?",
      },
      status(["ACTIVE", "MAINTENANCE", "UNAVAILABLE", "INACTIVE"], r?.status),
      {
        name: "isPublic",
        label: "Include room in public inventory",
        type: "checkbox",
        value: r?.isPublic ?? false,
      },
    ];
    fixed = {
      ...fixed,
      amenityIds: r?.amenities.map((a) => a.amenityId) ?? [],
    };
  }
  if (kind === "bed")
    fields = [
      select(
        "roomId",
        "Room",
        rooms.map((r) => ({ value: r.id, label: r.caption })),
        bed?.roomId,
      ),
      text("bedCode", "Bed code", bed?.bedCode),
      {
        ...text("sortOrder", "Display order", bed?.sortOrder ?? 0),
        type: "number",
      },
      select(
        "status",
        "Operational availability",
        [
          {
            value: "VACANT",
            label: "Available (occupancy is derived from stays)",
          },
          ...opts(["MAINTENANCE", "UNAVAILABLE"]),
        ],
        bed?.operationalStatus ?? "VACANT",
      ),
    ];
  return (
    <section className="admin-panel">
      <div className="admin-toolbar">
        <label>
          Inventory level
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setSelected("");
            }}
          >
            {["building", "floor", "room", "bed", "roomType"].map((k) => (
              <option key={k} value={k}>
                {k === "roomType" ? "Room type" : label(k)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Record
          <select
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">Create new</option>
            {lists[kind].map((item) => (
              <option key={item.id} value={item.id}>
                {item.caption ?? item.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <h2>
        {selected ? "Edit" : "Add"} {kind === "roomType" ? "room type" : kind}
      </h2>
      <p className="admin-help">
        Archive buildings, floors and rooms using Inactive. For beds, use
        Unavailable. Occupied and reserved inventory must be released through
        its stay or booking.
      </p>
      <MutationForm
        key={`${kind}-${selected}`}
        fields={fields}
        fixed={fixed}
        numeric={["sortOrder", "number", "capacity", "sharingCapacity"]}
        nullable={["monthlyRent", "deposit"]}
        submit={
          selected
            ? "Save changes"
            : `Create ${kind === "roomType" ? "room type" : kind}`
        }
        onSuccess={() => setSelected("")}
      />
      {kind === "room" && r && (
        <RoomAmenities key={r.id} room={r} inventory={inventory} />
      )}
    </section>
  );
}
function RoomAmenities({
  room,
  inventory,
}: {
  room: AdminInventory["buildings"][number]["floors"][number]["rooms"][number] & {
    floorId: string;
  };
  inventory: AdminInventory;
}) {
  const [selected, setSelected] = useState(
    room.amenities.map((a) => a.amenityId),
  );
  return (
    <details className="admin-details">
      <summary>Configured room amenities</summary>
      <div className="amenity-options">
        {inventory.amenities.map((a) => (
          <label className="admin-check" key={a.id}>
            <input
              type="checkbox"
              checked={selected.includes(a.id)}
              onChange={(e) =>
                setSelected(
                  e.target.checked
                    ? [...selected, a.id]
                    : selected.filter((id) => id !== a.id),
                )
              }
            />
            {a.name}
          </label>
        ))}
      </div>
      <MutationForm
        submit="Save room amenities"
        fixed={{
          action: "room.save",
          id: room.id,
          floorId: room.floorId,
          roomTypeId: room.roomTypeId,
          name: room.name,
          capacity: room.capacity,
          monthlyRent: room.monthlyRent,
          deposit: room.deposit,
          status: room.status,
          isPublic: room.isPublic,
          amenityIds: selected,
        }}
      />
    </details>
  );
}
