import { PortalShell } from "@/frontend/components/layout/portal-shell";
import "@/frontend/styles/super-admin.css";
import "@/frontend/styles/partner.css";
export const metadata = {
  title: "APNASTAY BUSINESS",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell portal="super-admin">{children}</PortalShell>;
}
