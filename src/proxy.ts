import type { NextRequest } from "next/server";
import { applySecurityHeaders } from "@/middleware/security-headers";

export function proxy(request: NextRequest) {
  return applySecurityHeaders(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/).*)"],
};
