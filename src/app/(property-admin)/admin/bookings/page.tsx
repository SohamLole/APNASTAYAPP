import Link from "next/link";
import { requirePortal } from "@/server/authorization/guards";
import {
  getAdminBookings,
  getBookingOptions,
  type SearchParams,
} from "@/server/repositories/admin";
import { businessToday } from "@/domain/admin/domain";
import {
  PageHeader,
  SearchFilter,
  Day,
  Status,
  Empty,
  Pagination,
} from "@/frontend/components/admin/ui";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requirePortal("admin");
  const [data, options] = await Promise.all([
    getAdminBookings(await searchParams),
    getBookingOptions(),
  ]);
  return (
    <>
      <PageHeader
        title="Bookings"
        description="Plan arrivals, reserve beds and welcome residents."
        action={{ href: "/admin/bookings/new", label: "Create booking" }}
      />
      <section className="admin-panel">
        <SearchFilter
          q={data.q}
          status={data.status}
          placeholder="Resident name"
          options={[
            { value: "all", label: "All bookings" },
            { value: "upcoming", label: "Upcoming" },
            { value: "PENDING", label: "Pending" },
            { value: "CONFIRMED", label: "Confirmed" },
            { value: "CHECKED_IN", label: "Checked in" },
            { value: "CANCELLED", label: "Cancelled" },
            { value: "past", label: "Past" },
          ]}
        />
        {!data.rows.length && (
          <Empty title="No bookings in this view">
            Upcoming arrivals will appear here when a booking is created.
          </Empty>
        )}
        <div className="booking-list">
          {data.rows.map((b) => (
            <article key={b.id} className="booking-row">
              <div className="booking-summary">
                <div>
                  <Link
                    className="table-primary"
                    href={`/admin/tenants/${b.tenancy.tenant.id}`}
                  >
                    {b.tenancy.tenant.user.name}
                  </Link>
                  <small>
                    {b.roomType.name} ·{" "}
                    {b.source === "ADMIN" ? "Admin booking" : "Public booking"}
                  </small>
                </div>
                <div>
                  <span className="admin-caption">Room / bed</span>
                  <strong>
                    {b.bed
                      ? `${b.bed.room.name} / ${b.bed.bedCode}`
                      : "Unassigned"}
                  </strong>
                </div>
                <div>
                  <span className="admin-caption">Arrival</span>
                  <Day value={b.plannedCheckIn} />
                  <small>
                    Until <Day value={b.expectedCheckoutDate} />
                  </small>
                </div>
                <Status value={b.status} />
              </div>
              {["PENDING", "CONFIRMED"].includes(b.status) && (
                <details className="admin-details">
                  <summary>
                    Manage booking for {b.tenancy.tenant.user.name}
                  </summary>
                  <div className="booking-operations">
                    <div>
                      <h3>Bed assignment</h3>
                      <MutationForm
                        submit="Assign bed"
                        fixed={{ action: "booking.assign", id: b.id }}
                        fields={[
                          {
                            name: "bedId",
                            label: "Eligible bed",
                            type: "select",
                            required: true,
                            options: options.beds
                              .filter((v) => v.roomTypeId === b.roomTypeId)
                              .map((v) => ({ value: v.id, label: v.name })),
                            value: options.beds.find(
                              (v) => v.roomTypeId === b.roomTypeId,
                            )?.id,
                          },
                        ]}
                      />
                    </div>
                    {b.status === "CONFIRMED" && (
                      <div>
                        <h3>Welcome the resident</h3>
                        <p className="admin-help">
                          An activated account and verified email are required.
                        </p>
                        <MutationForm
                          submit="Check in"
                          fixed={{ action: "booking.checkin", id: b.id }}
                          fields={[
                            {
                              name: "date",
                              label: "Actual check-in date",
                              type: "date",
                              required: true,
                              value: businessToday(),
                            },
                          ]}
                        />
                      </div>
                    )}
                  </div>
                  <div className="admin-actions">
                    {b.status === "PENDING" && (
                      <MutationForm
                        submit="Confirm booking"
                        fixed={{
                          action: "booking.transition",
                          id: b.id,
                          status: "CONFIRMED",
                        }}
                      />
                    )}
                    <MutationForm
                      submit="Cancel booking"
                      fixed={{
                        action: "booking.transition",
                        id: b.id,
                        status: "CANCELLED",
                      }}
                    />
                    <MutationForm
                      submit="Mark expired"
                      fixed={{
                        action: "booking.transition",
                        id: b.id,
                        status: "EXPIRED",
                      }}
                    />
                  </div>
                </details>
              )}
              {b.status === "CHECKED_IN" && (
                <Link
                  className="checkout-link"
                  href={`/admin/tenants/${b.tenancy.tenant.id}`}
                >
                  Open stay / checkout →
                </Link>
              )}
            </article>
          ))}
        </div>
        <Pagination {...data} path="/admin/bookings" />
      </section>
    </>
  );
}
