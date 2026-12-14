import { BusinessHeader, Status } from "@/frontend/components/super-admin/ui";
import { getSystemSettings } from "@/server/repositories/super-admin";

export default async function Page() {
  const settings = await getSystemSettings();
  const providers = [
    { name: "DigiLocker", ready: settings.identity.digiLocker },
    { name: "UIDAI Offline e-KYC", ready: settings.identity.uidaiOffline },
    { name: "PAN provider", ready: settings.identity.pan },
    { name: "Development verifier", ready: settings.identity.developmentMock },
  ];
  return (
    <div className="sa-page narrow">
      <BusinessHeader
        eyebrow="Safe global configuration"
        title="System Settings"
        description="Operational defaults and provider readiness only. Secrets and generic database settings are never displayed here."
      />
      <section className="sa-panel">
        <h2>Operational defaults</h2>
        <dl className="sa-details">
          <div>
            <dt>Default timezone</dt>
            <dd>{settings.timeZone}</dd>
          </div>
          <div>
            <dt>Default currency</dt>
            <dd>{settings.defaultCurrency}</dd>
          </div>
          <div>
            <dt>Supported currencies</dt>
            <dd>{settings.supportedCurrencies.join(", ")}</dd>
          </div>
          <div>
            <dt>Email delivery</dt>
            <dd>{settings.emailProvider}</dd>
          </div>
          <div>
            <dt>Property finance configuration</dt>
            <dd>
              {settings.financeConfiguration.configured} of{" "}
              {settings.financeConfiguration.total} owned properties
            </dd>
          </div>
        </dl>
        <p className="sa-note">
          These global runtime values are deployment-managed. Property-specific
          timezone, due day, and proration are managed from each property’s
          configuration page.
        </p>
      </section>
      <section className="sa-panel">
        <div className="sa-section-heading">
          <h2>Identity provider status</h2>
          <span>No credentials shown</span>
        </div>
        {providers.map((provider) => (
          <article className="sa-list-row" key={provider.name}>
            <strong>{provider.name}</strong>
            <Status tone={provider.ready ? "good" : "neutral"}>
              {provider.ready ? "Available" : "Not configured"}
            </Status>
          </article>
        ))}
        <p className="sa-boundary-note">
          Availability is configuration status, not an assurance claim about any
          tenant.
        </p>
      </section>
    </div>
  );
}
