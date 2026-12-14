import {
  getMyOperations,
  getMyNotices,
  getMyNoticeUnreadCount,
} from "@/server/repositories/workflows";
import { markMyNotice } from "@/server/services/notifications/tenant-notices";
import {
  errorResponse,
  privateJson,
  requireSameOrigin,
  readJson,
} from "@/server/security/http";
import { z } from "zod";
export async function GET(request: Request) {
  try {
    const p = new URL(request.url).searchParams;
    const kind = z
      .enum(["MAINTENANCE", "COMPLAINT", "REQUEST", "NOTICES"])
      .parse(p.get("kind"));
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .parse(p.get("page") ?? 1);
    return privateJson(
      kind === "NOTICES"
        ? {
            rows: await getMyNotices(page),
            unread: await getMyNoticeUnreadCount(),
          }
        : await getMyOperations(kind, page, p.get("id") ?? undefined),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    return privateJson(
      await markMyNotice(
        await readJson(
          request,
          z.object({ id: z.uuid(), acknowledge: z.boolean() }).strict(),
        ),
      ),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
