import { ButtonLink } from "@/frontend/components/ui/button";
export const metadata = { title: "Verify your email" };
export default function VerifyEmail() {
  return (
    <>
      <div className="auth-intro">
        <span className="eyebrow">ACCOUNT ACTIVATION</span>
        <h1>Check your inbox.</h1>
        <p>
          Your APNASTAY invitation includes a secure link to verify your email
          and choose your password.
        </p>
      </div>
      <section className="auth-panel">
        <h2>Invited to APNASTAY?</h2>
        <p>
          Use the activation link in your invitation email. If it has expired,
          ask the person who invited you to send a new one.
        </p>
        <p>Already activated your account?</p>
        <ButtonLink href="/login">Continue to login</ButtonLink>
      </section>
    </>
  );
}
