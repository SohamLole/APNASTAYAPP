import type { Instrumentation } from "next";

export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    const { getEnv } = await import("@/server/config/env");
    getEnv();
  }
}

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  _request,
  context,
) => {
  if (context.routeType === "render") {
    const { logServerError } = await import("@/server/security/diagnostics");
    logServerError("server_render_failed", error);
  }
};
