import { z } from "zod";
import { AccessError } from "@/server/security/errors";
import {
  errorResponse,
  privateJson,
  readJson,
  requireSameOrigin,
} from "@/server/security/http";
import { requireTenant } from "@/server/authorization/guards";
import { sealTenantNotices } from "@/server/realtime/tenant-notices";

const renewalSchema = z
  .object({
    queryAsOf: z.iso.datetime({ offset: true }),
    userId: z.uuid(),
  })
  .strict();

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const input = await readJson(request, renewalSchema);
    const tenant = await requireTenant();
    if (tenant.userId !== input.userId) throw new AccessError(401);
    return privateJson(
      await sealTenantNotices(tenant.tenantId, new Date(input.queryAsOf)),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
