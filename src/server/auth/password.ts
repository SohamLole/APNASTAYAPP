import "server-only";
import { hash, verify } from "@node-rs/argon2";

export const passwordPolicy = { min: 15, max: 128 } as const;
export function hashPassword(password: string) {
  // The installed library defaults to Argon2id (asserted in security tests).
  return hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}
export function verifyPassword(input: { hash: string; password: string }) {
  return verify(input.hash, input.password);
}
