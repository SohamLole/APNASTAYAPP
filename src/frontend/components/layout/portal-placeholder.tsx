import { FoundationNote } from "./foundation-note";

export function PortalPlaceholder({
  eyebrow,
  title,
  description,
  emptyTitle,
  emptyDescription,
}: {
  eyebrow: string;
  title: string;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
}) {
  return (
    <>
      <header className="portal-page-header">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      <section className="empty-state">
        <h2>{emptyTitle}</h2>
        <p>{emptyDescription}</p>
        <FoundationNote>
          Development preview · This protected workspace establishes the layout
          for future features.
        </FoundationNote>
      </section>
    </>
  );
}
