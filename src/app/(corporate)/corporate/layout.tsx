import { PortalShell } from "@/frontend/components/layout/portal-shell";
export const metadata = {
  title: "CORPORATE BILLING",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PortalShell portal="corporate">{children}</PortalShell>;
}
