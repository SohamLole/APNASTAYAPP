import type { Metadata } from "next";
import Link from "next/link";
import { RegistrationForm } from "@/frontend/components/partner/forms";
import styles from "./partner-public.module.css";

export const metadata: Metadata = {
  title: "Partner With APNASTAY",
  description:
    "Create an APNASTAY Partner account and prepare your PG business, properties and listings for activation.",
};

const benefits = [
  {
    number: "01",
    title: "A clearer public presence",
    description:
      "Build property listings around location, room options, rent, amenities and the details residents need to compare.",
  },
  {
    number: "02",
    title: "Your inventory in better view",
    description:
      "Add PG properties and room offerings, then keep the availability you publish easier to understand.",
  },
  {
    number: "03",
    title: "A path toward connected operations",
    description:
      "Prepare for an ecosystem where discovery and the everyday work of running a PG can sit closer together.",
  },
] as const;

const steps = [
  ["01", "Verify", "Confirm your business email"],
  ["02", "Set up", "Create your organization"],
  ["03", "Build", "Add PGs and listings"],
  ["04", "Activate", "Choose a plan and await approval"],
] as const;

export default function Page() {
  return (
    <main className={styles.page}>
      <section className={styles.hero} aria-labelledby="partner-title">
        <div className={`container ${styles.heroGrid}`}>
          <div className={styles.heroStory}>
            <p className={styles.eyebrow}>
              <span>For PG owners &amp; operators</span> Partner with us
            </p>
            <h1 id="partner-title">
              Your PG business.
              <br />
              Ready for what’s <em>next.</em>
            </h1>
            <p className={styles.heroLead}>
              List your PG and receive enquiries directly, or use APNASTAY to
              manage your property and residents as well.
            </p>

            <div className={styles.partnerVisual} aria-hidden="true">
              <span className={styles.visualRoute} />
              <div className={`${styles.propertyCard} ${styles.propertyOne}`}>
                <span />
                <small>Property</small>
                <strong>Your PG</strong>
              </div>
              <div className={`${styles.propertyCard} ${styles.propertyTwo}`}>
                <span />
                <small>Rooms</small>
                <strong>Offerings</strong>
              </div>
              <div className={`${styles.propertyCard} ${styles.propertyThree}`}>
                <span />
                <small>Public</small>
                <strong>Listing</strong>
              </div>
              <div className={styles.visualHub}>
                <span />
                <strong>APNASTAY</strong>
                <small>Connected for discovery</small>
              </div>
            </div>
          </div>

          <section className={styles.formCard} aria-labelledby="register-title">
            <div className={styles.formHeading}>
              <span>Start here · Step 01</span>
              <h2 id="register-title">Create your Partner account</h2>
              <p>
                For independent PG businesses. No tax identifier or payment is
                required to register.
              </p>
            </div>
            <RegistrationForm />
            <div className={styles.formFooter}>
              <span>Already registered?</span>
              <Link href="/login">
                Sign in to Partner <span aria-hidden="true">→</span>
              </Link>
            </div>
          </section>
        </div>
      </section>

      <section className={`container ${styles.benefitsSection}`}>
        <div className={styles.sectionHeading}>
          <p className={styles.sectionIndex}>
            <span>01</span> Why partner
          </p>
          <h2>A clearer path from property to presence.</h2>
          <p>
            Start with discovery today and prepare for the connected PG
            experience APNASTAY is building in stages.
          </p>
        </div>

        <div className={styles.benefitGrid}>
          {benefits.map((benefit) => (
            <article key={benefit.number} className={styles.benefitCard}>
              <span>{benefit.number}</span>
              <div className={styles.benefitIcon} aria-hidden="true">
                <i />
              </div>
              <h3>{benefit.title}</h3>
              <p>{benefit.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.pathSection}>
        <div className={`container ${styles.pathInner}`}>
          <div className={styles.pathHeading}>
            <p className={styles.sectionIndex}>
              <span>02</span> From sign-up to listing
            </p>
            <h2>Four steps. One clear route.</h2>
            <p>
              Publishing begins only after account verification, setup, plan
              selection and activation.
            </p>
          </div>

          <ol className={styles.partnerSteps}>
            {steps.map(([number, title, description]) => (
              <li key={number}>
                <span>{number}</span>
                <div>
                  <strong>{title}</strong>
                  <small>{description}</small>
                </div>
              </li>
            ))}
          </ol>

          <div className={styles.pathCta}>
            <p>Choose an option above and register with your business email.</p>
            <a href="#register-title">
              Create Partner account <span aria-hidden="true">↑</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
