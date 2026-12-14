import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { getEnv } from "@/server/config/env";
import { ArchitecturalPlaceholder } from "@/frontend/components/discovery/architectural-placeholder";
import { HomepageSearch } from "@/frontend/components/discovery/homepage-search";
import { PublicPropertyTile } from "@/frontend/components/discovery/public-property-tile";
import { DiscoveryState } from "@/frontend/components/discovery/discovery-state";
import { OwnershipMark } from "@/frontend/components/discovery/ownership-mark";
import { JourneySequence } from "@/frontend/components/discovery/journey-sequence";
import { ConnectedStayStudy } from "@/frontend/components/discovery/connected-stay-study";
import { loadPublicDiscovery } from "@/server/services/properties/public-discovery";

export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const origin = new URL(getEnv().APP_URL);
  const index =
    process.env.NODE_ENV === "production" &&
    origin.protocol === "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  const title = "APNASTAY | Find & Manage Your PG Stay";
  const description =
    "Discover PG accommodation for your next chapter. APNASTAY brings together property discovery and a connected approach to managing your stay.";
  return {
    title: { absolute: title },
    description,
    metadataBase: origin,
    alternates: { canonical: "/" },
    openGraph: {
      title,
      description,
      type: "website",
      siteName: "APNASTAY",
      url: "/",
      locale: "en_IN",
    },
    robots: { index, follow: index },
  };
}

export default async function Home() {
  // Page and layout can render concurrently; public DB reads wait for a request.
  await connection();
  const discovery = await loadPublicDiscovery();
  return (
    <>
      <div className="hero-environment">
        <section className="container home-hero" aria-labelledby="home-title">
          <div className="hero-copy">
            <p className="eyebrow hero-eyebrow">
              <span aria-hidden="true" /> PG living. Connected to you.
            </p>
            <h1 id="home-title">
              <span>Find your place.</span>
              <span>Manage your stay.</span>
              <em>Live better.</em>
            </h1>
            <p className="hero-description">
              Discover PGs that fit your location, budget and room needs. We’re
              building a way to manage your stay through APNASTAY after you move
              in.
            </p>
            <HomepageSearch />
          </div>
          <figure className="hero-visual">
            <ArchitecturalPlaceholder hero />
            <figcaption>
              <span>The portal to your next chapter.</span>
              <span>Concept illustration · not a property photograph</span>
            </figcaption>
            {process.env.NODE_ENV !== "production" && (
              <p className="visual-dev-note">
                Layout preview · replace this illustration with genuine property
                photography.
              </p>
            )}
          </figure>
          <div className="hero-baseline">
            <span>Find a PG. Feel at home.</span>
            <a href="#discover">
              Explore the places <span aria-hidden="true">↓</span>
            </a>
          </div>
        </section>
      </div>
      <section
        id="discover"
        className="container home-discovery"
        aria-labelledby="discovery-title"
      >
        <div className="discovery-heading">
          <div>
            <p className="eyebrow section-index">
              <span>01</span> Discover
            </p>
            <h2 id="discovery-title" className="editorial-heading">
              A place that fits you.
            </h2>
            <p className="section-description">
              Your neighbourhood. Your space. Your next move.
            </p>
          </div>
          <Link href="/pg" className="text-link">
            Explore all PGs <span aria-hidden="true">↗</span>
          </Link>
        </div>
        {discovery.properties.length ? (
          <div className="property-grid">
            {discovery.properties.map((property) => (
              <PublicPropertyTile key={property.slug} property={property} />
            ))}
          </div>
        ) : (
          <DiscoveryState unavailable={discovery.status === "unavailable"} />
        )}
      </section>
      <section className="home-ownership" aria-labelledby="ownership-title">
        <div className="container ownership-layout">
          <div>
            <p className="eyebrow section-index">
              <span>02</span> Know your place
            </p>
            <h2 id="ownership-title" className="editorial-heading">
              Your place.
              <br />
              Clear on who runs it.
            </h2>
            <p className="section-description">
              Look for the management label on each listing. It tells you who
              operates the property, so you know where you stand.
            </p>
          </div>
          <div className="ownership-comparison">
            <div>
              <OwnershipMark ownership="APNASTAY" />
              <h3>Part of APNASTAY.</h3>
              <p>
                Properties operated or managed by APNASTAY, within the APNASTAY
                ecosystem.
              </p>
            </div>
            <div>
              <OwnershipMark ownership="PARTNER" />
              <h3>Independent. Connected.</h3>
              <p>
                PGs run by independent partner operators and listed through
                APNASTAY.
              </p>
            </div>
            <p className="ownership-note">
              Management is information, not a rating or a verification claim.
            </p>
          </div>
        </div>
      </section>
      <section
        className="container home-journey"
        aria-labelledby="journey-title"
      >
        <div className="journey-heading">
          <p className="eyebrow section-index">
            <span>03</span> From search to stay
          </p>
          <h2 id="journey-title" className="editorial-heading">
            Find it. Move in.
            <br />
            Make it yours.
          </h2>
          <p className="section-description">
            The APNASTAY vision: one connected journey, from your first search
            to your next move.
          </p>
        </div>
        <JourneySequence />
        <p className="journey-note">
          The journey we’re building. Booking, onboarding and stay tools will
          open in stages.
        </p>
      </section>
      <section className="home-everyday" aria-labelledby="everyday-title">
        <div className="container everyday-layout">
          <div className="everyday-copy">
            <p className="eyebrow section-index">
              <span>04</span> Life, connected
            </p>
            <h2 id="everyday-title" className="editorial-heading">
              Move in.
              <br />
              Stay in the loop.
            </h2>
            <p className="section-description">
              A room is only the beginning. We’re bringing the details of PG
              life together, so your stay can be easier to keep track of.
            </p>
            <dl className="everyday-details">
              <div>
                <dt>Your essentials</dt>
                <dd>Rent, payments &amp; receipts</dd>
              </div>
              <div>
                <dt>Your day to day</dt>
                <dd>Room information, requests &amp; notices</dd>
              </div>
              <div>
                <dt>Your next move</dt>
                <dd>Checkout notice, in one place</dd>
              </div>
            </dl>
          </div>
          <ConnectedStayStudy />
        </div>
      </section>
      <section className="home-partner" aria-labelledby="partner-title">
        <div className="container partner-layout">
          <div>
            <p className="eyebrow">For PG owners &amp; operators</p>
            <h2 id="partner-title">
              Run a PG?
              <br />
              Let’s build what’s next.
            </h2>
          </div>
          <div className="partner-copy">
            <p>
              A place for your business in a more connected PG ecosystem.
              Explore the upcoming APNASTAY listing and management services for
              independent operators.
            </p>
            <Link href="/partner-with-us" className="button discovery-button">
              Partner with APNASTAY <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </section>
      <section className="container home-about" aria-labelledby="about-title">
        <p className="eyebrow section-index">This is APNASTAY</p>
        <h2 id="about-title">
          A new city.
          <br />A place to <em>belong.</em>
        </h2>
        <div>
          <p>
            APNASTAY is bringing PG discovery and stay management closer
            together. For the people finding a place, and the people who run it.
          </p>
          <Link href="/about" className="text-link">
            About APNASTAY <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>
    </>
  );
}
