import { ButtonLink } from "@/frontend/components/ui/button";
import { FoundationNote } from "./foundation-note";

export function PublicPlaceholder({
  title,
  description,
  eyebrow,
  asideTitle = "Already with APNASTAY?",
  asideText = "Use your invited account to access your space.",
  asideHref = "/login",
  asideLink = "Go to login",
  home = false,
}: {
  title: string;
  description: string;
  eyebrow: string;
  asideTitle?: string;
  asideText?: string;
  asideHref?: string;
  asideLink?: string;
  home?: boolean;
}) {
  return (
    <div className="container">
      <section className="public-intro" aria-labelledby="page-title">
        <div className="public-copy">
          <p className="eyebrow">{eyebrow}</p>
          <h1 id="page-title" className="public-title">
            {title}
          </h1>
          <p className="public-description">{description}</p>
          {home && (
            <div className="public-actions">
              <ButtonLink href="/pg">
                Find a PG <span aria-hidden="true">↗</span>
              </ButtonLink>
              <ButtonLink href="/partner-with-us" secondary>
                Partner with us
              </ButtonLink>
            </div>
          )}
        </div>
        <aside className="intro-aside">
          <h2>{asideTitle}</h2>
          <p>{asideText}</p>
          <a className="text-link" href={asideHref}>
            {asideLink} <span aria-hidden="true">↗</span>
          </a>
        </aside>
      </section>
      <FoundationNote />
    </div>
  );
}
