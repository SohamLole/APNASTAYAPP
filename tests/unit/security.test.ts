import { describe, expect, it } from "vitest";
import {
  loginSchema,
  tenantInvitationSchema,
  activationSchema,
} from "@/domain/auth/schemas";
import { redactAuditMetadata } from "@/server/audit/redaction";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { createToken, hashToken } from "@/server/security/tokens";
import { parseEnvironment } from "@/server/config/env";
import { validateAssurance } from "@/server/identity/verification";
import { canTransition } from "@/domain/tenants/lifecycle";

describe("security conventions", () => {
  it("rejects role and scope mass assignment", () => {
    expect(
      loginSchema.safeParse({
        email: "test@example.invalid",
        password: "test",
        role: "SUPER_ADMIN",
      }).success,
    ).toBe(false);
    expect(
      tenantInvitationSchema.safeParse({
        name: "Fictional User",
        email: "test@example.invalid",
        propertyId: crypto.randomUUID(),
      }).success,
    ).toBe(false);
    expect(
      tenantInvitationSchema.safeParse({
        name: "Fictional User",
        email: "test@example.invalid",
        password: "admin-chosen-password",
      }).success,
    ).toBe(false);
  });
  it("allows long passphrases without arbitrary composition rules", () => {
    expect(
      activationSchema.safeParse({
        token: createToken(),
        password: "a long memorable quiet phrase",
      }).success,
    ).toBe(true);
    expect(
      activationSchema.safeParse({
        token: createToken(),
        password: "too short",
      }).success,
    ).toBe(false);
  });
  it("hashes with salted Argon2id and verifies correctly", async () => {
    const password = "unmistakably fictional test passphrase";
    const first = await hashPassword(password);
    const second = await hashPassword(password);
    expect(first).toMatch(/^\$argon2id\$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword({ hash: first, password })).toBe(true);
    expect(await verifyPassword({ hash: first, password: "wrong" })).toBe(
      false,
    );
  });
  it("uses random 256-bit activation tokens and stores digests", () => {
    const token = createToken();
    expect(token).toHaveLength(43);
    expect(token).not.toBe(createToken());
    expect(hashToken(token)).toMatch(/^[a-f0-9]{64}$/);
  });
  it("drops sensitive, nested, and arbitrary audit fields and values", () => {
    expect(
      redactAuditMetadata({
        password: "secret",
        token: "secret",
        aadhaar: "123456789012",
        nested: { pan: "secret" },
        reason: "123456789012",
        kind: "TENANT",
      }),
    ).toEqual({ kind: "TENANT" });
  });
  it("fails closed for production development-mail or missing secrets", () => {
    const input = {
      DATABASE_URL: "postgresql://localhost/test",
      AUTH_SECRET: "x".repeat(48),
      APP_URL: "https://example.invalid",
      EMAIL_PROVIDER: "development",
    };
    expect(() => parseEnvironment(input, true)).toThrow();
    expect(() =>
      parseEnvironment({ ...input, AUTH_SECRET: "" }, false),
    ).toThrow();
    expect(() =>
      parseEnvironment({ ...input, EMAIL_PROVIDER: "smtp" }, true),
    ).toThrow();
  });
  it("requires a trusted, sanitized ingress address header in production", () => {
    const input = {
      DATABASE_URL: "postgresql://localhost/test",
      AUTH_SECRET: "x".repeat(48),
      APP_URL: "https://example.invalid",
      EMAIL_PROVIDER: "smtp" as const,
      EMAIL_FROM: "ops@example.invalid",
      SMTP_HOST: "smtp.example.invalid",
      SMTP_PORT: "587",
      SMTP_USER: "ops",
      SMTP_PASSWORD: "not-a-real-password",
    };
    expect(() => parseEnvironment(input, true)).toThrow(
      /trusted ingress IP header/,
    );
    expect(() =>
      parseEnvironment(
        { ...input, TRUSTED_PROXY_IP_HEADER: "x-forwarded-for" },
        true,
      ),
    ).not.toThrow();
    expect(() =>
      parseEnvironment(
        {
          ...input,
          TRUSTED_PROXY_IP_HEADER: "x-nf-client-connection-ip",
        },
        true,
      ),
    ).not.toThrow();
  });
  it("manual documents cannot become government verified", () => {
    expect(() =>
      validateAssurance("MANUAL_DOCUMENT", {
        status: "VERIFIED",
        assurance: "GOVERNMENT_BACKED",
        verifiedAt: new Date(),
      }),
    ).toThrow();
    expect(() =>
      validateAssurance("DIGILOCKER", {
        status: "VERIFIED",
        assurance: "GOVERNMENT_BACKED",
      }),
    ).toThrow();
    expect(() =>
      validateAssurance("DEVELOPMENT_MOCK", {
        status: "VERIFIED",
        assurance: "GOVERNMENT_BACKED",
        verifiedAt: new Date(),
      }),
    ).toThrow();
  });
  it("fails closed for partial identity-provider configuration", () => {
    const input = {
      DATABASE_URL: "postgresql://localhost/test",
      AUTH_SECRET: "x".repeat(48),
      APP_URL: "http://localhost:3000",
      EMAIL_PROVIDER: "development" as const,
    };
    expect(() =>
      parseEnvironment({ ...input, DIGILOCKER_CLIENT_ID: "configured" }, false),
    ).toThrow();
    expect(() =>
      parseEnvironment({ ...input, UIDAI_OFFLINE_ENABLED: "true" }, false),
    ).toThrow();
  });
  it("requires all Cloudinary credentials together", () => {
    const input = {
      DATABASE_URL: "postgresql://localhost/test",
      AUTH_SECRET: "x".repeat(48),
      APP_URL: "http://localhost:3000",
      EMAIL_PROVIDER: "development",
    };
    expect(() =>
      parseEnvironment({ ...input, CLOUDINARY_CLOUD_NAME: "apnastay" }, false),
    ).toThrow(/Cloudinary requires/);
    expect(() =>
      parseEnvironment(
        {
          ...input,
          CLOUDINARY_CLOUD_NAME: "apnastay",
          CLOUDINARY_API_KEY: "123456",
          CLOUDINARY_API_SECRET: "test-secret",
        },
        false,
      ),
    ).not.toThrow();
  });
  it("activation does not skip phone, identity, or approval states", () => {
    expect(canTransition("INVITED", "ACTIVE")).toBe(false);
    expect(canTransition("INVITED", "PHONE_VERIFICATION_PENDING")).toBe(true);
    expect(canTransition("CHECKED_OUT", "ACTIVE")).toBe(false);
  });
});
