// Only used in the guarded disposable test database. Never imported by the app.
export const fixturePassword = "FICTIONAL browser-test passphrase only";
export const fixtureUsers = [
  {
    context: "tenant",
    email: "e2e-tenant@example.invalid",
    title: "Your space, at a glance.",
  },
  {
    context: "admin",
    email: "e2e-admin@example.invalid",
    title: "Your property, in focus.",
  },
  {
    context: "super-admin",
    email: "e2e-super@example.invalid",
    title: "A wider view of APNASTAY.",
  },
  {
    context: "partner",
    email: "e2e-partner@example.invalid",
    title: "A place for your business.",
  },
  {
    context: "corporate",
    email: "e2e-corporate@example.invalid",
    title: "A clear view of accommodation billing.",
  },
] as const;
