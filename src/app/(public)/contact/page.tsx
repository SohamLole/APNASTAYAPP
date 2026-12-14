import type { Metadata } from "next";
import Link from "next/link";
import styles from "./contact.module.css";

export const metadata: Metadata = {
  title: "Contact APNASTAY",
  description:
    "Find the right APNASTAY path for PG discovery, your stay, account access or an operator partnership.",
};

const routes = [
  {
    number: "01",
    eyebrow: "Finding a place",
    title: "I’m looking for a PG",
    description:
      "Explore available listings, room options and the information shared by each property.",
    href: "/pg",
    action: "Explore PGs",
    tone: "warm",
  },
  {
    number: "02",
    eyebrow: "Your APNASTAY account",
    title: "I’m already a resident",
    description:
      "Sign in to reach your stay information, payments, documents, notices and requests.",
    href: "/login",
    action: "Go to your account",
    tone: "sky",
  },
  {
    number: "03",
    eyebrow: "PG owners & operators",
    title: "I want to partner",
    description:
      "Learn how to create a Partner account and prepare your PG business for APNASTAY.",
    href: "/partner-with-us",
    action: "See the partner path",
    tone: "graphite",
  },
] as const;

export default function Page() {
  return (
    <main className={styles.page}>
      <section className={styles.hero} aria-labelledby="contact-title">
        <div className={`container ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span>Contact</span> Start in the right place
            </p>
            <h1 id="contact-title">
              Tell us what
              <br />
              brought you <em>here.</em>
            </h1>
            <p>
              A room search, your current stay, or a PG business—choose the path
              that fits and we’ll take you to the most useful next step.
            </p>
          </div>

          <div className={styles.signalGraphic} aria-hidden="true">
            <span className={styles.signalOrbit} />
            <span className={styles.signalLineOne} />
            <span className={styles.signalLineTwo} />
            <span className={styles.signalLineThree} />
            <div className={styles.signalHub}>
              <span />
              <small>APNASTAY</small>
              <strong>Let’s connect</strong>
            </div>
            <div className={`${styles.signalCard} ${styles.signalSearch}`}>
              <span>01</span>
              <strong>Find a PG</strong>
            </div>
            <div className={`${styles.signalCard} ${styles.signalStay}`}>
              <span>02</span>
              <strong>Your stay</strong>
            </div>
            <div className={`${styles.signalCard} ${styles.signalPartner}`}>
              <span>03</span>
              <strong>Run a PG</strong>
            </div>
          </div>

          <p className={styles.heroNote}>
            Three starting points. One connected place.
          </p>
        </div>
      </section>

      <section className={`container ${styles.routesSection}`}>
        <div className={styles.sectionHeading}>
          <p className={styles.sectionIndex}>
            <span>01</span> Choose your route
          </p>
          <h2>The quickest way forward.</h2>
          <p>
            Start with what you need today. You can always move between the
            APNASTAY experiences later.
          </p>
        </div>

        <div className={styles.routeGrid}>
          {routes.map((route) => (
            <Link
              key={route.number}
              href={route.href}
              className={styles.routeCard}
              data-tone={route.tone}
            >
              <span className={styles.routeNumber}>{route.number}</span>
              <p>{route.eyebrow}</p>
              <h3>{route.title}</h3>
              <span className={styles.routeDescription}>
                {route.description}
              </span>
              <strong>
                {route.action} <span aria-hidden="true">↗</span>
              </strong>
            </Link>
          ))}
        </div>
      </section>

      <section className={styles.guidanceSection}>
        <div className={`container ${styles.guidanceGrid}`}>
          <div>
            <p className={styles.sectionIndex}>
              <span>02</span> Good to know
            </p>
            <h2>We’re building our contact channels carefully.</h2>
          </div>
          <div className={styles.guidanceCopy}>
            <p>
              Direct support details will be published once they are confirmed.
              Until then, the routes above connect you to the live parts of
              APNASTAY without sending you to an unmonitored inbox.
            </p>
            <div className={styles.guidanceActions}>
              <Link href="/about">
                Why we’re building APNASTAY <span aria-hidden="true">→</span>
              </Link>
              <Link href="/login">
                Already have access? Sign in <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
