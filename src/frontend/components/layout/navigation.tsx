"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";

import type { NavigationItem } from "./navigation-items";
export type { NavigationItem } from "./navigation-items";
export function NavigationLinks({
  items,
  onNavigate,
}: {
  items: NavigationItem[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => (
        <li key={item.href}>
          <Link
            className="nav-link"
            href={item.href}
            onClick={onNavigate}
            aria-current={
              pathname === item.href ||
              (item.href.split("/").length > 2 &&
                pathname.startsWith(`${item.href}/`))
                ? "page"
                : undefined
            }
          >
            {item.label}
          </Link>
        </li>
      ))}
    </>
  );
}
