import { PublicShell } from "@/frontend/components/layout/public-shell";
import { PublicPlaceholder } from "@/frontend/components/layout/public-placeholder";
export default function NotFound() {
  return (
    <PublicShell>
      <PublicPlaceholder
        eyebrow="PAGE NOT FOUND"
        title="Let’s find your way back."
        description="This page isn’t available."
        asideHref="/"
        asideTitle="Start again"
        asideText="Return to APNASTAY to continue."
        asideLink="Back to home"
      />
    </PublicShell>
  );
}
