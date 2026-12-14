import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import Image from "next/image";
import Link from "next/link";

export function Logo() {
  const available = existsSync(
    path.join(process.cwd(), "public/brand/apnastay-logo.png"),
  );
  return (
    <Link className="brand" href="/" aria-label="APNASTAY home">
      {available ? (
        <Image
          src="/brand/apnastay-logo.png"
          width={2152}
          height={1892}
          sizes="(max-width: 600px) 62px, 86px"
          alt="APNASTAY"
          // Omit Next/Image's default inline color under the strict nonce CSP.
          style={{ color: "" }}
        />
      ) : (
        <span className="brand-label">APNASTAY</span>
      )}
    </Link>
  );
}
