import Link from "next/link";
import { MutationForm } from "@/frontend/components/admin/mutation-form";
import {
  enquiryStatusLabels,
  enquiryStatusSchema,
  type EnquiryStatus,
  type EnquiryWorkspace,
} from "@/domain/leads/enquiries";
import { listEnquiries } from "@/server/repositories/enquiries";
import { getEnv } from "@/server/config/env";
import { dayValue } from "@/domain/admin/domain";
import {
  visitStatusLabels,
  visitWindowLabels,
} from "@/domain/discovery/visits";
import { formatBusinessDate, formatTimestamp } from "@/shared/dates";
import styles from "./enquiry-inbox.module.css";

export type EnquiryInboxParams = {
  page?: string | string[];
  status?: string | string[];
  kind?: string | string[];
};

const statusOptions = enquiryStatusSchema.options.map((value) => ({
  value,
  label: enquiryStatusLabels[value],
}));

export async function EnquiryInbox({
  workspace,
  query,
}: {
  workspace: EnquiryWorkspace;
  query: EnquiryInboxParams;
}) {
  const status = enquiryStatusSchema.safeParse(query.status).data;
  const page =
    typeof query.page === "string" && /^[1-9]\d{0,5}$/.test(query.page)
      ? Number(query.page)
      : 1;
  const visitsOnly = query.kind === "visits";
  const { enquiries, hasMore } = await listEnquiries(
    workspace,
    page,
    status,
    visitsOnly,
  );
  const timeZone = getEnv().APP_TIMEZONE;
  const timeZoneLabel = timeZone === "Asia/Kolkata" ? "India time" : timeZone;
  const date = new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone,
  });

  function href(page: number, status?: EnquiryStatus, visits = visitsOnly) {
    const query = new URLSearchParams();
    if (visits) query.set("kind", "visits");
    if (status) query.set("status", status);
    if (page > 1) query.set("page", String(page));
    return `/${workspace}/enquiries${query.size ? `?${query}` : ""}`;
  }

  return (
    <div className={styles.inbox}>
      <header className="portal-page-header">
        <h1>Enquiries</h1>
        <p>
          Review website enquiries and visit requests, reply by email, and track
          follow-up.
        </p>
      </header>
      <nav className={styles.filters} aria-label="Enquiry type">
        <Link
          href={href(1, undefined, false)}
          aria-current={!visitsOnly ? "page" : undefined}
        >
          All enquiries
        </Link>
        <Link
          href={href(1, undefined, true)}
          aria-current={visitsOnly ? "page" : undefined}
        >
          Visit requests
        </Link>
      </nav>
      <nav className={styles.filters} aria-label="Filter enquiries by status">
        <Link href={href(1)} aria-current={!status ? "page" : undefined}>
          All
        </Link>
        {statusOptions.map(({ value, label }) => (
          <Link
            key={value}
            href={href(1, value)}
            aria-current={status === value ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      {enquiries.length ? (
        <ul className={styles.list} aria-label="Enquiries received">
          {enquiries.map((enquiry) => {
            const campaign = [
              enquiry.campaignSource,
              enquiry.campaignMedium,
              enquiry.campaignName,
            ]
              .filter(Boolean)
              .join(" · ");
            const preferredDate = dayValue(enquiry.visitPreferredDate);
            const moveIn = dayValue(enquiry.intendedMoveInDate);
            return (
              <li key={enquiry.id} className={styles.card}>
                <div className={styles.details}>
                  <div className={styles.identity}>
                    <h2>{enquiry.name}</h2>
                    {enquiry.visitStatus && (
                      <span className={styles.repeat}>
                        {visitStatusLabels[enquiry.visitStatus]}
                      </span>
                    )}
                    {enquiry.isRepeat && (
                      <span className={styles.repeat}>Repeat enquiry</span>
                    )}
                  </div>
                  <p className={styles.meta}>
                    {enquiry.property.name} ·{" "}
                    <time dateTime={enquiry.createdAt.toISOString()}>
                      {date.format(enquiry.createdAt)}
                    </time>
                  </p>
                  <p className={styles.meta}>
                    {enquiry.source === "WEBSITE" ? "Website" : enquiry.source}
                    {campaign ? ` · ${campaign}` : ""}
                  </p>
                  {preferredDate && enquiry.visitPreferredWindow && (
                    <dl className={styles.visitDetails}>
                      <dt>Preferred visit</dt>
                      <dd>
                        <time dateTime={preferredDate}>
                          {formatBusinessDate(preferredDate)}
                        </time>{" "}
                        · {visitWindowLabels[enquiry.visitPreferredWindow]} (
                        {timeZoneLabel})
                      </dd>
                      {moveIn && (
                        <>
                          <dt>Target move-in</dt>
                          <dd>
                            <time dateTime={moveIn}>
                              {formatBusinessDate(moveIn)}
                            </time>
                          </dd>
                        </>
                      )}
                      {enquiry.visitScheduledFor && (
                        <>
                          <dt>
                            {enquiry.visitStatus === "CANCELLED"
                              ? "Previously scheduled"
                              : "Confirmed for"}
                          </dt>
                          <dd>
                            <time
                              dateTime={enquiry.visitScheduledFor.toISOString()}
                            >
                              {formatTimestamp(
                                enquiry.visitScheduledFor,
                                timeZone,
                              )}
                            </time>{" "}
                            ({timeZoneLabel})
                          </dd>
                        </>
                      )}
                    </dl>
                  )}
                  {enquiry.message && (
                    <p className={styles.message}>{enquiry.message}</p>
                  )}
                  <a
                    className={styles.reply}
                    href={`mailto:${encodeURIComponent(enquiry.email)}`}
                  >
                    Reply to {enquiry.email}
                  </a>
                  <p className={styles.meta}>
                    {enquiry.availabilityEmailOptInAt
                      ? "Availability emails requested"
                      : "Enquiry reply only"}
                  </p>
                </div>
                <div className={styles.actions}>
                  <MutationForm
                    key={enquiry.status}
                    endpoint="/api/pg/enquiries/status"
                    fixed={{
                      id: enquiry.id,
                      workspace,
                      expectedStatus: enquiry.status,
                    }}
                    fields={[
                      {
                        name: "status",
                        label: "Follow-up status",
                        type: "select",
                        options: statusOptions,
                        value: enquiry.status,
                        required: true,
                      },
                    ]}
                    submit="Update status"
                  />
                  {enquiry.visitStatus === "REQUESTED" && (
                    <MutationForm
                      endpoint="/api/pg/visits/status"
                      fixed={{
                        id: enquiry.id,
                        workspace,
                        expectedStatus: enquiry.visitStatus,
                      }}
                      timeZone={timeZone}
                      fields={[
                        {
                          name: "status",
                          label: "Visit decision",
                          type: "select",
                          required: true,
                          value: "CONFIRMED",
                          options: [
                            { value: "CONFIRMED", label: "Confirm visit" },
                            { value: "DECLINED", label: "Decline visit" },
                          ],
                        },
                        {
                          name: "scheduledFor",
                          label: `Agreed date and time (${timeZoneLabel})`,
                          dateTime: true,
                          hint: "Required to confirm. Email the guest to agree on a time first.",
                        },
                      ]}
                      submit="Save visit decision"
                    />
                  )}
                  {enquiry.visitStatus === "CONFIRMED" && (
                    <MutationForm
                      endpoint="/api/pg/visits/status"
                      fixed={{
                        id: enquiry.id,
                        workspace,
                        expectedStatus: enquiry.visitStatus,
                        status: "CANCELLED",
                      }}
                      submit="Mark visit cancelled"
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <section className="empty-state">
          <h2>
            {visitsOnly
              ? "No visit requests on this page"
              : "No enquiries on this page"}
          </h2>
          <p>
            {status
              ? "Try another status to see available enquiries."
              : visitsOnly
                ? "Visit requests from the public PG pages will appear here."
                : "New website enquiries will appear here."}
          </p>
        </section>
      )}
      {(page > 1 || hasMore) && (
        <nav className={styles.filters} aria-label="Enquiry pages">
          {page > 1 && <Link href={href(page - 1, status)}>Previous</Link>}
          {hasMore && <Link href={href(page + 1, status)}>Next</Link>}
        </nav>
      )}
    </div>
  );
}
