import type { ReactNode } from "react";
import { Logo } from "@/frontend/components/brand/logo";
import { Logout } from "@/frontend/components/auth/logout";
import { requirePortal } from "@/server/authorization/guards";
import type { Portal } from "@/server/authorization/policy";
import { NavigationLinks } from "./navigation";
import { MobileNavigation } from "./mobile-navigation";
import { partnerActor } from "@/server/services/partners/scope";

const context = {
  admin: {
    name: "Property operations",
    section: "Your property",
    home: "Property overview",
  },
  "super-admin": {
    name: "APNASTAY business",
    section: "Business workspace",
    home: "Business overview",
  },
  partner: {
    name: "Partner workspace",
    section: "Your business",
    home: "Partnership",
  },
  corporate: {
    name: "Corporate workspace",
    section: "Billing workspace",
    home: "Billing overview",
  },
};
export async function PortalShell({
  portal,
  children,
}: {
  portal: Exclude<Portal, "tenant">;
  children: ReactNode;
}) {
  const user = await requirePortal(portal);
  const details = context[portal];
  const partner =
    portal === "partner" && user.partnerMemberships.length
      ? await partnerActor()
      : null;
  const listingOnly = partner?.serviceMode === "LISTING_ONLY";
  const items =
    portal === "admin"
      ? [
          { href: "/admin", label: "Dashboard" },
          { href: "/admin/occupancy", label: "Rooms & Occupancy" },
          { href: "/admin/tenants", label: "Tenants" },
          { href: "/admin/bookings", label: "Bookings" },
          ...(user.assignment?.property.ownershipType === "APNASTAY"
            ? [{ href: "/admin/enquiries", label: "Enquiries" }]
            : []),
          { href: "/admin/payments", label: "Rent & Payments" },
          { href: "/admin/expenses", label: "Expenses" },
          { href: "/admin/bills-salaries", label: "Bills & Salaries" },
          { href: "/admin/maintenance", label: "Maintenance" },
          { href: "/admin/complaints", label: "Complaints" },
          { href: "/admin/requests", label: "Requests" },
          { href: "/admin/notices", label: "Notices" },
          { href: "/admin/staff", label: "Staff" },
          { href: "/admin/documents", label: "Documents" },
        ]
      : portal === "super-admin"
        ? [
            { href: "/super-admin", label: "Dashboard" },
            { href: "/super-admin/properties", label: "APNASTAY Properties" },
            { href: "/super-admin/admins", label: "Property Admins" },
            { href: "/super-admin/tenants", label: "Tenants" },
            { href: "/super-admin/enquiries", label: "Enquiries" },
            { href: "/super-admin/finance", label: "Business Finance" },
            { href: "/super-admin/partners", label: "Partner PGs" },
            { href: "/super-admin/subscriptions", label: "Subscriptions" },
            { href: "/super-admin/audit", label: "Audit Logs" },
            { href: "/super-admin/settings", label: "System Settings" },
          ]
        : portal === "partner"
          ? [
              { href: "/partner", label: "Dashboard" },
              { href: "/partner/properties", label: "Properties" },
              { href: "/partner/listings", label: "Public Listings" },
              ...(listingOnly
                ? partner.role === "OWNER"
                  ? [{ href: "/partner/enquiries", label: "Enquiries" }]
                  : []
                : [
                    { href: "/partner/residents", label: "Residents" },
                    { href: "/partner/operations", label: "Operations" },
                    { href: "/partner/admins", label: "Property Admins" },
                  ]),
              { href: "/partner/subscription", label: "PG Subscriptions" },
              { href: "/partner/organization", label: "Organization" },
              { href: "/partner/team", label: "Team" },
              { href: "/partner/settings", label: "Settings" },
            ]
          : [{ href: `/${portal}`, label: details.home }];
  const label =
    portal === "admin" ? user.assignment!.property.name : details.section;
  return (
    <div className={`portal portal-${portal}`}>
      <header className="portal-header">
        <div className="portal-identity">
          <Logo />
          <span className="portal-context">
            {portal === "admin" ? (
              <>
                <strong>{label}</strong>
                <span>Property Admin</span>
              </>
            ) : (
              details.name
            )}
          </span>
        </div>
        <div className="portal-account">
          <span className="portal-account-name">{user.name}</span>
          <Logout />
          <MobileNavigation title={details.name} items={items} />
        </div>
      </header>
      <div className="portal-frame">
        <nav className="portal-navigation" aria-label={details.name}>
          <p className="eyebrow">{label}</p>
          <ul>
            <NavigationLinks items={items} />
          </ul>
        </nav>
        <main id="main-content" className="portal-main">
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            <ol>
              <li>{label}</li>
            </ol>
          </nav>
          {children}
        </main>
      </div>
    </div>
  );
}
