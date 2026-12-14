import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";
import { getDb } from "@/database/client";
import { getEnv } from "@/server/config/env";
import { requireTenant } from "@/server/authorization/guards";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";
import { consumeLimit } from "@/server/security/rate-limit";
import { AccessError, OperationError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";
import { DIGILOCKER_ENDPOINTS, digiLockerConfiguration } from "./configuration";
import { identityMismatch } from "./matching";

const ATTEMPT_TTL_MS = 10 * 60 * 1000;
const MAX_PROVIDER_RESPONSE_BYTES = 128 * 1024;

const tokenSchema = z
  .object({
    access_token: z.string().min(16).max(4096),
    token_type: z.literal("Bearer"),
    name: z.string().trim().min(1).max(200),
    dob: z
      .string()
      .regex(/^\d{8}$/)
      .optional(),
    reference_key: z.string().max(1000).optional(),
  })
  .passthrough();

const issuedDocumentsSchema = z
  .object({
    items: z.array(
      z
        .object({
          type: z.literal("file"),
          uri: z.string().trim().min(1).max(1000),
          doctype: z.string().trim().min(1).max(40),
          issuerid: z.string().trim().min(1).max(200),
          issuer: z.string().trim().max(300).optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function pkceVerifier(state: string) {
  return createHmac("sha256", getEnv().AUTH_SECRET)
    .update(`digilocker-pkce:${state}`)
    .digest("base64url");
}

function providerReference(uri: string) {
  return createHmac("sha256", getEnv().AUTH_SECRET)
    .update(`digilocker-issued-document:${uri}`)
    .digest("hex");
}

function parseProviderDob(value?: string) {
  if (!value) return undefined;
  const day = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const year = Number(value.slice(4));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return undefined;
  return date;
}

async function providerJson(response: Response) {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > MAX_PROVIDER_RESPONSE_BYTES)
    throw new Error("provider_response_too_large");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > MAX_PROVIDER_RESPONSE_BYTES)
    throw new Error("provider_response_too_large");
  try {
    return JSON.parse(Buffer.from(bytes).toString("utf8")) as unknown;
  } finally {
    bytes.fill(0);
  }
}

async function providerFetch(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function startDigiLockerVerification(consent: boolean) {
  if (!consent)
    throw new OperationError(
      "Consent is required for DigiLocker verification.",
    );
  const config = digiLockerConfiguration();
  if (!config)
    throw new OperationError("DigiLocker verification is not configured.");
  const auth = await requireTenant();
  await consumeLimit("identity-digilocker-start", auth.userId, 8, 3600);
  const statePart = randomBytes(32).toString("base64url");
  const noncePart = randomBytes(32).toString("base64url");
  const state = `${statePart}.${noncePart}`;
  const expiresAt = new Date(Date.now() + ATTEMPT_TTL_MS);
  await getDb().$transaction(async (tx) => {
    const stay = await requireCurrentTenantStay(tx, auth.tenantId);
    const verification = await tx.identityVerification.create({
      data: {
        tenantId: auth.tenantId,
        method: "DIGILOCKER",
        provider: "DIGILOCKER",
        status: "IN_PROGRESS",
        assurance: "NONE",
        initiatedAt: new Date(),
        expiresAt,
        attempts: {
          create: {
            stateHash: sha256(statePart),
            nonceHash: sha256(noncePart),
            expiresAt,
          },
        },
      },
    });
    await writeAudit(tx, {
      action: "IDENTITY_VERIFICATION_STARTED",
      subjectType: "IdentityVerification",
      subjectId: verification.id,
      actorId: auth.userId,
      propertyId: stay.propertyId,
    });
  });
  const verifier = pkceVerifier(state);
  const authorization = new URL(DIGILOCKER_ENDPOINTS.authorize);
  authorization.searchParams.set("response_type", "code");
  authorization.searchParams.set("client_id", config.clientId);
  authorization.searchParams.set("redirect_uri", config.redirectUri);
  authorization.searchParams.set("state", state);
  authorization.searchParams.set(
    "code_challenge",
    createHash("sha256").update(verifier).digest("base64url"),
  );
  authorization.searchParams.set("code_challenge_method", "S256");
  return { redirectTo: authorization.toString() };
}

type CallbackInput = { state?: string; code?: string; error?: string };

export async function completeDigiLockerCallback(input: CallbackInput) {
  const config = digiLockerConfiguration();
  if (!config) throw new AccessError(404);
  const auth = await requireTenant();
  await consumeLimit("identity-digilocker-callback", auth.userId, 20, 3600);
  if (
    !input.state ||
    input.state.length > 200 ||
    !/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]{43}$/.test(input.state)
  )
    throw new AccessError(403);
  const [statePart, noncePart] = input.state.split(".");
  const stateHash = sha256(statePart);
  const attempt = await getDb().identityVerificationAttempt.findUnique({
    where: { stateHash },
    select: {
      id: true,
      nonceHash: true,
      expiresAt: true,
      consumedAt: true,
      verification: {
        select: { id: true, tenantId: true, status: true },
      },
    },
  });
  if (!attempt || attempt.verification.tenantId !== auth.tenantId)
    throw new AccessError(403);
  const expectedNonce = Buffer.from(attempt.nonceHash, "hex");
  const actualNonce = Buffer.from(sha256(noncePart), "hex");
  if (
    expectedNonce.length !== actualNonce.length ||
    !timingSafeEqual(expectedNonce, actualNonce)
  )
    throw new AccessError(403);
  if (attempt.consumedAt) return { outcome: "ALREADY_PROCESSED" as const };

  const claim = await getDb().$transaction(async (tx) => {
    const current = await tx.identityVerificationAttempt.updateMany({
      where: { id: attempt.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (!current.count) return false;
    const stay = await requireCurrentTenantStay(tx, auth.tenantId);
    await writeAudit(tx, {
      action: "IDENTITY_PROVIDER_CALLBACK_RECEIVED",
      subjectType: "IdentityVerification",
      subjectId: attempt.verification.id,
      actorId: auth.userId,
      propertyId: stay.propertyId,
    });
    if (attempt.expiresAt <= new Date()) {
      await tx.identityVerification.update({
        where: { id: attempt.verification.id },
        data: { status: "EXPIRED", failureCode: "ATTEMPT_EXPIRED" },
      });
      await writeAudit(tx, {
        action: "IDENTITY_VERIFICATION_EXPIRED",
        subjectType: "IdentityVerification",
        subjectId: attempt.verification.id,
        actorId: auth.userId,
        propertyId: stay.propertyId,
      });
      return false;
    }
    return true;
  });
  if (!claim) return { outcome: "EXPIRED_OR_PROCESSED" as const };

  if (input.error) {
    await finishFailure(
      attempt.verification.id,
      auth,
      input.error === "access_denied" ? "CONSENT_CANCELLED" : "PROVIDER_ERROR",
    );
    return { outcome: "FAILED" as const };
  }
  if (!input.code || input.code.length > 4096) {
    await finishFailure(attempt.verification.id, auth, "INVALID_CALLBACK");
    return { outcome: "FAILED" as const };
  }

  let accessToken: string | undefined;
  try {
    const tokenResponse = await providerFetch(DIGILOCKER_ENDPOINTS.token, {
      method: "POST",
      headers: {
        Authorization:
          "Basic " +
          Buffer.from(`${config.clientId}:${config.clientSecret}`).toString(
            "base64",
          ),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        code: input.code,
        grant_type: "authorization_code",
        redirect_uri: config.redirectUri,
        code_verifier: pkceVerifier(input.state),
      }),
    });
    if (!tokenResponse.ok) throw new Error("token_exchange_failed");
    const token = tokenSchema.parse(await providerJson(tokenResponse));
    accessToken = token.access_token;
    const issuedResponse = await providerFetch(
      DIGILOCKER_ENDPOINTS.issuedDocuments,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!issuedResponse.ok) throw new Error("issued_documents_failed");
    const issued = issuedDocumentsSchema.parse(
      await providerJson(issuedResponse),
    );
    const document = issued.items.find(
      (item) =>
        item.issuerid === config.requiredIssuerId &&
        item.doctype === config.requiredDocumentType,
    );
    if (!document) {
      await finishFailure(
        attempt.verification.id,
        auth,
        "ISSUER_DOCUMENT_NOT_FOUND",
      );
      return { outcome: "FAILED" as const };
    }
    const profile = await getDb().tenantProfile.findUniqueOrThrow({
      where: { id: auth.tenantId },
      select: {
        dateOfBirth: true,
        user: { select: { name: true } },
      },
    });
    const verifiedDateOfBirth = parseProviderDob(token.dob);
    if (token.dob && !verifiedDateOfBirth)
      throw new Error("invalid_provider_date");
    const mismatch = identityMismatch({
      profileName: profile.user.name,
      profileDateOfBirth: profile.dateOfBirth,
      verifiedName: token.name,
      verifiedDateOfBirth,
    });
    await getDb().$transaction(async (tx) => {
      const stay = await requireCurrentTenantStay(tx, auth.tenantId);
      await tx.identityVerification.update({
        where: { id: attempt.verification.id },
        data: {
          status: mismatch ? "REQUIRES_REVIEW" : "VERIFIED",
          assurance: "GOVERNMENT_BACKED",
          providerReference: providerReference(document.uri),
          verifiedName: token.name,
          verifiedDateOfBirth,
          verifiedAt: mismatch ? null : new Date(),
          failureCode: mismatch,
          expiresAt: null,
        },
      });
      await writeAudit(tx, {
        action: mismatch
          ? "IDENTITY_VERIFICATION_REVIEW_REQUIRED"
          : "IDENTITY_VERIFICATION_SUCCEEDED",
        subjectType: "IdentityVerification",
        subjectId: attempt.verification.id,
        actorId: auth.userId,
        propertyId: stay.propertyId,
      });
    });
    return {
      outcome: mismatch ? ("REQUIRES_REVIEW" as const) : ("VERIFIED" as const),
    };
  } catch {
    await finishFailure(attempt.verification.id, auth, "PROVIDER_UNAVAILABLE");
    return { outcome: "FAILED" as const };
  } finally {
    if (accessToken)
      await providerFetch(DIGILOCKER_ENDPOINTS.revoke, {
        method: "POST",
        headers: {
          Authorization:
            "Basic " +
            Buffer.from(`${config.clientId}:${config.clientSecret}`).toString(
              "base64",
            ),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ token: accessToken }),
      }).catch(() => undefined);
  }
}

async function finishFailure(
  verificationId: string,
  auth: { userId: string; tenantId: string },
  failureCode: string,
) {
  await getDb().$transaction(async (tx) => {
    const stay = await requireCurrentTenantStay(tx, auth.tenantId);
    await tx.identityVerification.update({
      where: { id: verificationId },
      data: {
        status: "FAILED",
        assurance: "NONE",
        failureCode,
        expiresAt: null,
      },
    });
    await writeAudit(tx, {
      action: "IDENTITY_VERIFICATION_FAILED",
      subjectType: "IdentityVerification",
      subjectId: verificationId,
      actorId: auth.userId,
      propertyId: stay.propertyId,
    });
  });
}
