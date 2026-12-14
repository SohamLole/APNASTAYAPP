import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { z } from "zod";
import { OperationError } from "@/server/security/errors";
import type { PrivateStorage } from "./storage";

export const CLOUDINARY_DOCUMENT_PROVIDER = "CLOUDINARY_AUTHENTICATED";
const folder = "apnastay/private-documents/";
const fallback = "Private document storage is temporarily unavailable.";

export function cloudinaryDocumentStorage(config: {
  name: string;
  key: string;
  secret: string;
  encryptionSecret: string;
}): PrivateStorage {
  const api = `https://api.cloudinary.com/v1_1/${config.name}/raw`;
  const delivery = `https://res.cloudinary.com/${config.name}/raw/authenticated/`;
  const key = Buffer.from(
    hkdfSync("sha256", config.encryptionSecret, "", "apnastay/document/v1", 32),
  );
  const storageId = (reference: string) => {
    if (!reference.startsWith(delivery)) throw new OperationError(fallback);
    const match =
      /^v\d+\/apnastay\/private-documents\/([0-9a-f-]{36})\.txt$/.exec(
        reference.slice(delivery.length),
      );
    if (!match || !z.uuid().safeParse(match[1]).success)
      throw new OperationError(fallback);
    return `${folder}${match[1]}.txt`;
  };
  async function request(
    operation: "upload" | "download" | "destroy",
    params: Record<string, string>,
    file?: Blob,
  ) {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signed = { ...params, timestamp, type: "authenticated" };
    const signature = createHash("sha256")
      .update(
        Object.entries(signed)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, value]) => `${name}=${value}`)
          .join("&") + config.secret,
      )
      .digest("hex");
    const fields = { ...signed, signature, api_key: config.key };
    const body = new FormData();
    if (file) body.set("file", file, "document.txt");
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    const url =
      operation === "download"
        ? `${api}/download?${new URLSearchParams(fields)}`
        : `${api}/${operation}`;
    const response = await fetch(url, {
      ...(operation === "download" ? {} : { method: "POST", body }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    }).catch(() => {
      throw new OperationError(fallback);
    });
    if (!response.ok) throw new OperationError(fallback);
    return response;
  }

  return {
    provider: CLOUDINARY_DOCUMENT_PROVIDER,
    async put(id, bytes) {
      const publicId = `${folder}${z.uuid().parse(id)}.txt`;
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(publicId));
      const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
      const payload = Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
      const response = await request(
        "upload",
        { public_id: publicId, overwrite: "false", backup: "false" },
        new Blob([payload.toString("base64")], { type: "text/plain" }),
      );
      const uploaded = await response.json().catch(() => null);
      try {
        const returnedUrl = uploaded?.secure_url;
        if (
          uploaded?.public_id !== publicId ||
          uploaded.type !== "authenticated" ||
          uploaded.resource_type !== "raw" ||
          typeof returnedUrl !== "string" ||
          !returnedUrl.startsWith(delivery)
        )
          throw new OperationError(fallback);
        // Cloudinary can return a signed URL. Keep only the unsigned reference.
        const reference =
          delivery +
          returnedUrl.slice(delivery.length).replace(/^s--[\w-]+--\//, "");
        if (storageId(reference) !== publicId)
          throw new OperationError(fallback);
        return reference;
      } catch (error) {
        await request("destroy", { public_id: publicId }).catch(() => {});
        throw error;
      }
    },
    async get(reference) {
      const publicId = storageId(reference);
      const response = await request("download", {
        public_id: publicId,
        expires_at: String(Math.floor(Date.now() / 1000) + 60),
      });
      const payload = Buffer.from(await response.text(), "base64");
      if (payload.length <= 28) throw new OperationError(fallback);
      try {
        const decipher = createDecipheriv(
          "aes-256-gcm",
          key,
          payload.subarray(0, 12),
        );
        decipher.setAAD(Buffer.from(publicId));
        decipher.setAuthTag(payload.subarray(12, 28));
        return Buffer.concat([
          decipher.update(payload.subarray(28)),
          decipher.final(),
        ]);
      } catch {
        throw new OperationError("Stored file integrity check failed.");
      }
    },
    async remove(reference) {
      await request("destroy", { public_id: storageId(reference) });
    },
  };
}
