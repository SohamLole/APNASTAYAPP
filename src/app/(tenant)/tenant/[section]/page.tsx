import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getTenantDocuments,
  getTenantFinance,
  getTenantAgreedTerms,
  getTenantStay,
  getLeavingNotices,
} from "@/server/repositories/tenant";
import {
  getMyComplaints,
  getMyMaintenanceRequests,
  getMyRequests,
  getMyNotice,
  getMyNoticeHighlights,
} from "@/server/repositories/workflows";
import { formatPaise } from "@/shared/money";
import { dayValue, label } from "@/domain/admin/domain";
import {
  TenantDay,
  TenantPageHeader,
  TenantStatus,
  TenantTime,
  Detail,
  DetailGrid,
  EmptyState,
} from "@/frontend/components/tenant/ui";
import {
  RequestForm,
  ResponseForm,
  ProfileForm,
  LeavingNoticeForm,
  CancelLeavingNotice,
  DocumentUpload,
} from "@/frontend/components/tenant/forms";
import { IdentityVerificationActions } from "@/frontend/components/tenant/identity-verification";
import { identityAvailability } from "@/server/identity/configuration";
import { NoticeActions } from "@/frontend/components/tenant/notice-actions";
import { z } from "zod";

const deskSections = [
  ["notices", "Notices"],
  ["complaints", "Complaints"],
  ["give-notice", "Notice period"],
] as const;

function StayDeskNav({ active }: { active: string }) {
  return (
    <nav className="tenant-desk-nav" aria-label="Stay desk">
      {deskSections.map(([section, title]) => (
        <Link
          key={section}
          href={`/tenant/${section}`}
          aria-current={active === section ? "page" : undefined}
        >
          {title}
        </Link>
      ))}
    </nav>
  );
}

function identityOutcome(row: {
  method: string;
  status: string;
  failureCode: string | null;
  expiresAt: Date | null;
}) {
  if (row.method === "DEVELOPMENT_MOCK")
    return "DEVELOPMENT MOCK — not government verification.";
  if (row.status === "VERIFIED") return `Verified via ${label(row.method)}.`;
  if (row.status === "MANUALLY_REVIEWED")
    return "Manually reviewed document — not government verified.";
  if (row.status === "REQUIRES_REVIEW")
    return "Verified attributes conflict with your profile; review is required.";
  if (row.status === "PENDING") return "Manual document review is pending.";
  if (
    row.status === "EXPIRED" ||
    row.failureCode === "ATTEMPT_EXPIRED" ||
    (row.status === "IN_PROGRESS" &&
      row.expiresAt &&
      row.expiresAt <= new Date())
  )
    return "The verification attempt expired. You can start again.";
  if (row.status === "IN_PROGRESS") return "Verification is in progress.";
  if (row.failureCode === "CONSENT_CANCELLED")
    return "DigiLocker consent was cancelled. No data was retained.";
  if (row.failureCode === "SHARE_CODE_FAILED")
    return "The offline package could not be opened with that share code.";
  if (row.failureCode === "SIGNATURE_VALIDATION_FAILED")
    return "The offline package signature could not be validated.";
  if (row.failureCode === "PROVIDER_UNAVAILABLE")
    return "The provider was unavailable. You can retry later.";
  return "Verification did not complete. You may retry safely.";
}

type OperationRows = Awaited<ReturnType<typeof getMyRequests>>;
function Operations({
  rows,
  kind,
}: {
  rows: OperationRows;
  kind: "MAINTENANCE" | "COMPLAINT" | "REQUEST";
}) {
  return (
    <div className="tenant-stack">
      {rows.length ? (
        rows.map((row) => (
          <article
            className={`tenant-card ${kind === "COMPLAINT" ? "sensitive" : ""}`}
            key={row.id}
          >
            <div className="tenant-card-header">
              <div>
                <h2>{row.title}</h2>
                <small>
                  {label(row.category)} · <TenantDay value={row.createdAt} />
                </small>
              </div>
              <TenantStatus value={row.status} />
            </div>
            <p>{row.description}</p>
            {row.maintenance?.scheduledAt && (
              <p className="form-guidance">
                Scheduled: <TenantTime value={row.maintenance.scheduledAt} />
              </p>
            )}
            {row.resolution && (
              <p className="form-guidance">
                <strong>Resolution:</strong> {row.resolution}
              </p>
            )}
            {row.events.length > 0 && (
              <ul className="tenant-timeline">
                {row.events.map((event) => (
                  <li key={event.id}>
                    <strong>{label(event.type)}</strong>
                    <p>{event.body}</p>
                    <small>
                      <TenantTime value={event.createdAt} />
                    </small>
                  </li>
                ))}
              </ul>
            )}
            {![
              "CLOSED",
              "CANCELLED",
              "REJECTED",
              "COMPLETED",
              "RESOLVED",
            ].includes(row.status) && <ResponseForm id={row.id} />}
          </article>
        ))
      ) : (
        <EmptyState
          title={
            kind === "MAINTENANCE"
              ? "No maintenance requests yet."
              : kind === "COMPLAINT"
                ? "No complaints submitted."
                : "No other requests yet."
          }
        >
          When you submit one, its status and Tenant-visible updates will appear
          here.
        </EmptyState>
      )}
    </div>
  );
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const { section } = await params;
  if (section === "my-room") {
    const stay = await getTenantStay(),
      assignment = stay.bedAssignments[0],
      room = assignment?.bed.room;
    return (
      <>
        <TenantPageHeader
          title="My Room"
          description="The essentials about your current space and stay."
        />
        <div className="tenant-stack">
          <article className="tenant-card">
            <div className="tenant-card-header">
              <h2>{stay.property.name}</h2>
              <TenantStatus value={stay.lifecycle} />
            </div>
            <DetailGrid>
              <Detail label="Building">
                {room?.floor.building.name ?? "Not assigned"}
              </Detail>
              <Detail label="Floor">
                {room?.floor.name ?? "Not assigned"}
              </Detail>
              <Detail label="Room">{room?.name ?? "Not assigned"}</Detail>
              <Detail label="Bed">
                {assignment ? `Bed ${assignment.bed.bedCode}` : "Not assigned"}
              </Detail>
              <Detail label="Room type">
                {room?.roomType.name ??
                  stay.booking?.roomType.name ??
                  "Not set"}
              </Detail>
              <Detail label="Sharing type">
                {room ? `${room.roomType.sharingCapacity} sharing` : "Not set"}
              </Detail>
              <Detail label="Agreed monthly rent">
                {stay.rentTerms[0]
                  ? formatPaise(stay.rentTerms[0].monthlyRentPaise)
                  : "Not recorded"}
              </Detail>
              <Detail label="Security deposit">
                {formatPaise(
                  room?.depositPaise ?? room?.roomType.depositPaise ?? 0n,
                )}
              </Detail>
              <Detail label="Check-in">
                <TenantDay
                  value={stay.actualCheckInDate ?? stay.expectedCheckIn}
                />
              </Detail>
              <Detail label="Expected checkout">
                <TenantDay value={stay.expectedCheckoutDate} />
              </Detail>
            </DetailGrid>
            {stay.booking && (
              <div className="tenant-actions">
                <Link className="tenant-button subtle" href="/tenant/booking">
                  Booking details
                </Link>
              </div>
            )}
          </article>
          <div className="tenant-grid">
            <article className="tenant-card">
              <h2>Amenities</h2>
              <ul className="amenity-list">
                {[...(room?.amenities ?? []), ...stay.property.amenities].map(
                  (item, index) => (
                    <li key={`${item.amenity.name}-${index}`}>
                      {item.amenity.name}
                    </li>
                  ),
                )}
              </ul>
            </article>
            <article className="tenant-card">
              <h2>Property rules</h2>
              {stay.property.rules.length ? (
                <ul className="rule-list">
                  {stay.property.rules.map((rule) => (
                    <li key={rule.id}>
                      <strong>{rule.title}</strong>
                      <p>{rule.description}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No current public property rules are posted.</p>
              )}
            </article>
          </div>
        </div>
      </>
    );
  }
  if (section === "booking") {
    const stay = await getTenantStay(),
      booking = stay.booking,
      assignment = stay.bedAssignments[0];
    return (
      <>
        <TenantPageHeader
          title="Booking Details"
          description="Your authorized booking and current stay record."
        />
        {booking ? (
          <article className="tenant-card">
            <div className="tenant-card-header">
              <h2>Booking AS-{booking.id.slice(0, 8).toUpperCase()}</h2>
              <TenantStatus value={booking.status} />
            </div>
            <DetailGrid>
              <Detail label="Property">{stay.property.name}</Detail>
              <Detail label="Room type">{booking.roomType.name}</Detail>
              <Detail label="Assigned room / bed">
                {assignment
                  ? `Room ${assignment.bed.room.name} · Bed ${assignment.bed.bedCode}`
                  : booking.bed
                    ? `Room ${booking.bed.room.name} · Bed ${booking.bed.bedCode}`
                    : "Awaiting assignment"}
              </Detail>
              <Detail label="Booking date">
                <TenantDay value={booking.createdAt} />
              </Detail>
              <Detail label="Planned check-in">
                <TenantDay value={booking.plannedCheckIn} />
              </Detail>
              <Detail label="Actual check-in">
                <TenantDay value={stay.actualCheckInDate} />
              </Detail>
              <Detail label="Expected checkout">
                <TenantDay
                  value={
                    stay.expectedCheckoutDate ?? booking.expectedCheckoutDate
                  }
                />
              </Detail>
              <Detail label="Source">{label(booking.source)}</Detail>
            </DetailGrid>
          </article>
        ) : (
          <EmptyState title="No booking record is available.">
            Your active stay details remain available under My Room.
          </EmptyState>
        )}
      </>
    );
  }
  if (section === "payments") {
    const finance = await getTenantFinance();
    return (
      <>
        <TenantPageHeader
          title="Rent & Payments"
          description="Pay your rent, check invoices and find past payments."
        />
        <div className="tenant-actions tenant-section-bottom">
          <a className="tenant-button primary" href="#rent-invoices">
            View rent invoices
          </a>
          <a className="tenant-button" href="#past-payments">
            Past payments
          </a>
        </div>
        <div className="tenant-grid three">
          <article className="tenant-card">
            <h2>Your monthly responsibility</h2>
            <p className="metric">
              {formatPaise(finance.summary.tenantResponsibilityPaise)}
            </p>
          </article>
          <article className="tenant-card">
            <h2>Outstanding</h2>
            <p className="metric">
              {formatPaise(finance.summary.outstandingPaise)}
            </p>
            <p>
              {finance.summary.nextDueDate ? (
                <>
                  Next due <TenantDay value={finance.summary.nextDueDate} />
                </>
              ) : (
                "No outstanding rent."
              )}
            </p>
          </article>
          <article className="tenant-card">
            <h2>Security deposit held</h2>
            <p className="metric">
              {formatPaise(finance.summary.depositHeldPaise)}
            </p>
          </article>
        </div>
        {finance.summary.companyResponsibilityPaise > 0n && (
          <details className="tenant-card tenant-section-gap">
            <summary>Company rent contribution</summary>
            <DetailGrid>
              <Detail label="Company responsibility">
                {formatPaise(finance.summary.companyResponsibilityPaise)}
              </Detail>
              <Detail label="Your responsibility">
                {formatPaise(finance.summary.tenantResponsibilityPaise)}
              </Detail>
              <Detail label="Total monthly rent">
                {formatPaise(
                  finance.summary.companyResponsibilityPaise +
                    finance.summary.tenantResponsibilityPaise,
                )}
              </Detail>
            </DetailGrid>
          </details>
        )}
        <article className="tenant-card tenant-section-gap" id="rent-invoices">
          <div className="tenant-card-header">
            <h2>Current invoices</h2>
            <Link href="/tenant/invoices">All invoices</Link>
          </div>
          {finance.invoices.length ? (
            <ul className="tenant-list">
              {finance.invoices.slice(0, 5).map((invoice) => (
                <li key={invoice.id}>
                  <span>
                    <Link href={`/tenant/invoices/${invoice.id}`}>
                      <strong>{invoice.invoiceNumber}</strong>
                    </Link>
                    <small>
                      Due <TenantDay value={invoice.dueDate} /> ·{" "}
                      {label(invoice.type)}
                    </small>
                  </span>
                  <span className="tenant-row-side">
                    <strong>
                      {formatPaise(
                        invoice.balance?.outstandingPaise ?? invoice.totalPaise,
                      )}
                    </strong>
                    <TenantStatus
                      value={invoice.balance?.status ?? invoice.state}
                    />
                    {invoice.type === "RENT" &&
                      invoice.state === "ISSUED" &&
                      (invoice.balance?.outstandingPaise ?? 0n) > 0n && (
                        <Link
                          className="tenant-invoice-action"
                          href={`/tenant/invoices/${invoice.id}`}
                        >
                          Payment options
                        </Link>
                      )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No outstanding rent.">
              No invoices have been issued to your billing responsibility.
            </EmptyState>
          )}
        </article>
        <article className="tenant-card tenant-section-gap" id="past-payments">
          <div className="tenant-card-header">
            <h2>Past payments</h2>
            <Link href="/tenant/payment-history">Full history</Link>
          </div>
          {finance.payments.length ? (
            <ul className="tenant-list">
              {finance.payments.slice(0, 4).map((payment) => (
                <li key={payment.id}>
                  <span>
                    <strong>{formatPaise(payment.displayAmountPaise)}</strong>
                    <small>
                      <TenantDay value={payment.paymentDate} /> ·{" "}
                      {label(payment.state)}
                    </small>
                  </span>
                  <Link href={`/tenant/receipts/${payment.id}`}>Receipt</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p>No payments recorded yet.</p>
          )}
        </article>
      </>
    );
  }
  if (section === "payment-history") {
    const finance = await getTenantFinance();
    return (
      <>
        <TenantPageHeader
          title="Payment History"
          description="Recorded payments allocated to your own invoices."
        />
        {finance.payments.length ? (
          <article className="tenant-card">
            <table className="tenant-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Method / reference</th>
                  <th>Allocated invoices</th>
                  <th>Status</th>
                  <th>Receipt</th>
                </tr>
              </thead>
              <tbody>
                {finance.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td data-label="Date">
                      <TenantDay value={payment.paymentDate} />
                    </td>
                    <td data-label="Amount">
                      {formatPaise(payment.displayAmountPaise)}
                    </td>
                    <td data-label="Method">
                      {payment.online ? "Razorpay" : label(payment.method)}
                      <small>{payment.reference ?? payment.payerLabel}</small>
                    </td>
                    <td data-label="Invoices">
                      {payment.allocations
                        .map((allocation) => allocation.invoice.invoiceNumber)
                        .join(", ")}
                    </td>
                    <td data-label="Status">
                      <TenantStatus value={payment.state} />
                    </td>
                    <td data-label="Receipt">
                      <Link href={`/tenant/receipts/${payment.id}`}>View</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        ) : (
          <EmptyState title="No payments recorded yet.">
            Payments allocated to your invoices will appear here.
          </EmptyState>
        )}
      </>
    );
  }
  if (section === "invoices") {
    const finance = await getTenantFinance();
    return (
      <>
        <TenantPageHeader
          title="Invoices & Receipts"
          description="Your authorized billing documents and recorded receipts."
        />
        <div className="tenant-grid">
          <article className="tenant-card">
            <h2>Invoices</h2>
            {finance.invoices.length ? (
              <ul className="tenant-list">
                {finance.invoices.map((invoice) => (
                  <li key={invoice.id}>
                    <span>
                      <Link href={`/tenant/invoices/${invoice.id}`}>
                        <strong>{invoice.invoiceNumber}</strong>
                      </Link>
                      <small>
                        {label(invoice.type)} ·{" "}
                        <TenantDay value={invoice.issueDate} />
                      </small>
                    </span>
                    <span className="tenant-row-side">
                      {formatPaise(invoice.totalPaise)}
                      <TenantStatus
                        value={invoice.balance?.status ?? invoice.state}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No invoices are available.</p>
            )}
          </article>
          <article className="tenant-card">
            <h2>Receipts</h2>
            {finance.payments.length ? (
              <ul className="tenant-list">
                {finance.payments.map((payment) => (
                  <li key={payment.id}>
                    <span>
                      <Link href={`/tenant/receipts/${payment.id}`}>
                        <strong>{payment.receiptNumber}</strong>
                      </Link>
                      <small>
                        <TenantDay value={payment.paymentDate} /> ·{" "}
                        {label(payment.method)}
                      </small>
                    </span>
                    <strong>{formatPaise(payment.displayAmountPaise)}</strong>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No receipts are available.</p>
            )}
          </article>
        </div>
      </>
    );
  }
  if (
    section === "maintenance" ||
    section === "complaints" ||
    section === "requests"
  ) {
    const kind =
      section === "maintenance"
        ? "MAINTENANCE"
        : section === "complaints"
          ? "COMPLAINT"
          : "REQUEST";
    const rows =
      kind === "MAINTENANCE"
        ? await getMyMaintenanceRequests()
        : kind === "COMPLAINT"
          ? await getMyComplaints()
          : await getMyRequests();
    return (
      <>
        <TenantPageHeader
          title={
            kind === "MAINTENANCE"
              ? "Maintenance"
              : kind === "COMPLAINT"
                ? "Complaints"
                : "Requests"
          }
          description={
            kind === "MAINTENANCE"
              ? "Report an issue in your room, bed, or the property and follow its progress."
              : kind === "COMPLAINT"
                ? "A private place to raise a sensitive concern and see responses intended for you."
                : "Room change, parking, visitor, document, service, and other requests."
          }
        />
        {section === "complaints" && <StayDeskNav active={section} />}
        {section === "requests" && (
          <div className="tenant-grid three tenant-section-bottom">
            <Link className="tenant-card" href="/tenant/maintenance">
              <h2>Maintenance</h2>
              <p>Repairs and facilities</p>
            </Link>
            <Link className="tenant-card sensitive" href="/tenant/complaints">
              <h2>Complaints</h2>
              <p>Private concerns</p>
            </Link>
            <div className="tenant-card action">
              <h2>Other requests</h2>
              <p>Services and approvals</p>
            </div>
          </div>
        )}
        <RequestForm kind={kind} />
        <div className="tenant-spacer" />
        <Operations rows={rows} kind={kind} />
      </>
    );
  }
  if (section === "notices") {
    const { notice } = await searchParams;
    if (notice !== undefined) {
      const id = z.uuid().safeParse(notice);
      if (!id.success) notFound();
      const row = await getMyNotice(id.data);
      if (!row) notFound();
      return (
        <>
          <StayDeskNav active={section} />
          <div className="tenant-card tenant-notice-detail">
            <Link href="/tenant/notices">← All notices</Link>
            <h1>{row.notice.title}</h1>
            <p>
              <TenantDay value={row.notice.publishedAt} /> ·{" "}
              {label(row.notice.priority)}
            </p>
            <p className="tenant-long-text">{row.notice.body}</p>
            {row.acknowledgedAt && <p>Acknowledged</p>}
            <NoticeActions
              key={row.noticeId}
              id={row.noticeId}
              unread={!row.readAt}
              needsAcknowledgement={
                row.notice.acknowledgementRequired && !row.acknowledgedAt
              }
            />
          </div>
        </>
      );
    }
    const notices = await getMyNoticeHighlights(30);
    return (
      <>
        <TenantPageHeader
          title="Stay desk"
          description="Notices, complaints and notice period requests."
        />
        <StayDeskNav active={section} />
        <section className="tenant-card">
          <h2>Property notices</h2>
          {notices.length ? (
            <ul className="tenant-list tenant-notice-list">
              {notices.map(({ noticeId, notice }) => (
                <li key={noticeId}>
                  <Link href={`/tenant/notices?notice=${noticeId}`}>
                    {notice.title}
                  </Link>
                  <TenantStatus value={notice.priority} />
                </li>
              ))}
            </ul>
          ) : (
            <p>No current notices.</p>
          )}
          <details className="tenant-secondary-links">
            <summary>Other help</summary>
            <Link href="/tenant/maintenance">Maintenance</Link>
            <Link href="/tenant/requests">Other requests</Link>
          </details>
        </section>
      </>
    );
  }
  if (section === "give-notice") {
    const notices = await getLeavingNotices(),
      open = notices.find(
        (notice) =>
          !["REJECTED", "COMPLETED", "CANCELLED"].includes(notice.status),
      );
    return (
      <>
        <TenantPageHeader
          title="Notice period"
          description="Apply to give notice and track your requested leaving date."
        />
        <StayDeskNav active={section} />
        {!open && <LeavingNoticeForm />}
        {notices.length > 0 && (
          <section className="tenant-stack tenant-section-gap">
            {notices.map((notice) => (
              <article className="tenant-card" key={notice.id}>
                <div className="tenant-card-header">
                  <div>
                    <h2>{label(notice.type)}</h2>
                    <small>
                      Submitted <TenantDay value={notice.createdAt} />
                    </small>
                  </div>
                  <TenantStatus value={notice.status} />
                </div>
                <DetailGrid>
                  <Detail label="Intended leaving">
                    <TenantDay value={notice.intendedLeavingDate} />
                  </Detail>
                  <Detail label="Expected checkout">
                    <TenantDay value={notice.expectedCheckoutDate} />
                  </Detail>
                </DetailGrid>
                {notice.reason && (
                  <p className="form-guidance">{notice.reason}</p>
                )}
                <ul className="tenant-timeline tenant-section-gap">
                  {notice.events.map((event) => (
                    <li key={event.id}>
                      <strong>{label(event.status)}</strong>
                      {event.note && <p>{event.note}</p>}
                      <small>
                        <TenantTime value={event.createdAt} />
                      </small>
                    </li>
                  ))}
                </ul>
                {notice.status === "SUBMITTED" && (
                  <div className="tenant-actions">
                    <CancelLeavingNotice id={notice.id} />
                  </div>
                )}
              </article>
            ))}
          </section>
        )}
        <article className="tenant-card action tenant-section-gap">
          <h2>What happens next?</h2>
          <p>
            The property team reviews your dates. Checkout, final charges,
            deposit deductions, and any refund remain separate Admin-controlled
            steps. No fixed notice period is shown because none is configured
            for this stay.
          </p>
        </article>
      </>
    );
  }
  if (section === "documents") {
    const [documents, maintenance, complaints, requests] = await Promise.all([
      getTenantDocuments(),
      getMyMaintenanceRequests(),
      getMyComplaints(),
      getMyRequests(),
    ]);
    const related = [...maintenance, ...complaints, ...requests].map((row) => ({
      id: row.id,
      title: row.title,
      kind: row.kind,
    }));
    return (
      <>
        <TenantPageHeader
          title="Documents"
          description="Private documents authorized for your stay."
        />
        <article className="tenant-card">
          <h2>Your documents</h2>
          {documents.length ? (
            <ul className="tenant-list">
              {documents.map((document) => (
                <li key={document.id}>
                  <span>
                    <strong>{document.filename}</strong>
                    <small>
                      {label(document.category)} ·{" "}
                      {Math.ceil(document.size / 1024)} KB ·{" "}
                      <TenantDay value={document.createdAt} />
                    </small>
                    {document.scanProvider === "DEVELOPMENT_FIXTURE_MOCK" && (
                      <small>
                        Fictional fixture result; no real antivirus scan is
                        claimed.
                      </small>
                    )}
                  </span>
                  <span className="tenant-row-side">
                    <TenantStatus value={document.status} />
                    {document.status === "AVAILABLE" && (
                      <a
                        className="tenant-button subtle"
                        href={`/api/tenant/documents/${document.id}`}
                        download
                      >
                        Download
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No documents yet.">
              Agreements and your secure submissions will appear here.
            </EmptyState>
          )}
          <DocumentUpload requests={related} />
        </article>
        <p className="form-guidance">
          An uploaded identity file is a document submission, not government
          verification. DigiLocker, UIDAI, and PAN verification are not
          implemented yet.
        </p>
      </>
    );
  }
  if (section === "profile") {
    const [stay, terms] = await Promise.all([
        getTenantStay(),
        getTenantAgreedTerms(),
      ]),
      profile = stay.tenant;
    const identityVerification = profile.identityVerifications.find((row) =>
      [
        "DIGILOCKER",
        "UIDAI_OFFLINE_EKYC",
        "MANUAL_DOCUMENT",
        "DEVELOPMENT_MOCK",
      ].includes(row.method),
    );
    const panVerification = profile.identityVerifications.find(
      (row) => row.method === "PAN_AUTHORIZED_PROVIDER",
    );
    const availability = identityAvailability();
    const values: Record<string, string | null> = {
      name: profile.user.name,
      phone: profile.phone,
      dateOfBirth: dayValue(profile.dateOfBirth),
      gender: profile.gender,
      permanentAddress: profile.permanentAddress,
      previousAddress: profile.previousAddress,
      companyName: profile.companyName,
      employeeId: profile.employeeId,
      designation: profile.designation,
      officeAddress: profile.officeAddress,
      officeContact: profile.officeContact,
      joiningDate: dayValue(profile.joiningDate),
      emergencyName: profile.emergencyName,
      emergencyRelationship: profile.emergencyRelationship,
      emergencyPhone: profile.emergencyPhone,
      emergencyAddress: profile.emergencyAddress,
    };
    return (
      <>
        <TenantPageHeader
          title="Personal details"
          description="Your profile and the terms you agreed to."
        />
        <div className="tenant-actions tenant-section-bottom">
          <a className="tenant-button" href="#agreed-terms">
            Agreed terms
          </a>
          <a className="tenant-button" href="#edit-profile">
            Edit personal details
          </a>
          <Link className="tenant-button subtle" href="/tenant/settings">
            Account settings
          </Link>
        </div>
        <section
          className="tenant-card tenant-section-bottom"
          id="agreed-terms"
        >
          <h2>Agreed terms and conditions</h2>
          {terms ? (
            <>
              <p>
                Version {terms.acceptedRevision} · Accepted{" "}
                <TenantTime value={terms.acceptedAt} />
              </p>
              <details className="tenant-secondary-links">
                <summary>Read the terms you accepted</summary>
                <p className="tenant-long-text">{terms.acceptedTerms}</p>
              </details>
            </>
          ) : (
            <p>No accepted terms are on record for this stay.</p>
          )}
        </section>
        <div className="tenant-grid tenant-section-bottom">
          <article className="tenant-card">
            <h2>Account information</h2>
            <DetailGrid>
              <Detail label="Email">{profile.user.email}</Detail>
              <Detail label="Email status">
                <TenantStatus
                  value={profile.user.emailVerified ? "VERIFIED" : "UNVERIFIED"}
                />
              </Detail>
              <Detail label="Phone">{profile.phone ?? "Not provided"}</Detail>
              <Detail label="Phone status">
                <TenantStatus
                  value={profile.phoneVerifiedAt ? "VERIFIED" : "UNVERIFIED"}
                />
              </Detail>
            </DetailGrid>
            {!profile.phoneVerifiedAt && (
              <p className="form-guidance">
                Phone OTP verification is not available yet. Your phone is not
                marked verified.
              </p>
            )}
          </article>
          <article className="tenant-card">
            <h2>Identity verification</h2>
            <div className="identity-verification-list">
              <div className="identity-state">
                <div>
                  <strong>Aadhaar / Identity</strong>
                  <p>
                    {identityVerification
                      ? identityOutcome(identityVerification)
                      : "No identity verification recorded."}
                    {identityVerification?.identifierLast4
                      ? ` Reference ending ${identityVerification.identifierLast4}.`
                      : ""}
                  </p>
                </div>
                <TenantStatus
                  value={
                    identityVerification?.method === "DEVELOPMENT_MOCK"
                      ? "DEVELOPMENT_MOCK"
                      : identityVerification?.status === "IN_PROGRESS" &&
                          identityVerification.expiresAt &&
                          identityVerification.expiresAt <= new Date()
                        ? "EXPIRED"
                        : (identityVerification?.status ?? "NOT_STARTED")
                  }
                />
              </div>
              <div className="identity-state">
                <div>
                  <strong>PAN</strong>
                  <p>
                    {panVerification
                      ? `PAN provider status: ${label(panVerification.status)}.`
                      : availability.pan
                        ? "Action required."
                        : "Verification unavailable — no authorized PAN provider is configured."}
                  </p>
                </div>
                <TenantStatus
                  value={
                    panVerification?.status ??
                    (availability.pan ? "ACTION_REQUIRED" : "NOT_CONFIGURED")
                  }
                />
              </div>
              <div className="identity-state">
                <div>
                  <strong>Email</strong>
                  <p>The existing account email flow remains authoritative.</p>
                </div>
                <TenantStatus
                  value={profile.user.emailVerified ? "VERIFIED" : "UNVERIFIED"}
                />
              </div>
              <div className="identity-state">
                <div>
                  <strong>Mobile</strong>
                  <p>
                    {profile.phoneVerifiedAt
                      ? "Verified by the configured mobile flow."
                      : "OTP provider not configured; this number is not verified."}
                  </p>
                </div>
                <TenantStatus
                  value={
                    profile.phoneVerifiedAt ? "VERIFIED" : "NOT_CONFIGURED"
                  }
                />
              </div>
            </div>
            <IdentityVerificationActions availability={availability} />
            <div className="tenant-actions">
              <Link className="tenant-button" href="/tenant/documents">
                Submit a document for manual review
              </Link>
            </div>
          </article>
        </div>
        <section id="edit-profile">
          <ProfileForm profile={values} />
        </section>
      </>
    );
  }
  if (section === "settings") {
    const stay = await getTenantStay();
    return (
      <>
        <TenantPageHeader
          title="Settings"
          description="Useful account and session controls."
        />
        <div className="tenant-grid">
          <article className="tenant-card">
            <h2>Account security</h2>
            <DetailGrid>
              <Detail label="Signed-in email">{stay.tenant.user.email}</Detail>
              <Detail label="Email verification">
                <TenantStatus
                  value={
                    stay.tenant.user.emailVerified ? "VERIFIED" : "UNVERIFIED"
                  }
                />
              </Detail>
            </DetailGrid>
            <p className="form-guidance">
              Verified email changes and password recovery require the secure
              account process. Direct email editing is intentionally
              unavailable.
            </p>
          </article>
        </div>
      </>
    );
  }
  notFound();
}
