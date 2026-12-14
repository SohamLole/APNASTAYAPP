import { PublicShell } from "@/frontend/components/layout/public-shell";
import "@/frontend/styles/public.css";
import "@/frontend/styles/public-spatial.css";
import "@/frontend/styles/property-discovery.css";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <PublicShell>{children}</PublicShell>;
}
