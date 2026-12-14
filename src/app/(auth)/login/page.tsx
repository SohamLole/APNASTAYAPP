import Image from "next/image";
import Link from "next/link";
import { AuthForm } from "@/frontend/components/auth/auth-form";
import { developmentLoginEnabled } from "@/server/auth/development";
import "@fontsource-variable/newsreader/standard-italic.css";
import styles from "./login.module.css";
export const metadata = { title: "Login" };
export default function Login() {
  const development = developmentLoginEnabled();
  return (
    <div className={styles.layout}>
      <section className={styles.panel} aria-labelledby="login-title">
        <h1 id="login-title">
          Welcome <em>back.</em>
        </h1>
        <p className={styles.intro}>Sign in to your APNASTAY account.</p>
        <AuthForm mode="login" development={development} />
        {development && (
          <aside className="account-guidance">
            <h3>Development accounts</h3>
            <p>DEVELOPMENT ONLY. Use the same number for alias and password.</p>
            <p>
              1 — Super Admin · 2 — Property Admin · 3 — Tenant · 4 — Partner
              Owner · 5 — Corporate Finance
            </p>
          </aside>
        )}
        <div className="account-guidance">
          <p>
            Joining as a resident? Your Property Admin will send you an
            invitation to set up your account.
          </p>
          <Link className="text-link" href="/verify-email">
            About account activation <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
      <picture className={styles.artwork}>
        <source media="(max-width: 800px)" srcSet="/brand/login-arrival.webp" />
        <Image
          src="/brand/login-arrival-panorama.webp"
          alt=""
          width={1536}
          height={1024}
          sizes="100vw"
          loading="eager"
          style={{ color: "" }}
        />
      </picture>
    </div>
  );
}
