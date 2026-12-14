import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/frontend/components/brand/logo";
import { ButtonLink } from "@/frontend/components/ui/button";
import { NavigationLinks } from "./navigation";
import { publicLinks } from "./navigation-items";
import { MobileNavigation } from "./mobile-navigation";

export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="public-shell">
      <header className="public-header">
        <div className="container header-inner">
          <Logo />
          <nav aria-label="Main navigation">
            <ul className="desktop-nav">
              <NavigationLinks items={publicLinks} />
            </ul>
          </nav>
          <div className="header-actions">
            <Link className="text-link" href="/login">
              Login
            </Link>
            <ButtonLink className="header-cta" href="/pg">
              Find a PG <span aria-hidden="true">↗</span>
            </ButtonLink>
            <MobileNavigation items={publicLinks} />
          </div>
        </div>
      </header>
      <main id="main-content" className="public-main">
        {children}
      </main>
      <footer className="public-footer">
        <div className="container footer-inner">
          <div>
            <Logo />
            <p className="footer-note">
              Find your place. Manage your stay. Live better.
            </p>
          </div>
          <nav aria-label="Footer">
            <ul className="footer-links">
              <li>
                <span className="footer-group-label">Discover</span>
                <Link className="text-link" href="/pg">
                  Find a PG
                </Link>
              </li>
              <li>
                <span className="footer-group-label">APNASTAY</span>
                <Link className="text-link" href="/about">
                  About
                </Link>
                <Link className="text-link" href="/contact">
                  Contact
                </Link>
              </li>
              <li>
                <span className="footer-group-label">For operators</span>
                <Link className="text-link" href="/partner-with-us">
                  Partner With Us
                </Link>
              </li>
              <li>
                <span className="footer-group-label">Your account</span>
                <Link className="text-link" href="/login">
                  Login
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}
