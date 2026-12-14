import "server-only";
import { z } from "zod";

const schema = z.object({
  APNASTAY_DEV_LOGIN_ENABLED: z.enum(["true", "false"]).default("false"),
  DATABASE_URL: z.url().refine((url) => /^postgres(ql)?:\/\//.test(url)),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  DATABASE_URL_UNPOOLED: z
    .url()
    .refine((url) => /^postgres(ql)?:\/\//.test(url))
    .optional(),
  NEON_BRANCH: z.string().min(1).optional(),
  NEON_REALTIME_URL: z.url().optional(),
  NEON_REALTIME_SECRET: z.string().min(32).optional(),
  AUTH_SECRET: z.string().min(32),
  APP_URL: z
    .url()
    .refine(
      (value) => new URL(value).pathname === "/",
      "APP_URL must be an origin",
    ),
  APP_TIMEZONE: z
    .string()
    .default("Asia/Kolkata")
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en-IN", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }),
  EMAIL_PROVIDER: z.enum(["development", "smtp"]),
  EMAIL_FROM: z.email().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  TRUSTED_PROXY_IP_HEADER: z
    .enum(["x-nf-client-connection-ip", "x-real-ip", "x-forwarded-for"])
    .optional(),
  CLOUDINARY_CLOUD_NAME: z
    .string()
    .regex(/^[a-z0-9_-]{1,50}$/)
    .optional(),
  CLOUDINARY_API_KEY: z.string().regex(/^\d+$/).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  DIGILOCKER_CLIENT_ID: z.string().min(1).max(200).optional(),
  DIGILOCKER_CLIENT_SECRET: z.string().min(16).max(1000).optional(),
  DIGILOCKER_REDIRECT_URI: z.url().optional(),
  DIGILOCKER_REQUIRED_ISSUER_ID: z.string().min(1).max(200).optional(),
  DIGILOCKER_REQUIRED_DOCUMENT_TYPE: z
    .string()
    .regex(/^[A-Za-z0-9]{1,20}$/)
    .optional(),
  UIDAI_OFFLINE_ENABLED: z.enum(["true", "false"]).default("false"),
  UIDAI_OFFLINE_CERTIFICATES_BASE64: z.string().min(100).optional(),
});

export function parseEnvironment(
  input: Record<string, string | undefined>,
  production: boolean,
) {
  const clean = Object.fromEntries(
    Object.entries(input).map(([key, value]) => [key, value || undefined]),
  );
  const result = schema.safeParse(clean);
  if (!result.success) {
    // Field names only: never echo environment values or connection strings.
    throw new Error(
      `Invalid server configuration: ${[...new Set(result.error.issues.map((issue) => issue.path[0]))].join(", ")}`,
    );
  }
  const env = result.data;
  if (production && env.APNASTAY_DEV_LOGIN_ENABLED === "true")
    throw new Error(
      "APNASTAY_DEV_LOGIN_ENABLED must never be enabled in production.",
    );
  if (
    production &&
    (new URL(env.APP_URL).protocol !== "https:" ||
      env.EMAIL_PROVIDER !== "smtp")
  ) {
    throw new Error(
      "Production requires HTTPS APP_URL and a configured SMTP email provider.",
    );
  }
  if (production && !env.TRUSTED_PROXY_IP_HEADER) {
    throw new Error(
      "Production requires a trusted ingress IP header for abuse controls.",
    );
  }
  if (
    env.EMAIL_PROVIDER === "smtp" &&
    (!env.EMAIL_FROM ||
      !env.SMTP_HOST ||
      !env.SMTP_PORT ||
      !env.SMTP_USER ||
      !env.SMTP_PASSWORD)
  ) {
    throw new Error(
      "SMTP requires EMAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASSWORD.",
    );
  }
  const cloudinary = [
    env.CLOUDINARY_CLOUD_NAME,
    env.CLOUDINARY_API_KEY,
    env.CLOUDINARY_API_SECRET,
  ];
  if (cloudinary.some(Boolean) && !cloudinary.every(Boolean))
    throw new Error("Cloudinary requires cloud name, API key and API secret.");
  const digiLocker = [
    env.DIGILOCKER_CLIENT_ID,
    env.DIGILOCKER_CLIENT_SECRET,
    env.DIGILOCKER_REDIRECT_URI,
    env.DIGILOCKER_REQUIRED_ISSUER_ID,
    env.DIGILOCKER_REQUIRED_DOCUMENT_TYPE,
  ];
  if (digiLocker.some(Boolean) && !digiLocker.every(Boolean))
    throw new Error(
      "DigiLocker requires client ID, client secret, redirect URI, issuer ID and document type.",
    );
  if (env.DIGILOCKER_REDIRECT_URI) {
    const callback = new URL(env.DIGILOCKER_REDIRECT_URI);
    if (
      callback.origin !== new URL(env.APP_URL).origin ||
      callback.pathname !== "/api/identity/digilocker/callback" ||
      callback.search ||
      callback.hash
    )
      throw new Error(
        "DIGILOCKER_REDIRECT_URI must be the APNASTAY DigiLocker callback.",
      );
  }
  if (
    env.UIDAI_OFFLINE_ENABLED === "true" &&
    !env.UIDAI_OFFLINE_CERTIFICATES_BASE64
  )
    throw new Error(
      "UIDAI offline verification requires pinned official certificates.",
    );
  return env;
}

export function getEnv() {
  return parseEnvironment(process.env, process.env.NODE_ENV === "production");
}

export function getRealtimeEnv() {
  const env = getEnv();
  if (!env.NEON_REALTIME_URL || !env.NEON_REALTIME_SECRET) {
    throw new Error(
      "Invalid server configuration: NEON_REALTIME_URL, NEON_REALTIME_SECRET",
    );
  }
  return {
    DATABASE_URL: env.DATABASE_URL,
    NEON_REALTIME_URL: env.NEON_REALTIME_URL,
    NEON_REALTIME_SECRET: env.NEON_REALTIME_SECRET,
  };
}
