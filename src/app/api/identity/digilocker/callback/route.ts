import { completeDigiLockerCallback } from "@/server/identity/digilocker";
import { getEnv } from "@/server/config/env";

export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    await completeDigiLockerCallback({
      state: url.searchParams.get("state") ?? undefined,
      code: url.searchParams.get("code") ?? undefined,
      error: url.searchParams.get("error") ?? undefined,
    });
  } catch {
    // Provider values and errors are intentionally neither logged nor reflected.
  }
  return Response.redirect(new URL("/tenant/profile", getEnv().APP_URL), 303);
}
