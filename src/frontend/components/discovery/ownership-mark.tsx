import type { PublicProperty } from "@/domain/discovery/public-property";
export function OwnershipMark({
  ownership,
}: {
  ownership: PublicProperty["ownership"];
}) {
  return (
    <span className={`ownership-mark ownership-${ownership.toLowerCase()}`}>
      <span aria-hidden="true" />
      {ownership === "APNASTAY" ? "Managed by APNASTAY" : "Partner property"}
    </span>
  );
}
