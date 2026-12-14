import "server-only";
import { z } from "zod";
import { getDb } from "@/database/client";
import { requireTenant } from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
import { consumeLimit } from "@/server/security/rate-limit";
export async function markMyNotice(input: unknown) {
  const d = z
    .object({ id: z.uuid(), acknowledge: z.boolean().default(false) })
    .strict()
    .parse(input);
  const s = await requireTenant();
  await consumeLimit("notice-read", s.userId, 360, 3600);
  return getDb().$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT n.id FROM "Notice" n JOIN "NoticeRecipient" r ON r."noticeId"=n.id WHERE n.id=${d.id} AND r."tenantId"=${s.tenantId} AND n.status='PUBLISHED' AND (n."expiresAt" IS NULL OR n."expiresAt">CURRENT_TIMESTAMP) FOR UPDATE OF n,r`;
    if (!rows.length) throw new AccessError(404);
    const row = await tx.noticeRecipient.findUniqueOrThrow({
      where: { noticeId_tenantId: { noticeId: d.id, tenantId: s.tenantId } },
      include: { notice: { select: { acknowledgementRequired: true } } },
    });
    await tx.noticeRecipient.update({
      where: { noticeId_tenantId: { noticeId: d.id, tenantId: s.tenantId } },
      data: {
        readAt: row.readAt ?? new Date(),
        ...(d.acknowledge && row.notice.acknowledgementRequired
          ? { acknowledgedAt: row.acknowledgedAt ?? new Date() }
          : {}),
      },
    });
    return { id: d.id };
  });
}
