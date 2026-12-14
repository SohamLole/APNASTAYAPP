import type { Metadata } from "next";
import Link from "next/link";
import styles from "./about.module.css";

export const metadata: Metadata = {
  title: "About APNASTAY",
  description:
    "Why APNASTAY is working on a better middle for PG living and clearer tools for the people who run it.",
};

const operations = [
  { number: "01", label: "Resident documents" },
  { number: "02", label: "Rent & receipts" },
  { number: "03", label: "Room records" },
  { number: "04", label: "Requests & notices" },
];

export default function Page() {
  return (
    <main className={styles.page}>
      <section className={styles.hero} aria-labelledby="about-title">
        <div className={`container ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>
              <span>Our beginning</span> Why APNASTAY
            </p>
            <h1 id="about-title">
              We saw the gap.
              <br />
              Then we <em>lived the problem.</em>
            </h1>
            <p className={styles.heroLead}>
              Finding a PG can feel like a choice between paying too much and
              compromising too far. APNASTAY began with a belief that there
              should be a better middle.
            </p>
          </div>

          <div className={styles.heroArt} aria-hidden="true">
            <span className={styles.heroOrbit} />
            <div className={`${styles.heroChoice} ${styles.heroChoiceCost}`}>
              <small>One end</small>
              <strong>Too expensive</strong>
              <span>Hard to make home</span>
            </div>
            <div className={`${styles.heroChoice} ${styles.heroChoiceQuality}`}>
              <small>The other</small>
              <strong>Quality falls short</strong>
              <span>Too much compromise</span>
            </div>
            <div className={styles.heroBridge}>
              <span className={styles.bridgeDoor} />
              <small>The space between</small>
              <strong>APNASTAY</strong>
              <p>Fairer. Clearer. More considered.</p>
            </div>
          </div>

          <p className={styles.heroFootnote}>
            A story shaped by both sides of PG living.
          </p>
        </div>
      </section>

      <section className={`container ${styles.storySection}`}>
        <div className={styles.storyHeading}>
          <p className={styles.sectionIndex}>
            <span>01</span> The resident gap
          </p>
          <h2>A better choice should exist.</h2>
        </div>

        <div className={styles.residentStory}>
          <div className={styles.storyCopy}>
            <p className={styles.leadParagraph}>
              We kept seeing the same missing middle: PGs that felt out of reach
              on one side, and places where the everyday experience fell short
              on the other.
            </p>
            <p>
              People moving for study or work deserve more than that trade-off.
              They deserve a place that works toward the right balance of price,
              care, cleanliness, clarity and belonging.
            </p>
            <p>
              That is the first gap APNASTAY is working to cover—not simply
              another listing, but a more considered way to find and experience
              PG living.
            </p>
          </div>

          <figure className={styles.marketGraphic}>
            <figcaption>Where we saw the opportunity</figcaption>
            <div className={styles.marketScale} aria-hidden="true">
              <div className={`${styles.marketEnd} ${styles.marketEndCost}`}>
                <span>₹₹₹</span>
                <strong>High price</strong>
                <small>Value can feel out of reach</small>
              </div>
              <div className={styles.marketGap}>
                <span className={styles.marketPulse} />
                <small>The missing middle</small>
                <strong>A place worth choosing</strong>
                <p>Balanced around real everyday needs</p>
              </div>
              <div className={`${styles.marketEnd} ${styles.marketEndQuality}`}>
                <span>?</span>
                <strong>Low quality</strong>
                <small>The basics can fall short</small>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className={styles.operatorSection}>
        <div className={`container ${styles.operatorGrid}`}>
          <div className={styles.operatorCopy}>
            <p className={styles.sectionIndex}>
              <span>02</span> The operator gap
            </p>
            <h2>Then we ran a PG ourselves.</h2>
            <p className={styles.operatorLead}>
              That is when we saw the other half of the problem.
            </p>
            <p>
              Running a PG means keeping up with resident documentation, rent
              records, room information, maintenance requests, notices and
              countless day-to-day follow-ups. When those details live across
              files, messages and separate registers, even simple work becomes
              hard to see and harder to manage.
            </p>
            <p>
              So we began working on that gap too: a clearer operating layer
              that can bring the essential information and routine work of a PG
              closer together.
            </p>
          </div>

          <figure className={styles.operationsGraphic}>
            <figcaption>One PG. Many moving parts.</figcaption>
            <div className={styles.operationsScene} aria-hidden="true">
              <span className={styles.operationsRing} />
              <div className={styles.operationsHub}>
                <span className={styles.hubDoor} />
                <small>Working toward</small>
                <strong>One clear view</strong>
              </div>
              <div className={styles.operationCards}>
                {operations.map((operation) => (
                  <div key={operation.number} className={styles.operationCard}>
                    <span>{operation.number}</span>
                    <strong>{operation.label}</strong>
                    <i />
                    <i />
                  </div>
                ))}
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className={`container ${styles.visionSection}`}>
        <div className={styles.visionIntro}>
          <p className={styles.sectionIndex}>
            <span>03</span> One connected vision
          </p>
          <h2>
            Two gaps.
            <br />
            One reason to build.
          </h2>
          <p>
            Better PG living depends on both sides working better: the
            experience of finding and living in a place, and the everyday work
            required to run it well.
          </p>
        </div>

        <div className={styles.visionFlow}>
          <article className={styles.visionCard}>
            <span>For residents</span>
            <h3>A better path to a place that feels right.</h3>
            <p>
              Discovery with more clarity, followed by a more connected stay.
            </p>
          </article>
          <div className={styles.visionConnector} aria-hidden="true">
            <span />
            <strong>+</strong>
            <span />
          </div>
          <article className={styles.visionCard}>
            <span>For operators</span>
            <h3>A clearer way to keep the details together.</h3>
            <p>Records, documents and daily work brought into better view.</p>
          </article>
        </div>

        <div className={styles.aboutCta}>
          <div>
            <p className={styles.eyebrow}>The work is underway</p>
            <h2>Building the middle, from both sides.</h2>
            <p>
              APNASTAY is being built in stages. Explore the places already
              listed, or see how we plan to work with PG owners and operators.
            </p>
          </div>
          <div className={styles.ctaActions}>
            <Link href="/pg" className="button discovery-button">
              Explore PGs <span aria-hidden="true">↗</span>
            </Link>
            <Link href="/partner-with-us" className={styles.secondaryLink}>
              Partner with APNASTAY <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
