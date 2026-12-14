import { PortalShell } from "@/frontend/components/layout/portal-shell";
import "@/frontend/styles/admin.css";
import "@/frontend/styles/finance.css";
import "@/frontend/styles/operations.css";
export const metadata = {
  title: "PROPERTY OPERATIONS",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell portal="admin">{children}</PortalShell>;
}
