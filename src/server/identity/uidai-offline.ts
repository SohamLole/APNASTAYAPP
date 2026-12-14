import "server-only";
import {
  createHmac,
  verify as verifySignature,
  X509Certificate,
} from "node:crypto";
import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
} from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { Uint8ArrayReader, ZipReader, type FileEntry } from "@zip.js/zip.js";
import { getEnv } from "@/server/config/env";
import { getDb } from "@/database/client";
import { requireTenant } from "@/server/authorization/guards";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";
import { consumeLimit } from "@/server/security/rate-limit";
import { OperationError } from "@/server/security/errors";
import { writeAudit } from "@/server/audit/service";
import { identityMismatch } from "./matching";

export const UIDAI_MAX_PACKAGE_BYTES = 5 * 1024 * 1024;
const UIDAI_MAX_XML_BYTES = 2 * 1024 * 1024;

type FailureCode =
  | "MALFORMED_OFFLINE_PACKAGE"
  | "SHARE_CODE_FAILED"
  | "SIGNATURE_VALIDATION_FAILED"
  | "CERTIFICATE_UNAVAILABLE"
  | "NAME_MISMATCH"
  | "DOB_MISMATCH";

class OfflineKycError extends Error {
  constructor(readonly code: FailureCode) {
    super(code);
  }
}

function certificates() {
  const encoded = getEnv().UIDAI_OFFLINE_CERTIFICATES_BASE64;
  if (!encoded) return [];
  try {
    return encoded.split(";").map((value) => {
      if (!/^[A-Za-z0-9+/=\r\n]+$/.test(value) || value.length > 20_000)
        throw new Error("invalid_certificate_encoding");
      return new X509Certificate(Buffer.from(value, "base64"));
    });
  } catch {
    return [];
  }
}

function isCurrentlyValid(certificate: X509Certificate) {
  const now = Date.now();
  return (
    Date.parse(certificate.validFrom) <= now &&
    Date.parse(certificate.validTo) >= now
  );
}

async function extractXml(packageBytes: Uint8Array, shareCode: string) {
  if (
    packageBytes.byteLength < 4 ||
    packageBytes.byteLength > UIDAI_MAX_PACKAGE_BYTES ||
    packageBytes[0] !== 0x50 ||
    packageBytes[1] !== 0x4b
  )
    throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  const reader = new ZipReader(new Uint8ArrayReader(packageBytes), {
    password: shareCode,
    strictness: "strict",
  });
  try {
    const entries = await reader.getEntries();
    if (entries.length !== 1 || entries[0].directory)
      throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
    const entry = entries[0] as FileEntry;
    if (
      !entry.encrypted ||
      !/^[^/\\]{1,120}\.xml$/i.test(entry.filename) ||
      entry.uncompressedSize < 1 ||
      entry.uncompressedSize > UIDAI_MAX_XML_BYTES ||
      entry.compressedSize > UIDAI_MAX_PACKAGE_BYTES
    )
      throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
    const chunks: Uint8Array[] = [];
    let size = 0;
    const output = new WritableStream<Uint8Array>({
      write(chunk) {
        size += chunk.byteLength;
        if (size > UIDAI_MAX_XML_BYTES)
          throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
        chunks.push(chunk.slice());
      },
    });
    try {
      await entry.getData(output, {
        password: shareCode,
        checkCrc32: true,
        checkAuthenticationCode: true,
        checkOverlappingEntry: true,
        strictness: "strict",
      });
    } catch (error) {
      if (error instanceof OfflineKycError) throw error;
      throw new OfflineKycError("SHARE_CODE_FAILED");
    }
    return Buffer.concat(
      chunks.map((chunk) => Buffer.from(chunk)),
      size,
    );
  } catch (error) {
    if (error instanceof OfflineKycError) throw error;
    throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  } finally {
    await reader.close().catch(() => undefined);
  }
}

function xmlDocument(xml: string) {
  if (
    xml.includes("<!DOCTYPE") ||
    xml.includes("<!ENTITY") ||
    xml.includes("\u0000")
  )
    throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  let parsingFailed = false;
  const document = new DOMParser({
    onError(level) {
      if (level !== "warning") parsingFailed = true;
    },
  }).parseFromString(xml, "application/xml");
  if (
    parsingFailed ||
    !document.documentElement ||
    document.documentElement.localName !== "OfflinePaperlessKyc"
  )
    throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  return document;
}

function verifyXmlSignature(xml: string, document: XmlDocument) {
  const trusted = certificates().filter(isCurrentlyValid);
  if (!trusted.length) throw new OfflineKycError("CERTIFICATE_UNAVAILABLE");
  const root = document.documentElement;
  if (!root) throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  const attributeSignature = root.getAttribute("s");
  if (attributeSignature) {
    if (!/^[A-Za-z0-9+/=]{300,500}$/.test(attributeSignature))
      throw new OfflineKycError("SIGNATURE_VALIDATION_FAILED");
    root.removeAttribute("s");
    const unsignedXml = new XMLSerializer().serializeToString(document);
    const signature = Buffer.from(attributeSignature, "base64");
    if (
      !trusted.some((certificate) =>
        verifySignature(
          "RSA-SHA256",
          Buffer.from(unsignedXml, "utf8"),
          certificate.publicKey,
          signature,
        ),
      )
    )
      throw new OfflineKycError("SIGNATURE_VALIDATION_FAILED");
    return;
  }

  const signatures = document.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "Signature",
  );
  if (signatures.length !== 1)
    throw new OfflineKycError("SIGNATURE_VALIDATION_FAILED");
  const methods = document.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "SignatureMethod",
  );
  const digests = document.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "DigestMethod",
  );
  const references = document.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "Reference",
  );
  const canonicalizationMethods = document.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "CanonicalizationMethod",
  );
  const transforms = document.getElementsByTagNameNS(
    "http://www.w3.org/2000/09/xmldsig#",
    "Transform",
  );
  if (
    methods.length !== 1 ||
    ![
      "http://www.w3.org/2000/09/xmldsig#rsa-sha1",
      "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    ].includes(methods[0].getAttribute("Algorithm") ?? "") ||
    digests.length !== 1 ||
    digests[0].getAttribute("Algorithm") !==
      "http://www.w3.org/2001/04/xmlenc#sha256" ||
    canonicalizationMethods.length !== 1 ||
    canonicalizationMethods[0].getAttribute("Algorithm") !==
      "http://www.w3.org/TR/2001/REC-xml-c14n-20010315" ||
    transforms.length !== 1 ||
    transforms[0].getAttribute("Algorithm") !==
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature" ||
    references.length !== 1 ||
    references[0].getAttribute("URI") !== ""
  )
    throw new OfflineKycError("SIGNATURE_VALIDATION_FAILED");
  for (const certificate of trusted) {
    try {
      const verifier = new SignedXml({
        publicCert: certificate.toString(),
        getCertFromKeyInfo: () => null,
      });
      verifier.loadSignature(
        new XMLSerializer().serializeToString(signatures[0]),
      );
      if (verifier.checkSignature(xml)) return;
    } catch {
      // Try the next explicitly pinned UIDAI signing certificate.
    }
  }
  throw new OfflineKycError("SIGNATURE_VALIDATION_FAILED");
}

function parseDob(value: string | null) {
  if (!value || /^\d{4}$/.test(value)) return undefined;
  const match = /^(\d{2})[-/]?(\d{2})[-/]?(\d{4})$/.exec(value);
  if (!match) return undefined;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const result = new Date(Date.UTC(year, month - 1, day));
  if (
    result.getUTCFullYear() !== year ||
    result.getUTCMonth() !== month - 1 ||
    result.getUTCDate() !== day
  )
    return undefined;
  return result;
}

function verifiedAttributes(document: XmlDocument) {
  const root = document.documentElement;
  if (!root) throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  const referenceId = root.getAttribute("referenceId");
  const uidData = document.getElementsByTagName("UidData");
  const poi = document.getElementsByTagName("Poi");
  if (
    !referenceId ||
    !/^\d{21}$/.test(referenceId) ||
    uidData.length !== 1 ||
    uidData[0].parentNode !== root ||
    poi.length !== 1 ||
    poi[0].parentNode !== uidData[0]
  )
    throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  const name = poi[0].getAttribute("name")?.normalize("NFKC").trim();
  if (!name || name.length > 200 || /[\u0000-\u001f]/.test(name))
    throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
  return {
    identifierLast4: referenceId.slice(0, 4),
    providerReference: createHmac("sha256", getEnv().AUTH_SECRET)
      .update(`uidai-offline-reference:${referenceId}`)
      .digest("hex"),
    verifiedName: name,
    verifiedDateOfBirth: parseDob(poi[0].getAttribute("dob")),
  };
}

export async function verifyUidaiOfflinePackage(input: {
  bytes: Uint8Array;
  mediaType: string;
  shareCode: string;
  consent: boolean;
}) {
  const env = getEnv();
  if (
    env.UIDAI_OFFLINE_ENABLED !== "true" ||
    !env.UIDAI_OFFLINE_CERTIFICATES_BASE64
  )
    throw new OperationError(
      "UIDAI Offline e-KYC verification is not configured.",
    );
  if (!input.consent)
    throw new OperationError("Consent is required for offline e-KYC.");
  if (
    !["application/zip", "application/x-zip-compressed"].includes(
      input.mediaType.toLowerCase(),
    ) ||
    input.shareCode.length < 4 ||
    input.shareCode.length > 64 ||
    /[\u0000-\u001f]/.test(input.shareCode)
  )
    throw new OperationError("Use the original e-KYC ZIP and its share code.");
  const auth = await requireTenant();
  await consumeLimit("identity-uidai-offline", auth.userId, 6, 3600);
  const verification = await getDb().$transaction(async (tx) => {
    const stay = await requireCurrentTenantStay(tx, auth.tenantId);
    const row = await tx.identityVerification.create({
      data: {
        tenantId: auth.tenantId,
        method: "UIDAI_OFFLINE_EKYC",
        provider: "UIDAI_OFFLINE_PAPERLESS_EKYC",
        status: "IN_PROGRESS",
        assurance: "NONE",
        initiatedAt: new Date(),
      },
    });
    await writeAudit(tx, {
      action: "IDENTITY_VERIFICATION_STARTED",
      subjectType: "IdentityVerification",
      subjectId: row.id,
      actorId: auth.userId,
      propertyId: stay.propertyId,
    });
    return row;
  });

  let xmlBytes: Buffer | undefined;
  try {
    xmlBytes = await extractXml(input.bytes, input.shareCode);
    const xml = xmlBytes.toString("utf8");
    if (xml.includes("\uFFFD"))
      throw new OfflineKycError("MALFORMED_OFFLINE_PACKAGE");
    const document = xmlDocument(xml);
    verifyXmlSignature(xml, document);
    const attributes = verifiedAttributes(document);
    const profile = await getDb().tenantProfile.findUniqueOrThrow({
      where: { id: auth.tenantId },
      select: {
        dateOfBirth: true,
        user: { select: { name: true } },
      },
    });
    const mismatch = identityMismatch({
      profileName: profile.user.name,
      profileDateOfBirth: profile.dateOfBirth,
      verifiedName: attributes.verifiedName,
      verifiedDateOfBirth: attributes.verifiedDateOfBirth,
    });
    await getDb().$transaction(async (tx) => {
      const stay = await requireCurrentTenantStay(tx, auth.tenantId);
      await tx.identityVerification.update({
        where: { id: verification.id },
        data: {
          ...attributes,
          status: mismatch ? "REQUIRES_REVIEW" : "VERIFIED",
          assurance: "GOVERNMENT_BACKED",
          verifiedAt: mismatch ? null : new Date(),
          failureCode: mismatch,
        },
      });
      await writeAudit(tx, {
        action: mismatch
          ? "IDENTITY_VERIFICATION_REVIEW_REQUIRED"
          : "IDENTITY_VERIFICATION_SUCCEEDED",
        subjectType: "IdentityVerification",
        subjectId: verification.id,
        actorId: auth.userId,
        propertyId: stay.propertyId,
      });
    });
    return {
      id: verification.id,
      status: mismatch ? ("REQUIRES_REVIEW" as const) : ("VERIFIED" as const),
    };
  } catch (error) {
    const code: FailureCode =
      error instanceof OfflineKycError
        ? error.code
        : "MALFORMED_OFFLINE_PACKAGE";
    await getDb().$transaction(async (tx) => {
      const stay = await requireCurrentTenantStay(tx, auth.tenantId);
      await tx.identityVerification.update({
        where: { id: verification.id },
        data: { status: "FAILED", assurance: "NONE", failureCode: code },
      });
      await writeAudit(tx, {
        action: "IDENTITY_VERIFICATION_FAILED",
        subjectType: "IdentityVerification",
        subjectId: verification.id,
        actorId: auth.userId,
        propertyId: stay.propertyId,
      });
    });
    const message: Record<FailureCode, string> = {
      MALFORMED_OFFLINE_PACKAGE:
        "The offline e-KYC package could not be validated.",
      SHARE_CODE_FAILED: "The share code could not open this e-KYC package.",
      SIGNATURE_VALIDATION_FAILED:
        "The UIDAI digital signature could not be validated.",
      CERTIFICATE_UNAVAILABLE:
        "UIDAI signature verification is temporarily unavailable.",
      NAME_MISMATCH: "The verified identity requires review.",
      DOB_MISMATCH: "The verified identity requires review.",
    };
    throw new OperationError(message[code]);
  } finally {
    xmlBytes?.fill(0);
    input.bytes.fill(0);
  }
}
