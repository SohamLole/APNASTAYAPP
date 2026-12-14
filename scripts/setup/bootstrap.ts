import "dotenv/config";
import { z } from "zod";
import { getDb } from "../../src/database/client";
import { getEnv } from "../../src/server/config/env";
import { createToken, hashToken } from "../../src/server/security/tokens";
import { emailDelivery } from "../../src/server/services/notifications/email";
import { writeAudit } from "../../src/server/audit/service";

async function main() {
  getEnv();
  const reissue = process.argv.includes("--reissue");
  const input = z
    .object({
      BOOTSTRAP_EMAIL: z.email().transform((email) => email.toLowerCase()),
      BOOTSTRAP_NAME: z.string().min(2).max(120),
      BOOTSTRAP_CONFIRM: z.literal(
        reissue ? "REISSUE_INITIAL_SUPER_ADMIN" : "CREATE_INITIAL_SUPER_ADMIN",
      ),
    })
    .parse(process.env);
  const token = createToken();
  const invitation = await getDb().$transaction(async (tx) => {
    // Serializes concurrent bootstrap attempts, including an empty User table.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(73601901)`;
    if (reissue) {
      const existing = await tx.invitation.findFirst({
        where: {
          kind: "SUPER_ADMIN_BOOTSTRAP",
          email: input.BOOTSTRAP_EMAIL,
          consumedAt: null,
          user: {
            email: input.BOOTSTRAP_EMAIL,
            status: "INVITED",
            internalRole: "SUPER_ADMIN",
          },
        },
      });
      if (
        !existing ||
        (await tx.account.count({ where: { userId: existing.userId } }))
      )
        throw new Error("No unactivated bootstrap invitation can be reissued.");
      const renewed = await tx.invitation.update({
        where: { id: existing.id },
        data: {
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 86400000),
          revokedAt: null,
        },
      });
      await writeAudit(tx, {
        action: "INVITATION_REISSUED",
        subjectType: "Invitation",
        subjectId: existing.id,
        metadata: { reason: "bootstrap" },
      });
      return renewed;
    }
    if (await tx.user.count({ where: { internalRole: "SUPER_ADMIN" } }))
      throw new Error(
        "A Super Admin already exists. Bootstrap is one-time only.",
      );
    const user = await tx.user.create({
      data: {
        name: input.BOOTSTRAP_NAME,
        email: input.BOOTSTRAP_EMAIL,
        internalRole: "SUPER_ADMIN",
      },
    });
    const invitation = await tx.invitation.create({
      data: {
        kind: "SUPER_ADMIN_BOOTSTRAP",
        userId: user.id,
        email: user.email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    await writeAudit(tx, {
      action: "SUPER_ADMIN_BOOTSTRAPPED",
      subjectType: "User",
      subjectId: user.id,
      metadata: { reason: "bootstrap" },
    });
    return invitation;
  });
  await emailDelivery().sendActivation(invitation.email, token);
  console.info(
    "Initial Super Admin invitation delivered. Activate within 24 hours. No password was created.",
  );
}
main()
  .catch(() => {
    console.error(
      "Bootstrap failed. Check required configuration, delivery, and whether a Super Admin already exists. See docs/operations/bootstrap.md for recovery.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await getDb().$disconnect();
  });
