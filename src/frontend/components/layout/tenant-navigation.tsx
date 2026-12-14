"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logout } from "@/frontend/components/auth/logout";

const items = [
  { href: "/tenant", label: "Home", sections: ["my-room", "booking"] },
  {
    href: "/tenant/payments",
    label: "Rent",
    sections: ["payment-history", "invoices", "receipts"],
    icon: "M4 6h16v13H4zM4 10h16M7 15h4",
  },
  {
    href: "/tenant/notices",
    label: "Stay desk",
    sections: ["complaints", "give-notice", "maintenance", "requests"],
    icon: "M5 5h14v11H9l-4 4zM9 9h6m-6 3h4",
  },
  {
    href: "/tenant/profile",
    label: "Profile",
    sections: ["settings", "documents"],
    icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0",
  },
] as const;

export function TenantNavigation() {
  const pathname = usePathname();
  const section = pathname.split("/")[2];
  return (
    <nav className="tenant-dock" aria-label="Tenant navigation">
      <ul>
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={
                pathname === item.href
                  ? "page"
                  : item.sections.some((segment) => segment === section)
                    ? "location"
                    : undefined
              }
            >
              {"icon" in item ? (
                <svg
                  viewBox="0 0 24 24"
                  width="21"
                  height="21"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={item.icon} />
                </svg>
              ) : (
                <span className="tenant-dock-logo" aria-hidden="true">
                  <Image
                    src="/brand/apnastay-logo.png"
                    width={2152}
                    height={1892}
                    sizes="(max-width: 900px) 36px, 48px"
                    alt=""
                    style={{ color: "" }}
                  />
                </span>
              )}
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
        <li className="tenant-dock-logout">
          <Logout
            icon={
              <svg
                viewBox="0 0 24 24"
                width="21"
                height="21"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10 17v3H4V4h6v3m-1 5h12m-4-4 4 4-4 4" />
              </svg>
            }
          />
        </li>
      </ul>
    </nav>
  );
}
