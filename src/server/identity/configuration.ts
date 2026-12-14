import "server-only";
import { getEnv } from "@/server/config/env";
import { developmentLoginEnabled } from "@/server/auth/development";
import { panProvider } from "./pan-provider";

export const DIGILOCKER_ENDPOINTS = {
  authorize: "https://api.digitallocker.gov.in/public/oauth2/1/authorize",
  token: "https://api.digitallocker.gov.in/public/oauth2/1/token",
  revoke: "https://api.digitallocker.gov.in/public/oauth2/1/revoke",
  issuedDocuments:
    "https://api.digitallocker.gov.in/public/oauth2/2/files/issued",
} as const;

export function digiLockerConfiguration() {
  const env = getEnv();
  if (
    !env.DIGILOCKER_CLIENT_ID ||
    !env.DIGILOCKER_CLIENT_SECRET ||
    !env.DIGILOCKER_REDIRECT_URI ||
    !env.DIGILOCKER_REQUIRED_ISSUER_ID ||
    !env.DIGILOCKER_REQUIRED_DOCUMENT_TYPE
  )
    return null;
  return {
    clientId: env.DIGILOCKER_CLIENT_ID,
    clientSecret: env.DIGILOCKER_CLIENT_SECRET,
    redirectUri: env.DIGILOCKER_REDIRECT_URI,
    requiredIssuerId: env.DIGILOCKER_REQUIRED_ISSUER_ID,
    requiredDocumentType: env.DIGILOCKER_REQUIRED_DOCUMENT_TYPE,
  };
}

export function identityAvailability() {
  const env = getEnv();
  return {
    digiLocker: Boolean(digiLockerConfiguration()),
    uidaiOffline:
      env.UIDAI_OFFLINE_ENABLED === "true" &&
      Boolean(env.UIDAI_OFFLINE_CERTIFICATES_BASE64),
    pan: panProvider().available,
    developmentMock: developmentLoginEnabled(),
  };
}
