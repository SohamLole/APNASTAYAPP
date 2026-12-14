export function ArchitecturalPlaceholder({
  hero = false,
  decorative = false,
}: {
  hero?: boolean;
  decorative?: boolean;
}) {
  return (
    <div
      className={`architectural-placeholder ${hero ? "architectural-placeholder-hero" : ""}`}
      aria-hidden={decorative || undefined}
    >
      <div className="architectural-lines" aria-hidden="true">
        <span className="portal-backplane" />
        <span className="portal-ground" />
        <span className="portal-frame">
          <span className="portal-opening" />
        </span>
        <span className="portal-accent" />
        <span className="portal-threshold" />
      </div>
      {decorative ? null : hero ? (
        <div className="visual-foreground">
          <span className="visual-foreground-mark" aria-hidden="true" />
          <div>
            <p>Your next place starts here.</p>
            <span>Discover PG living with APNASTAY.</span>
          </div>
        </div>
      ) : (
        <span className="property-photo-note">
          Property photography to come
        </span>
      )}
    </div>
  );
}
