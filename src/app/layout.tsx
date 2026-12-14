import type { Metadata } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "APNASTAY — PG Services", template: "%s | APNASTAY" },
  description:
    "APNASTAY PG Services — discovery, resident and property workspaces.",
};
export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await connection(); // Per-request rendering for the nonce CSP.
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
