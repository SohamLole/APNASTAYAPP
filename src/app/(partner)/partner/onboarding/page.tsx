import { redirect } from "next/navigation";
import { OrganizationForm } from "@/frontend/components/partner/forms";
import { requirePortal } from "@/server/authorization/guards";
export default async function Page() {
  const user = await requirePortal("partner");
  if (user.partnerMemberships.length) redirect("/partner");
  return (
    <div className="partner-page">
      <header className="portal-page-header">
        <p className="eyebrow">Partner onboarding</p>
        <h1>Create your organization</h1>
        <p>
          Your email is verified. Add the business details that your team and
          subscription will use. Tax IDs can wait until billing requires them.
        </p>
      </header>
      <section className="partner-card">
        <OrganizationForm />
      </section>
    </div>
  );
}
