import { afterEach, expect, it, vi } from "vitest";
import { uploadPropertyPhoto } from "@/frontend/components/partner/property-photo-upload";

const propertyId = "91000000-0000-4000-8000-000000000001";
const assetId = "92000000-0000-4000-8000-000000000002";
const publicId = `apnastay/properties/${propertyId}-${assetId}`;
const url = `https://res.cloudinary.com/apnastaytest/image/upload/v123/${publicId}.png`;
const endpoint = `/api/super-admin/properties/${propertyId}/media`;
const details = {
  altText: "Shared room",
  category: "ROOM" as const,
  isCover: true,
};
const file = () =>
  new File([new Uint8Array(7 * 1024 * 1024)], "room.png", {
    type: "image/png",
  });

afterEach(() => vi.unstubAllGlobals());

it("sends a large photo directly to Cloudinary and only metadata to APNASTAY", async () => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    requests.push({ url: input, init });
    if (requests.length === 1)
      return Response.json({
        storage: "cloudinary",
        cloudName: "apnastaytest",
        apiKey: "123456",
        allowed_formats: "jpg,png",
        overwrite: "false",
        public_id: publicId,
        timestamp: "1234567890",
        signature: "a".repeat(40),
      });
    if (requests.length === 2)
      return Response.json({ public_id: publicId, secure_url: url });
    return Response.json({ id: "saved" }, { status: 201 });
  });

  await uploadPropertyPhoto(endpoint, file(), details);
  expect(requests.map((request) => request.url)).toEqual([
    `${endpoint}/signature`,
    "https://api.cloudinary.com/v1_1/apnastaytest/image/upload",
    endpoint,
  ]);
  expect((requests[1].init.body as FormData).get("file")).toBeInstanceOf(File);
  expect(JSON.parse(requests[2].init.body as string)).toEqual({
    storageKey: url,
    ...details,
  });
  expect((requests[2].init.body as string).length).toBeLessThan(1024);
});

it("shows a useful message when the server returns an HTML 413 response", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response("<html>Content Too Large</html>", { status: 413 }),
      ),
  );
  await expect(uploadPropertyPhoto(endpoint, file(), details)).rejects.toThrow(
    "too large for the upload route",
  );
});
