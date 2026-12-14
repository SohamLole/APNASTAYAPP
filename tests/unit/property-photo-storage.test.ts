import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const cloudName = "apnastaytest";
const propertyId = "91000000-0000-4000-8000-000000000001";
const anotherPropertyId = "92000000-0000-4000-8000-000000000002";
vi.mock("@/server/config/env", () => ({
  getEnv: () => ({
    CLOUDINARY_CLOUD_NAME: "apnastaytest",
    CLOUDINARY_API_KEY: "123456",
    CLOUDINARY_API_SECRET: "test-secret",
  }),
}));

import {
  createPropertyPhotoUploadSignature,
  propertyPhotoStored,
  removePropertyPhoto,
  savePropertyPhoto,
} from "@/server/services/properties/photo-storage";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  process.env.CLOUDINARY_CLOUD_NAME = cloudName;
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.CLOUDINARY_CLOUD_NAME;
});

it("signs only fixed Cloudinary upload fields for one property", () => {
  const signed = createPropertyPhotoUploadSignature(propertyId);
  expect(signed.storage).toBe("cloudinary");
  if (signed.storage !== "cloudinary") throw new Error("Cloudinary missing");
  expect(signed.public_id).toMatch(
    new RegExp(`^apnastay/properties/${propertyId}-`),
  );
  const payload = `allowed_formats=jpg,png&overwrite=false&public_id=${signed.public_id}&timestamp=${signed.timestamp}`;
  expect(signed.signature).toBe(
    createHash("sha1")
      .update(payload + "test-secret")
      .digest("hex"),
  );
  expect(JSON.stringify(signed)).not.toContain("test-secret");
});

it("uploads to the configured Cloudinary account and removes only that property photo", async () => {
  fetchMock.mockImplementationOnce(async (_url, request) => {
    expect(_url).toBe(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    );
    expect(request.headers.Authorization).toBe(
      `Basic ${Buffer.from("123456:test-secret").toString("base64")}`,
    );
    const publicId = request.body.get("public_id");
    expect(publicId).toMatch(
      new RegExp(`^apnastay/properties/${propertyId}-[0-9a-f-]{36}$`),
    );
    return {
      ok: true,
      json: async () => ({
        public_id: publicId,
        secure_url: `https://res.cloudinary.com/${cloudName}/image/upload/v123/${publicId}.png`,
      }),
    };
  });
  const url = await savePropertyPhoto(
    propertyId,
    Buffer.from([1, 2, 3]),
    "image/png",
  );
  fetchMock.mockResolvedValueOnce({ ok: true });
  expect(await propertyPhotoStored(url, propertyId)).toBe(true);
  expect(fetchMock.mock.calls[1][0]).toBe(url);
  expect(fetchMock.mock.calls[1][1].method).toBe("HEAD");
  expect(await propertyPhotoStored(url, anotherPropertyId)).toBe(false);
  await removePropertyPhoto(url, anotherPropertyId);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockResolvedValueOnce({ ok: true });
  await removePropertyPhoto(url, propertyId);
  expect(fetchMock.mock.calls[2][0]).toBe(
    `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`,
  );
  expect(fetchMock.mock.calls[2][1].body.get("public_id")).toBe(
    url.split("/image/upload/v123/")[1].replace(/\.png$/, ""),
  );
});

it("rejects a Cloudinary upload response from another account", async () => {
  fetchMock.mockImplementationOnce(async (_url, request) => ({
    ok: true,
    json: async () => ({
      public_id: request.body.get("public_id"),
      secure_url: `https://res.cloudinary.com/anotheraccount/image/upload/v123/${request.body.get("public_id")}.jpg`,
    }),
  }));
  await expect(
    savePropertyPhoto(propertyId, Buffer.from([1, 2, 3]), "image/jpeg"),
  ).rejects.toThrow("invalid image URL");
});
