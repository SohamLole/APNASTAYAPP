import { Logout } from "@/frontend/components/auth/logout";
import Link from "next/link";
export default function AccessDenied() {
  return (
    <>
      <div className="auth-intro">
        <span className="eyebrow">ACCOUNT ACCESS</span>
        <h1>This space isn’t available.</h1>
        <p>
          Your account doesn’t have access to this workspace. Contact the person
          who invited you if this seems incorrect.
        </p>
      </div>
      <section className="auth-panel">
        <h2>Continue with your account</h2>
        <p>You can return to your assigned workspace or log out.</p>
        <Link className="text-link" href="/">
          Return to APNASTAY
        </Link>
        <Logout />
      </section>
    </>
  );
}
