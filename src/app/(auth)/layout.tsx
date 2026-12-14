import { Logo } from "@/frontend/components/brand/logo";
import Link from "next/link";
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <header className="container auth-header">
        <Logo />
        <Link className="text-link" href="/">
          Back to APNASTAY <span aria-hidden="true">↗</span>
        </Link>
      </header>
      <main id="main-content" className="container auth-main">
        {children}
      </main>
    </div>
  );
}
