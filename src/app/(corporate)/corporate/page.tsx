import { PortalPlaceholder } from "@/frontend/components/layout/portal-placeholder";
import { requirePortal } from "@/server/authorization/guards";
export default async function Page() {
  await requirePortal("corporate");
  return (
    <PortalPlaceholder
      eyebrow="CORPORATE BILLING"
      title="A clear view of accommodation billing."
      description="A dedicated workspace for your organization’s authorized billing."
      emptyTitle="Billing tools are being prepared."
      emptyDescription="Authorized accommodation charges and payment records will appear here in a later phase."
    />
  );
}
