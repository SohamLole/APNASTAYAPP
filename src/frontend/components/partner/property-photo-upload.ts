"use client";

import { CLOUDINARY_COVER_PATTERN } from "@/domain/discovery/public-property";

export type PhotoDetails = {
  altText: string;
  category:
    | "EXTERIOR"
    | "ROOM"
    | "COMMON_AREA"
    | "KITCHEN"
    | "BATHROOM"
    | "AMENITY"
    | "OTHER";
  isCover: boolean;
};

type Signature = {
  storage: "cloudinary";
  cloudName: string;
  apiKey: string;
  allowed_formats: "jpg,png";
  overwrite: "false";
  public_id: string;
  timestamp: string;
  signature: string;
};

async function jsonOrNull(
  response: Response,
): Promise<Record<string, unknown> | null> {
  try {
    const value: unknown = await response.json();
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function requestError(
  response: Response,
  body: Record<string, unknown> | null,
) {
  if (response.status === 413)
    return new Error(
      "This photo is too large for the upload route. Choose a smaller file.",
    );
  if (response.status === 429)
    return new Error("Too many photo uploads. Please wait and try again.");
  return new Error(
    typeof body?.error === "string"
      ? body.error
      : "Photo upload could not be completed. Please try again.",
  );
}

function validSignature(
  value: Record<string, unknown> | null,
): value is Signature {
  return (
    !!value &&
    value.storage === "cloudinary" &&
    typeof value.cloudName === "string" &&
    /^[a-z0-9_-]{1,50}$/.test(value.cloudName) &&
    typeof value.apiKey === "string" &&
    /^\d+$/.test(value.apiKey) &&
    value.allowed_formats === "jpg,png" &&
    value.overwrite === "false" &&
    typeof value.public_id === "string" &&
    /^apnastay\/properties\/[0-9a-f-]{36}-[0-9a-f-]{36}$/.test(
      value.public_id,
    ) &&
    typeof value.timestamp === "string" &&
    /^\d+$/.test(value.timestamp) &&
    typeof value.signature === "string" &&
    /^[0-9a-f]{40}$/.test(value.signature)
  );
}

export async function uploadPropertyPhoto(
  endpoint: string,
  file: File,
  details: PhotoDetails,
) {
  if (
    !["image/jpeg", "image/png"].includes(file.type) ||
    !file.size ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("Choose a JPEG or PNG photo up to 10 MB.");
  if (details.altText.trim().length < 2)
    throw new Error("Describe the photo before uploading it.");

  const signatureResponse = await fetch(`${endpoint}/signature`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  const signature = await jsonOrNull(signatureResponse);
  if (!signatureResponse.ok) throw requestError(signatureResponse, signature);

  if (signature?.storage === "local") {
    const form = new FormData();
    form.set("image", file);
    form.set("altText", details.altText.trim());
    form.set("category", details.category);
    if (details.isCover) form.set("isCover", "on");
    const response = await fetch(endpoint, { method: "POST", body: form });
    if (!response.ok) throw requestError(response, await jsonOrNull(response));
    return;
  }
  if (!validSignature(signature))
    throw new Error("Photo upload could not be started. Please try again.");

  const form = new FormData();
  form.set("file", file);
  form.set("api_key", signature.apiKey);
  form.set("allowed_formats", signature.allowed_formats);
  form.set("overwrite", signature.overwrite);
  form.set("public_id", signature.public_id);
  form.set("timestamp", signature.timestamp);
  form.set("signature", signature.signature);
  const uploadResponse = await fetch(
    `https://api.cloudinary.com/v1_1/${signature.cloudName}/image/upload`,
    { method: "POST", body: form },
  );
  const uploaded = await jsonOrNull(uploadResponse);
  if (!uploadResponse.ok)
    throw new Error(
      "Cloudinary could not upload this photo. Choose a JPEG or PNG up to 10 MB and try again.",
    );
  const url = uploaded?.secure_url;
  const match =
    typeof url === "string" ? CLOUDINARY_COVER_PATTERN.exec(url) : null;
  if (
    uploaded?.public_id !== signature.public_id ||
    !match ||
    match[1] !== signature.cloudName ||
    `apnastay/properties/${match[2]}-${match[3]}` !== signature.public_id
  )
    throw new Error("Cloudinary returned an unexpected photo URL.");

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      storageKey: url,
      ...details,
      altText: details.altText.trim(),
    }),
  });
  if (!response.ok) throw requestError(response, await jsonOrNull(response));
}
