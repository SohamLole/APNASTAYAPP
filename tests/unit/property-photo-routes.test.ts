import { beforeEach, expect, it, vi } from "vitest";

const {
  propertyLookup,
  upload,
  partnerMedia,
  ownedMedia,
  remove,
  sign,
  limit,
} = vi.hoisted(() => ({
  propertyLookup: vi.fn(),
  upload: vi.fn(),
  partnerMedia: vi.fn(),
  ownedMedia: vi.fn(),
  remove: vi.fn(),
  sign: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("@/database/client", () => ({
  getDb: () => ({ property: { findFirst: propertyLookup } }),
}));
vi.mock("@/server/config/env", () => ({
  getEnv: () => ({ APP_URL: "https://example.invalid" }),
}));
vi.mock("@/server/authorization/guards", () => ({
  requireSuperAdmin: async () => ({ id: "admin" }),
}));
vi.mock("@/server/services/partners/scope", () => ({
  partnerActor: async () => ({
    id: "partner-owner",
    organizationId: "partner-org",
  }),
}));
vi.mock("@/server/security/rate-limit", () => ({ consumeLimit: limit }));
vi.mock("@/domain/documents/validation", () => ({ validateFile: vi.fn() }));
vi.mock("@/server/services/properties/photo-storage", () => ({
  savePropertyPhoto: upload,
  removePropertyPhoto: remove,
  createPropertyPhotoUploadSignature: sign,
}));
vi.mock("@/server/services/partners/partner-operations", () => ({
  addPartnerMedia: partnerMedia,
}));
vi.mock("@/server/services/administration/super-admin", () => ({
  addOwnedPropertyMedia: ownedMedia,
}));

import { POST as partnerUpload } from "@/app/api/partner/properties/[id]/media/route";
import { POST as ownedUpload } from "@/app/api/super-admin/properties/[id]/media/route";
import { POST as partnerSign } from "@/app/api/partner/properties/[id]/media/signature/route";
import { POST as ownedSign } from "@/app/api/super-admin/properties/[id]/media/signature/route";

const propertyId = "91000000-0000-4000-8000-000000000001";
const storageKey = `https://res.cloudinary.com/apnastaytest/image/upload/v123/apnastay/properties/${propertyId}-92000000-0000-4000-8000-000000000002.png`;

function photoRequest() {
  const body = new FormData();
  body.set(
    "image",
    new File([new Uint8Array([137, 80, 78, 71])], "room.png", {
      type: "image/png",
    }),
  );
  body.set("altText", "Shared room");
  body.set("category", "ROOM");
  return new Request("https://example.invalid/media", {
    method: "POST",
    headers: { Origin: "https://example.invalid" },
    body,
  });
}

beforeEach(() => {
  propertyLookup.mockReset().mockResolvedValue({ id: propertyId });
  upload.mockReset().mockResolvedValue(storageKey);
  partnerMedia.mockReset().mockResolvedValue({ id: "partner-photo" });
  ownedMedia.mockReset().mockResolvedValue({ id: "owned-photo" });
  remove.mockReset().mockResolvedValue(undefined);
  sign
    .mockReset()
    .mockReturnValue({ storage: "cloudinary", public_id: "test" });
  limit.mockReset().mockResolvedValue(undefined);
});

it("issues property-scoped signatures for authorized uploaders", async () => {
  const request = new Request("https://example.invalid/media/signature", {
    method: "POST",
    headers: { Origin: "https://example.invalid" },
  });
  const context = { params: Promise.resolve({ id: propertyId }) };
  expect((await partnerSign(request, context)).status).toBe(200);
  expect((await ownedSign(request, context)).status).toBe(200);
  expect(sign).toHaveBeenCalledTimes(2);
  expect(limit).toHaveBeenCalledWith(
    "partner-photo-signature",
    "partner-owner",
    30,
    3600,
  );
  expect(limit).toHaveBeenCalledWith(
    "owned-photo-signature",
    "admin",
    30,
    3600,
  );
  propertyLookup.mockResolvedValueOnce(null);
  expect((await ownedSign(request, context)).status).toBe(404);
  expect(sign).toHaveBeenCalledTimes(2);
});

it("links a direct Cloudinary upload without forwarding its binary file", async () => {
  const request = new Request("https://example.invalid/media", {
    method: "POST",
    headers: {
      Origin: "https://example.invalid",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      storageKey,
      altText: "Shared room",
      category: "ROOM",
      isCover: true,
    }),
  });
  const response = await ownedUpload(request, {
    params: Promise.resolve({ id: propertyId }),
  });
  expect(response.status).toBe(201);
  expect(upload).not.toHaveBeenCalled();
  expect(ownedMedia).toHaveBeenCalledWith(propertyId, {
    storageKey,
    altText: "Shared room",
    category: "ROOM",
    isCover: true,
  });
});

it("stores partner and Super Admin uploads and links the verified photo", async () => {
  const context = { params: Promise.resolve({ id: propertyId }) };
  expect((await partnerUpload(photoRequest(), context)).status).toBe(201);
  expect((await ownedUpload(photoRequest(), context)).status).toBe(201);
  expect(upload).toHaveBeenCalledTimes(2);
  expect(partnerMedia).toHaveBeenCalledWith(
    propertyId,
    { storageKey, altText: "Shared room", category: "ROOM", isCover: false },
    true,
  );
  expect(ownedMedia).toHaveBeenCalledWith(
    propertyId,
    { storageKey, altText: "Shared room", category: "ROOM", isCover: false },
    true,
  );
});

it("removes an uploaded asset if database linking fails", async () => {
  partnerMedia.mockRejectedValueOnce(new Error("Database unavailable"));
  const response = await partnerUpload(photoRequest(), {
    params: Promise.resolve({ id: propertyId }),
  });
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(remove).toHaveBeenCalledWith(storageKey, propertyId);
});
