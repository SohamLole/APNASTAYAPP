export function FoundationNote({
  children = "Development preview · Application shell. Content and features will be added in the next phase.",
}: {
  children?: React.ReactNode;
}) {
  if (process.env.NODE_ENV === "production") return null;
  return <p className="foundation-note">{children}</p>;
}
