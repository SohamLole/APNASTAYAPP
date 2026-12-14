import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { admissionInput } from "@/domain/admission/schema";

const mocks = vi.hoisted(() => ({
  actor: vi.fn(),
  propertyAdmin: vi.fn(),
  db: {
    $queryRaw: vi.fn(),
    property: { findUnique: vi.fn() },
    user: { findFirst: vi.fn(), update: vi.fn() },
    propertyAdminAssignment: { findFirst: vi.fn() },
    partnerMembership: { findFirst: vi.fn() },
    propertyAdmissionSettings: { findUnique: vi.fn() },
    tenancy: { findFirst: vi.fn() },
    document: { findFirst: vi.fn() },
    tenantRegistration: { create: vi.fn() },
    tenantProfile: { update: vi.fn() },
    identityVerification: { create: vi.fn() },
  },
}));
vi.mock("@/database/client", () => ({ getDb: () => mocks.db }));
vi.mock("@/server/config/env", () => ({
  getEnv: () => ({ AUTH_SECRET: "fictional-admission-test-secret-only" }),
}));
vi.mock("@/server/authorization/guards", () => ({
  requireAuthenticatedUser: mocks.actor,
  requirePropertyAdmin: mocks.propertyAdmin,
}));
import {
  authorizeAdmissionProperty,
  completeTenantAdmission,
  decryptAadhaar,
  encryptAadhaar,
} from "@/server/services/admissions/tenant-admission";

const id = "a96bfa0a-68c0-4936-8590-41cdfeb80d70";
const input = {
  fullName: "Fictional Tenant",
  phone: "+919876543210",
  dateOfBirth: "2000-01-01",
  permanentAddress: "Fictional permanent address",
  previousAddress: "Fictional previous address",
  companyName: "Fictional Company",
  companyAddress: "Fictional office address",
  companyPhone: "+911234567890",
  companyEmail: "office@example.invalid",
  designation: "Engineer",
  aadhaarNumber: "234567890123",
  photoId: id,
  signatureId: id,
  aadhaarPhotoId: id,
  employmentPhotoId: id,
  agreed: true as const,
  termsRevision: 2,
};
const tx = mocks.db as unknown as Prisma.TransactionClient;
beforeEach(() => {
  vi.resetAllMocks();
  mocks.db.propertyAdmissionSettings.findUnique.mockResolvedValue({
    revision: 2,
    terms: "Complete fictional PG terms.",
  });
  mocks.db.tenancy.findFirst.mockResolvedValue({ id, tenantId: id });
  mocks.db.document.findFirst.mockResolvedValue({ id });
});
describe("mandatory tenant admission", () => {
  it("rejects missing registration and unchecked agreement", async () => {
    await expect(
      completeTenantAdmission(tx, { userId: id, propertyId: id }, undefined),
    ).rejects.toThrow();
    expect(admissionInput.safeParse({ ...input, agreed: false }).success).toBe(
      false,
    );
    expect(mocks.db.tenantRegistration.create).not.toHaveBeenCalled();
  });
  it("rejects future birth dates and malformed Aadhaar numbers", () => {
    expect(
      admissionInput.safeParse({ ...input, dateOfBirth: "2999-01-01" }).success,
    ).toBe(false);
    expect(
      admissionInput.safeParse({ ...input, aadhaarNumber: "012345678901" })
        .success,
    ).toBe(false);
  });
  it("rejects a stale terms agreement before recording any admission", async () => {
    await expect(
      completeTenantAdmission(
        tx,
        { userId: id, propertyId: id },
        { ...input, termsRevision: 1 },
      ),
    ).rejects.toThrow("terms have changed");
    expect(mocks.db.tenantRegistration.create).not.toHaveBeenCalled();
  });
  it("rejects document IDs belonging to another tenant or upload slot", async () => {
    mocks.db.document.findFirst.mockResolvedValue(null);
    await expect(
      completeTenantAdmission(tx, { userId: id, propertyId: id }, input),
    ).rejects.toThrow("four required scans");
    expect(mocks.db.document.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        propertyId: id,
        uploadedBy: id,
        tenancyId: id,
        filename: "photo.png",
        status: "AVAILABLE",
      }),
    });
  });
  it("persists exact accepted terms and encrypts Aadhaar without claiming verification", async () => {
    await completeTenantAdmission(tx, { userId: id, propertyId: id }, input);
    const saved = mocks.db.tenantRegistration.create.mock.calls[0][0].data;
    expect(saved.acceptedTerms).toBe("Complete fictional PG terms.");
    expect(saved.acceptedRevision).toBe(2);
    expect(JSON.stringify(saved.details)).not.toContain(input.aadhaarNumber);
    expect(saved.aadhaarEncrypted).not.toContain(input.aadhaarNumber);
    expect(decryptAadhaar(saved.aadhaarEncrypted)).toBe(input.aadhaarNumber);
    expect(mocks.db.identityVerification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        status: "PENDING",
        assurance: "NONE",
        method: "MANUAL_DOCUMENT",
      }),
    });
  });
  it("uses random authenticated encryption and detects tampering", () => {
    const first = encryptAadhaar(input.aadhaarNumber);
    expect(first).not.toBe(encryptAadhaar(input.aadhaarNumber));
    const parts = first.split(".");
    parts[2] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptAadhaar(parts.join("."))).toThrow();
  });
});
describe("admission access", () => {
  beforeEach(() => {
    mocks.actor.mockResolvedValue({ id });
    mocks.db.property.findUnique.mockResolvedValue({
      id,
      partnerOrganizationId: id,
    });
    mocks.db.user.findFirst.mockResolvedValue({
      internalRole: "PROPERTY_ADMIN",
    });
    mocks.propertyAdmin.mockResolvedValue({ assignedPropertyId: id });
    mocks.db.propertyAdminAssignment.findFirst.mockResolvedValue({ id });
    mocks.db.partnerMembership.findFirst.mockResolvedValue(null);
  });
  it("lets assigned admins read records but denies editing terms", async () => {
    await expect(authorizeAdmissionProperty(id)).resolves.toBeDefined();
    await expect(authorizeAdmissionProperty(id, true)).rejects.toMatchObject({
      status: 403,
    });
  });
  it("rejects another property's admin", async () => {
    mocks.db.propertyAdminAssignment.findFirst.mockResolvedValue(null);
    await expect(authorizeAdmissionProperty(id)).rejects.toMatchObject({
      status: 403,
    });
  });
  it("allows business owners and checks the OWNER role in the database", async () => {
    mocks.db.user.findFirst.mockResolvedValue({ internalRole: "NONE" });
    mocks.db.partnerMembership.findFirst.mockResolvedValue({ role: "OWNER" });
    await expect(authorizeAdmissionProperty(id, true)).resolves.toBeDefined();
    expect(mocks.db.partnerMembership.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        role: "OWNER",
        organizationId: id,
        userId: id,
      }),
    });
  });
});
