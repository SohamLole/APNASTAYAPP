import { beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";

const mocks = vi.hoisted(() => ({
  stay: vi.fn(),
  document: vi.fn(),
  authorize: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/database/client", () => ({
  getDb: () => ({
    tenancy: { findUnique: mocks.stay },
    $transaction: async (work: (tx: object) => Promise<unknown>) => work({}),
  }),
}));
vi.mock("@/server/services/admissions/tenant-admission", () => ({
  authorizeAdmissionProperty: mocks.authorize,
  readAdmissionDocument: mocks.document,
  decryptAadhaar: () => "234567890123",
}));
vi.mock("@/server/audit/service", () => ({ writeAudit: mocks.audit }));
import { generatePoliceRecord } from "@/server/documents/police-record";

const id = "a96bfa0a-68c0-4936-8590-41cdfeb80d70";
function record(ownershipType = "APNASTAY") {
  return {
    id,
    propertyId: id,
    actualCheckInDate: new Date("2026-11-01"),
    bedAssignments: [{ bed: { bedCode: "B-01", room: { name: "101" } } }],
    registration: {
      details: {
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
      },
      photoId: id,
      signatureId: id,
      aadhaarPhotoId: id,
      employmentPhotoId: id,
      aadhaarEncrypted: "encrypted",
      acceptedRevision: 1,
      acceptedAt: new Date("2026-11-01"),
    },
    property: {
      ownershipType,
      name: "Fictional PG",
      addressLine1: "Fictional PG address",
      partnerOrganization: { brandName: "Fictional Business" },
      admissionSettings: {
        ownerName: "Fictional Owner",
        phone: "+919876543210",
        email: "pg@example.invalid",
        ownerPhotoId: id,
        ownerSignatureId: id,
      },
    },
  };
}
beforeEach(async () => {
  vi.clearAllMocks();
  mocks.stay.mockResolvedValue(record());
  mocks.authorize.mockResolvedValue({ actor: { id } });
  const bytes = await sharp({
    create: { width: 400, height: 240, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  mocks.document.mockResolvedValue({ bytes, row: { mediaType: "image/png" } });
});
describe("police record PDF", () => {
  it.each(["APNASTAY", "PARTNER"])(
    "generates exactly three A4 pages for %s with five scans and access audits",
    async (ownership) => {
      mocks.stay.mockResolvedValue(record(ownership));
      const bytes = await generatePoliceRecord(id);
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBe(3);
      for (const page of pdf.getPages()) {
        expect(page.getWidth()).toBeCloseTo(595.28, 2);
        expect(page.getHeight()).toBeCloseTo(841.89, 2);
      }
      expect(pdf.getCreator()).toBe("ApnaStay");
      expect(pdf.getCreationDate()).toBeInstanceOf(Date);
      expect(mocks.document).toHaveBeenCalledTimes(5);
      expect(mocks.audit).toHaveBeenCalledTimes(5);
    },
    15000,
  );
  it("fails before exporting an incomplete owner's record", async () => {
    const value = record();
    value.property.admissionSettings.ownerSignatureId = "";
    mocks.stay.mockResolvedValue(value);
    await expect(generatePoliceRecord(id)).rejects.toThrow(
      "signatory's signature",
    );
  });
  it("does not require or load an owner's photograph", async () => {
    const value = record();
    value.property.admissionSettings.ownerPhotoId = "removed-owner-photo";
    mocks.stay.mockResolvedValue(value);
    await generatePoliceRecord(id);
    expect(mocks.document).not.toHaveBeenCalledWith(
      "removed-owner-photo",
      expect.anything(),
    );
    expect(mocks.document).toHaveBeenCalledTimes(5);
  }, 15000);
  it("embeds Devanagari text alongside English registration labels", async () => {
    const value = record();
    value.registration.details.fullName = "रवि कुमार";
    value.registration.details.permanentAddress = "पुणे, महाराष्ट्र";
    value.property.name = "अपना निवास";
    mocks.stay.mockResolvedValue(value);
    const pdf = await PDFDocument.load(await generatePoliceRecord(id));
    expect(pdf.getPageCount()).toBe(3);
  }, 15000);
  it("rejects unauthorized access before reading scans", async () => {
    mocks.authorize.mockRejectedValue(new Error("Forbidden"));
    await expect(generatePoliceRecord(id)).rejects.toThrow("Forbidden");
    expect(mocks.document).not.toHaveBeenCalled();
  });
});
