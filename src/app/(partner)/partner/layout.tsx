import { PortalShell } from "@/frontend/components/layout/portal-shell";
import "@/frontend/styles/partner.css";
export const metadata = {
  title: "YOUR PARTNERSHIP",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell portal="partner">{children}</PortalShell>;
}
