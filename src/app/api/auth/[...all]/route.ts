import { getAuth } from "@/server/auth/auth";
import { loginSchema } from "@/domain/auth/schemas";
import { z } from "zod";
import { resolveDevelopmentLogin } from "@/server/auth/development";
import { limitRequest, consumeLimit } from "@/server/security/rate-limit";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";

export const runtime = "nodejs";
export async function POST(
  request: Request,
  context: { params: Promise<{ all: string[] }> },
) {
  const endpoint = (await context.params).all.join("/");
  if (endpoint !== "sign-in/email" && endpoint !== "sign-out")
    return privateJson({ error: "Not found." }, 404);
  try {
    requireSameOrigin(request);
    await limitRequest(request, `auth:${endpoint}`);
    let body: object = {};
    if (endpoint === "sign-in/email") {
      const input = await readJson(
        request,
        z
          .object({
            email: z.string().max(254),
            password: z.string().min(1).max(128),
          })
          .strict(),
      );
      const alias = !input.email.includes("@");
      const resolved = alias
        ? await resolveDevelopmentLogin(input.email, input.password)
        : null;
      if (alias && !resolved)
        return privateJson(
          { error: "Unable to sign in with these details." },
          401,
        );
      const data = loginSchema.parse(resolved ?? input);
      await consumeLimit("login-email", data.email, 10, 900);
      body = { email: data.email, password: data.password, rememberMe: false };
    }
    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.delete("content-length");
    forwardedHeaders.set("content-type", "application/json");
    const response = await getAuth().handler(
      new Request(request.url, {
        method: "POST",
        headers: forwardedHeaders,
        body: JSON.stringify(body),
      }),
    );
    if (!response.ok)
      return privateJson(
        {
          error:
            "Unable to sign in with these details. Check your invitation and try again.",
        },
        response.status === 429 ? 429 : 401,
      );
    const headers = new Headers({
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    });
    for (const cookie of response.headers.getSetCookie())
      headers.append("Set-Cookie", cookie);
    // Better Auth can return a session token in JSON; only its HttpOnly cookie is exposed here.
    return new Response(JSON.stringify({ ok: true }), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export function GET() {
  return privateJson({ error: "Not found." }, 404);
}
