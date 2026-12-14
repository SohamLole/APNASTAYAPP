import "server-only";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { OperationError } from "@/server/security/errors";
import { getEnv } from "@/server/config/env";
import {
  CLOUDINARY_DOCUMENT_PROVIDER,
  cloudinaryDocumentStorage,
} from "./cloudinary-storage";

const LOCAL_PROVIDER = "LOCAL_DEVELOPMENT";
export interface PrivateStorage {
  provider: string;
  put(key: string, bytes: Uint8Array): Promise<string>;
  get(key: string): Promise<Uint8Array>;
  remove(key: string): Promise<void>;
}
export function storageAvailable() {
  return process.env.NODE_ENV !== "production" || !!cloudinaryConfig();
}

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
    encryptionSecret: env.AUTH_SECRET,
  };
}

export function privateStorage(provider?: string): PrivateStorage {
  if (!provider || provider === CLOUDINARY_DOCUMENT_PROVIDER) {
    const config = cloudinaryConfig();
    if (config) return cloudinaryDocumentStorage(config);
  }
  if (
    process.env.NODE_ENV !== "production" &&
    (!provider || provider === LOCAL_PROVIDER)
  )
    return localDocumentStorage();
  throw new OperationError(
    "This document's private storage provider is unavailable.",
  );
}

export function localDocumentStorage(): PrivateStorage {
  if (process.env.NODE_ENV === "production")
    throw new OperationError(
      "Local document storage is unavailable in production.",
    );
  const directory = path.resolve(process.cwd(), ".local", "private-documents");
  const file = (key: string) => path.join(directory, z.uuid().parse(key));
  return {
    provider: LOCAL_PROVIDER,
    async put(key, bytes) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(file(key), bytes, { flag: "wx", mode: 0o600 });
      return key;
    },
    async get(key) {
      return readFile(file(key));
    },
    async remove(key) {
      await unlink(file(key)).catch(() => {});
    },
  };
}
