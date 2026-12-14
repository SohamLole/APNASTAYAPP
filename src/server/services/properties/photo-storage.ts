import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getEnv } from "@/server/config/env";
import { OperationError } from "@/server/security/errors";
import { CLOUDINARY_COVER_PATTERN } from "@/domain/discovery/public-property";

function cloudinaryConfig() {
  const env = getEnv();
  if (
    !env.CLOUDINARY_CLOUD_NAME ||
    !env.CLOUDINARY_API_KEY ||
    !env.CLOUDINARY_API_SECRET
  )
    return null;
  return {
    name: env.CLOUDINARY_CLOUD_NAME,
    key: env.CLOUDINARY_API_KEY,
    secret: env.CLOUDINARY_API_SECRET,
  };
}

export function createPropertyPhotoUploadSignature(propertyId: string) {
  const config = cloudinaryConfig();
  if (!config) {
    if (process.env.NODE_ENV !== "production")
      return { storage: "local" as const };
    throw new OperationError("Cloudinary photo storage is not configured.");
  }
  const params = {
    allowed_formats: "jpg,png",
    overwrite: "false",
    public_id: `apnastay/properties/${propertyId}-${randomUUID()}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  const serialized = Object.entries(params)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return {
    storage: "cloudinary" as const,
    cloudName: config.name,
    apiKey: config.key,
    ...params,
    signature: createHash("sha1")
      .update(serialized + config.secret)
      .digest("hex"),
  };
}

function remotePhoto(key: string, propertyId: string) {
  const match = CLOUDINARY_COVER_PATTERN.exec(key);
  if (!match || match[2] !== propertyId) return null;
  const config = cloudinaryConfig();
  if (!config || config.name !== match[1]) return null;
  return {
    config,
    publicId: `apnastay/properties/${match[2]}-${match[3]}`,
  };
}

function localPhoto(key: string, propertyId: string) {
  if (
    !new RegExp(
      `^/properties/${propertyId}-[0-9a-f-]{36}\\.(jpg|jpeg|png|webp|avif)$`,
    ).test(key)
  )
    return null;
  return path.join(process.cwd(), "public", key.slice(1));
}

export async function savePropertyPhoto(
  propertyId: string,
  bytes: Buffer,
  mime: "image/jpeg" | "image/png",
) {
  const extension = mime === "image/png" ? "png" : "jpg";
  const id = randomUUID();
  const config = cloudinaryConfig();
  if (config) {
    const publicId = `apnastay/properties/${propertyId}-${id}`;
    const body = new FormData();
    body.set(
      "file",
      new Blob([new Uint8Array(bytes)], { type: mime }),
      `${id}.${extension}`,
    );
    body.set("public_id", publicId);
    body.set("overwrite", "false");
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${config.name}/image/upload`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${config.key}:${config.secret}`).toString("base64")}`,
        },
        body,
        cache: "no-store",
      },
    );
    if (!response.ok)
      throw new OperationError("Photo upload failed. Please try again.");
    const result = (await response.json()) as {
      public_id?: unknown;
      secure_url?: unknown;
    };
    if (
      result.public_id !== publicId ||
      typeof result.secure_url !== "string" ||
      !remotePhoto(result.secure_url, propertyId) ||
      result.secure_url.length > 200
    )
      throw new OperationError("Photo storage returned an invalid image URL.");
    return result.secure_url;
  }
  if (process.env.NODE_ENV === "production")
    throw new OperationError("Cloudinary photo storage is not configured.");
  const key = `/properties/${propertyId}-${id}.${extension}`;
  const file = localPhoto(key, propertyId)!;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes, { flag: "wx" });
  return key;
}

export async function propertyPhotoStored(key: string, propertyId: string) {
  const local = localPhoto(key, propertyId);
  if (local) return existsSync(local);
  if (!remotePhoto(key, propertyId)) return false;
  try {
    const response = await fetch(key, { method: "HEAD", cache: "no-store" });
    return response.ok;
  } catch {
    return false;
  }
}

export async function removePropertyPhoto(key: string, propertyId: string) {
  const local = localPhoto(key, propertyId);
  if (local) {
    await unlink(local).catch(() => {});
    return;
  }
  const remote = remotePhoto(key, propertyId);
  if (!remote) return;
  const body = new URLSearchParams({
    public_id: remote.publicId,
    invalidate: "true",
  });
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${remote.config.name}/image/destroy`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${remote.config.key}:${remote.config.secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
      cache: "no-store",
    },
  );
  if (!response.ok)
    throw new OperationError("Cloudinary could not remove this photo.");
}
