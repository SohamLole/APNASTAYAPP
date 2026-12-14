import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/database/client";
import { AccessError, OperationError } from "@/server/security/errors";
import { requireSuperAdmin } from "@/server/authorization/guards";
import { writeAudit } from "@/server/audit/service";
import {
  planRequestSchema,
  subscriptionAdminSchema,
} from "@/domain/partner/schemas";
import { partnerActor, assertPartner } from "./scope";

export async function lockPartner(
  tx: Prisma.TransactionClient,
  organizationId: string,
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${organizationId}))`;
}
export function subscriptionEligible(
  subscription: {
    status: string;
    startedAt: Date | null;
    currentPeriodEnd: Date | null;
  } | null,
  now = new Date(),
) {
  return (
    !!subscription &&
    subscription.status === "ACTIVE" &&
    !!subscription.startedAt &&
    subscription.startedAt <= now &&
    !!subscription.currentPeriodEnd &&
    subscription.currentPeriodEnd > now
  );
}
export function effectiveSubscriptionStatus(
  subscription: { status: string; currentPeriodEnd: Date | null } | null,
) {
  return subscription?.status === "ACTIVE" &&
    subscription.currentPeriodEnd &&
    subscription.currentPeriodEnd <= new Date()
    ? "EXPIRED"
    : (subscription?.status ?? "NONE");
}
function periodEnd(start: Date, interval: "MONTHLY" | "YEARLY") {
  const end = new Date(start);
  const year = start.getUTCFullYear() + (interval === "YEARLY" ? 1 : 0);
  const month = start.getUTCMonth() + (interval === "MONTHLY" ? 1 : 0);
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  end.setUTCDate(1);
  end.setUTCFullYear(year, month, Math.min(start.getUTCDate(), lastDay));
  return end;
}
export async function requestPlan(input: unknown) {
  const actor = await partnerActor("OWNER");
  const data = planRequestSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    await lockPartner(tx, organizationId);
    const plan = await tx.subscriptionPlan.findFirst({
      where: { id: data.planId, status: "ACTIVE" },
    });
    if (!plan) throw new AccessError(404);
    const current = await tx.partnerSubscription.findUnique({
      where: { organizationId },
      include: { plan: true },
    });
    if (!current) {
      const created = await tx.partnerSubscription.create({
        data: {
          organizationId,
          planId: plan.id,
          status: "PENDING",
          paymentState: "ACTIVATION_PENDING",
        },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: created.id,
          actorId: actor.id,
          source: "PARTNER",
          type: "CREATED",
          toStatus: "PENDING",
          toPlanCode: plan.code,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "PARTNER_SUBSCRIPTION_CREATED",
        subjectType: "PartnerSubscription",
        subjectId: created.id,
        metadata: { source: "partner" },
      });
      return { id: created.id };
    }
    if (
      current.status === "PENDING" ||
      current.status === "EXPIRED" ||
      current.status === "CANCELLED" ||
      (current.status === "ACTIVE" && !subscriptionEligible(current))
    ) {
      const updated = await tx.partnerSubscription.update({
        where: { id: current.id },
        data: {
          planId: plan.id,
          requestedPlanId: null,
          status: "PENDING",
          paymentState: "ACTIVATION_PENDING",
          startedAt: null,
          currentPeriodEnd: null,
          renewalAt: null,
          cancelledAt: null,
          cancelAtPeriodEnd: false,
        },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: current.id,
          actorId: actor.id,
          source: "PARTNER",
          type: "PLAN_REQUESTED",
          fromStatus: current.status,
          toStatus: "PENDING",
          fromPlanCode: current.plan.code,
          toPlanCode: plan.code,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "PARTNER_PLAN_REQUESTED",
        subjectType: "PartnerSubscription",
        subjectId: current.id,
      });
      return { id: updated.id };
    }
    if (
      current.status !== "ACTIVE" &&
      current.status !== "PAST_DUE" &&
      current.status !== "SUSPENDED"
    )
      throw new OperationError(
        "This subscription cannot request a plan change.",
      );
    if (current.planId === plan.id)
      throw new OperationError("This is already your current plan.");
    await tx.partnerSubscription.update({
      where: { id: current.id },
      data: { requestedPlanId: plan.id },
    });
    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: current.id,
        actorId: actor.id,
        source: "PARTNER",
        type: "PLAN_REQUESTED",
        fromStatus: current.status,
        toStatus: current.status,
        fromPlanCode: current.plan.code,
        toPlanCode: plan.code,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_PLAN_REQUESTED",
      subjectType: "PartnerSubscription",
      subjectId: current.id,
    });
    return { id: current.id };
  });
}
export async function cancelFutureRenewal() {
  const actor = await partnerActor("OWNER");
  return getDb().$transaction(async (tx) => {
    const organizationId = await assertPartner(tx, actor.id, "OWNER");
    await lockPartner(tx, organizationId);
    const current = await tx.partnerSubscription.findUnique({
      where: { organizationId },
    });
    if (!current || !subscriptionEligible(current) || current.cancelAtPeriodEnd)
      throw new OperationError("There is no active renewal to cancel.");
    await tx.partnerSubscription.update({
      where: { id: current.id },
      data: { cancelAtPeriodEnd: true, renewalAt: null },
    });
    await tx.subscriptionEvent.create({
      data: {
        subscriptionId: current.id,
        actorId: actor.id,
        source: "PARTNER",
        type: "RENEWAL_CANCELLED",
        fromStatus: "ACTIVE",
        toStatus: "ACTIVE",
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PARTNER_RENEWAL_CANCELLED",
      subjectType: "PartnerSubscription",
      subjectId: current.id,
    });
    return { id: current.id };
  });
}
export async function controlSubscription(id: string, input: unknown) {
  const actor = await requireSuperAdmin();
  const subscriptionId = z.uuid().parse(id);
  const data = subscriptionAdminSchema.parse(input);
  return getDb().$transaction(async (tx) => {
    const admin = await tx.user.findFirst({
      where: {
        id: actor.id,
        internalRole: "SUPER_ADMIN",
        status: "ENABLED",
        emailVerified: true,
      },
    });
    if (!admin) throw new AccessError(403);
    const existing = await tx.partnerSubscription.findUnique({
      where: { id: subscriptionId },
      include: { plan: true, requestedPlan: true },
    });
    if (!existing) throw new AccessError(404);
    await lockPartner(tx, existing.organizationId);
    const current = await tx.partnerSubscription.findUniqueOrThrow({
      where: { id: subscriptionId },
      include: { plan: true, requestedPlan: true },
    });
    const now = new Date();
    if (data.action === "activate") {
      if (
        !["PENDING", "SUSPENDED", "PAST_DUE", "EXPIRED", "CANCELLED"].includes(
          current.status,
        ) &&
        subscriptionEligible(current, now)
      )
        throw new OperationError("This subscription is already active.");
      const published = await tx.publicPropertyListing.count({
        where: { listingStatus: "PUBLISHED", property: { ownershipType: "PARTNER", partnerOrganizationId: current.organizationId } },
      });
      if (published > current.plan.publishedListingLimit) throw new OperationError("Pause listings before activating this plan.");
      const start = now;
      const end = periodEnd(start, current.plan.billingInterval);
      await tx.partnerSubscription.update({
        where: { id: current.id },
        data: {
          status: "ACTIVE",
          paymentState: "MANUALLY_ACTIVATED",
          startedAt: start,
          currentPeriodEnd: end,
          renewalAt: null,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
        },
      });
      await tx.partnerOrganization.update({
        where: { id: current.organizationId },
        data: { status: "ACTIVE" },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: current.id,
          actorId: actor.id,
          source: "SUPER_ADMIN",
          type: "ACTIVATED",
          fromStatus: current.status,
          toStatus: "ACTIVE",
          toPlanCode: current.plan.code,
          note: "Manual activation; no gateway payment recorded.",
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "PARTNER_SUBSCRIPTION_ACTIVATED",
        subjectType: "PartnerSubscription",
        subjectId: current.id,
        metadata: { source: "manual" },
      });
    } else if (data.action === "suspend") {
      if (current.status !== "ACTIVE")
        throw new OperationError("Only active subscriptions can be suspended.");
      await tx.partnerSubscription.update({
        where: { id: current.id },
        data: { status: "SUSPENDED", renewalAt: null },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: current.id,
          actorId: actor.id,
          source: "SUPER_ADMIN",
          type: "SUSPENDED",
          fromStatus: current.status,
          toStatus: "SUSPENDED",
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "PARTNER_SUBSCRIPTION_SUSPENDED",
        subjectType: "PartnerSubscription",
        subjectId: current.id,
      });
    } else if (data.action === "cancel") {
      if (current.status === "CANCELLED")
        throw new OperationError("Subscription already cancelled.");
      await tx.partnerSubscription.update({
        where: { id: current.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          renewalAt: null,
          cancelAtPeriodEnd: false,
        },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: current.id,
          actorId: actor.id,
          source: "SUPER_ADMIN",
          type: "CANCELLED",
          fromStatus: current.status,
          toStatus: "CANCELLED",
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "PARTNER_SUBSCRIPTION_CANCELLED",
        subjectType: "PartnerSubscription",
        subjectId: current.id,
      });
    } else {
      const plan = await tx.subscriptionPlan.findFirst({
        where: { id: data.planId, status: "ACTIVE" },
      });
      if (!plan) throw new AccessError(404);
      if (plan.id === current.planId)
        throw new OperationError("This is already the current plan.");
      const published = await tx.publicPropertyListing.count({
        where: {
          listingStatus: "PUBLISHED",
          property: {
            ownershipType: "PARTNER",
            partnerOrganizationId: current.organizationId,
          },
        },
      });
      if (published > plan.publishedListingLimit)
        throw new OperationError(
          "Pause listings before moving to a smaller plan.",
        );
      await tx.partnerSubscription.update({
        where: { id: current.id },
        data: { planId: plan.id, requestedPlanId: null },
      });
      await tx.subscriptionEvent.create({
        data: {
          subscriptionId: current.id,
          actorId: actor.id,
          source: "SUPER_ADMIN",
          type: "PLAN_CHANGED",
          fromStatus: current.status,
          toStatus: current.status,
          fromPlanCode: current.plan.code,
          toPlanCode: plan.code,
          note: "Manual plan change; no charge recorded.",
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "PARTNER_PLAN_CHANGED",
        subjectType: "PartnerSubscription",
        subjectId: current.id,
        metadata: { source: "manual" },
      });
    }
    return { id: current.id };
  });
}
