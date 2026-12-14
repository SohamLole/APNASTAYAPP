"use client";
import { useState } from "react";
import type { getBookingOptions } from "@/server/repositories/admin";
import { businessToday } from "@/domain/admin/domain";
import { MutationForm } from "./mutation-form";
export type BookingOptions = Awaited<ReturnType<typeof getBookingOptions>>;
export function BookingForm({ options }: { options: BookingOptions }) {
  const [typeId, setType] = useState(options.types[0]?.id ?? "");
  if (!options.stays.length)
    return (
      <p>
        Invite a resident first. A booking needs a resident stay that has not
        already been booked or checked in.
      </p>
    );
  if (!options.types.length)
    return (
      <p>
        Configure a room type in Rooms &amp; Occupancy before creating a
        booking.
      </p>
    );
  return (
    <>
      <label className="admin-standalone-label">
        Requested room type
        <select value={typeId} onChange={(e) => setType(e.target.value)}>
          {options.types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <MutationForm
        key={typeId}
        submit="Create booking"
        redirect="/admin/bookings"
        fixed={{ action: "booking.create", roomTypeId: typeId }}
        nullable={["bedId", "expectedCheckoutDate"]}
        fields={[
          {
            name: "tenancyId",
            label: "Resident / invitation",
            type: "select",
            required: true,
            options: options.stays.map((s) => ({ value: s.id, label: s.name })),
            value: options.stays[0]?.id,
          },
          {
            name: "bedId",
            label: "Available bed (optional)",
            type: "select",
            options: options.beds
              .filter((b) => b.roomTypeId === typeId)
              .map((b) => ({ value: b.id, label: b.name })),
          },
          {
            name: "plannedCheckIn",
            label: "Planned check-in",
            type: "date",
            required: true,
            value: businessToday(),
          },
          {
            name: "expectedCheckoutDate",
            label: "Expected checkout",
            type: "date",
          },
        ]}
      />
      <p className="admin-help">
        Pending bookings do not hold inventory. Confirming a booking with a bed
        reserves it immediately until check-in, cancellation or expiry.
      </p>
    </>
  );
}
