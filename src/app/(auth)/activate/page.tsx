import { ActivationForm } from "@/frontend/components/admission/activation-form";
export const metadata = {
  title: "Activate your account",
  robots: { index: false, follow: false },
};
export default function Activate() {
  return (
    <>
      <div className="auth-intro">
        <span className="eyebrow">VERIFY YOUR APNASTAY ACCOUNT</span>
        <h1>Make yourself at home.</h1>
        <p>
          Complete your registration, read your PG&apos;s terms and choose your
          password to activate your account.
        </p>
      </div>
      <section className="auth-panel" aria-labelledby="activate-title">
        <h2 id="activate-title">Activate your account</h2>
        <p>
          Open this page using the link sent to your email. Verification links
          are valid for 24 hours.
        </p>
        <ActivationForm />
      </section>
    </>
  );
}
