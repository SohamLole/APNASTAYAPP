import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { todayIn } from "@/domain/billing/domain";
import { getDb } from "@/database/client";
import { getEnv } from "@/server/config/env";
import {
  AccessError,
  InputError,
  OperationError,
} from "@/server/security/errors";
import { consumeLimit } from "@/server/security/rate-limit";
import { requireTenant } from "@/server/authorization/guards";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";
import { date, financeAudit, financeContext, referenceNumber } from "./core";

const credentials = z.object({
  RAZORPAY_KEY_ID: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/),
  RAZORPAY_KEY_SECRET: z.string().min(12),
  RAZORPAY_WEBHOOK_SECRET: z.string().min(16),
  RAZORPAY_LEDGER_ACTOR_ID: z.uuid(),
});

function config() {
  const parsed = credentials.safeParse(process.env);
  return parsed.success ? parsed.data : null;
}

export function rentCheckoutAvailable(
  propertyId: string,
  owner: string,
  fixture: boolean,
) {
  const settings = config();
  return (
    !!settings &&
    owner === "APNASTAY" &&
    settings.RAZORPAY_KEY_ID.startsWith(fixture ? "rzp_test_" : "rzp_live_") &&
    (process.env.RAZORPAY_PROPERTY_IDS ?? "")
      .split(",")
      .some((id) => id.trim() === propertyId)
  );
}

const amount = z.number().int().min(1).max(99999999999);
const linkId = z.string().regex(/^plink_[A-Za-z0-9]+$/);
const paymentId = z.string().regex(/^pay_[A-Za-z0-9]+$/);
const checkoutUrl = z.url().refine((url) => {
  const parsed = new URL(url);
  return (
    parsed.origin === "https://rzp.io" && !parsed.username && !parsed.password
  );
});
const paymentLink = z.object({
  id: linkId,
  reference_id: z.uuid(),
  short_url: checkoutUrl,
  amount,
  currency: z.literal("INR"),
  status: z.string(),
});
const paidEvent = z.object({
  payload: z.object({
    payment_link: z.object({
      entity: paymentLink.extend({
        amount_paid: amount,
        status: z.literal("paid"),
        accept_partial: z.literal(false),
      }),
    }),
    payment: z.object({
      entity: z.object({
        id: paymentId,
        status: z.literal("captured"),
        amount,
        currency: z.literal("INR"),
        amount_refunded: z.literal(0),
        created_at: z.number().int().positive().max(4102444800),
      }),
    }),
  }),
});

async function razorpay(
  path: string,
  settings: NonNullable<ReturnType<typeof config>>,
  body?: object,
) {
  const response = await fetch(
    `https://api.razorpay.com/v1/payment_links${path}`,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Basic ${Buffer.from(`${settings.RAZORPAY_KEY_ID}:${settings.RAZORPAY_KEY_SECRET}`).toString("base64")}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(6500),
      cache: "no-store",
      redirect: "error",
    },
  );
  return response.ok ? ((await response.json()) as unknown) : null;
}

export async function startRentCheckout(invoiceId: string) {
  const settings = config();
  if (!settings) throw new OperationError("Online checkout is not enabled.");
  const tenant = await requireTenant();
  await consumeLimit("rent-checkout", tenant.userId, 20, 3600);
  const db = getDb();
  const stay = await requireCurrentTenantStay(db, tenant.tenantId);
  const lastExpired = await db.rentCheckout.findFirst({
    where: {
      invoiceId,
      invoice: {
        tenancyId: stay.id,
        billingAccount: { tenantId: tenant.tenantId },
      },
      confirmedAt: null,
      expiresAt: { lte: new Date() },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, providerLinkId: true },
  });
  if (lastExpired) {
    const known = await razorpay(
      `?reference_id=${lastExpired.id}`,
      settings,
    ).catch(() => null);
    const history = z
      .object({ payment_links: z.array(paymentLink) })
      .safeParse(known);
    if (
      !history.success ||
      (lastExpired.providerLinkId &&
        !history.data.payment_links.some(
          (link) => link.id === lastExpired.providerLinkId,
        )) ||
      history.data.payment_links.some(
        (link) =>
          link.reference_id !== lastExpired.id ||
          !["expired", "cancelled"].includes(link.status),
      )
    )
      throw new OperationError(
        "The earlier checkout is still being checked. Refresh your invoice before trying again.",
      );
  }
  const { attempt, invoiceNumber } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${stay.propertyId} FOR UPDATE`;
    const invoice = await tx.invoice.findFirst({
      where: {
        id: invoiceId,
        propertyId: stay.propertyId,
        tenancyId: stay.id,
        billingAccount: { tenantId: tenant.tenantId },
      },
      select: {
        invoiceNumber: true,
        state: true,
        type: true,
        balance: { select: { outstandingPaise: true } },
        property: {
          select: { ownershipType: true, isDevelopmentFixture: true },
        },
      },
    });
    if (!invoice) throw new AccessError(404);
    if (
      !rentCheckoutAvailable(
        stay.propertyId,
        invoice.property.ownershipType,
        invoice.property.isDevelopmentFixture,
      )
    )
      throw new OperationError(
        "Online checkout is not enabled for this property.",
      );
    const canPostPayment = await tx.user.findFirst({
      where: {
        id: settings.RAZORPAY_LEDGER_ACTOR_ID,
        internalRole: "SUPER_ADMIN",
        status: "ENABLED",
        emailVerified: true,
        isDevelopmentFixture: invoice.property.isDevelopmentFixture,
      },
      select: { id: true },
    });
    if (!canPostPayment)
      throw new OperationError("Online checkout is temporarily unavailable.");
    const outstanding = invoice.balance?.outstandingPaise ?? 0n;
    if (
      invoice.type !== "RENT" ||
      invoice.state !== "ISSUED" ||
      outstanding <= 0n
    )
      throw new OperationError(
        "This rent invoice does not have a payable balance.",
      );
    const latest = await tx.rentCheckout.findFirst({
      where: { invoiceId, confirmedAt: null },
      orderBy: { createdAt: "desc" },
    });
    const current = latest && latest.expiresAt > new Date() ? latest : null;
    if (latest && !current && latest.id !== lastExpired?.id)
      throw new OperationError(
        "The earlier checkout just expired. Retry to verify its status.",
      );
    if (current && current.amountPaise !== outstanding)
      throw new OperationError(
        "The invoice changed while a checkout was open. Wait for that checkout to expire before paying again.",
      );
    const attempt =
      current ??
      (await tx.rentCheckout.create({
        data: {
          invoiceId,
          amountPaise: outstanding,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      }));
    return { attempt, invoiceNumber: invoice.invoiceNumber };
  });
  if (attempt.checkoutUrl) return checkoutUrl.parse(attempt.checkoutUrl);
  const created = await razorpay("/", settings, {
    amount: Number(attempt.amountPaise),
    currency: "INR",
    accept_partial: false,
    expire_by: Math.floor(attempt.expiresAt.getTime() / 1000),
    reference_id: attempt.id,
    description: `APNASTAY rent · ${invoiceNumber}`,
    notify: { sms: false, email: false },
    reminder_enable: false,
    callback_url: new URL(
      `/tenant/invoices/${invoiceId}?checkout=return`,
      getEnv().APP_URL,
    ).href,
    callback_method: "get",
  }).catch(() => null);
  // A timeout or simultaneous click can leave a provider link for this reference.
  const recovered =
    created ??
    (await razorpay(`?reference_id=${attempt.id}`, settings).catch(() => null));
  const list = z
    .object({ payment_links: z.array(z.unknown()) })
    .safeParse(recovered);
  const link = paymentLink.safeParse(
    list.success ? list.data.payment_links[0] : recovered,
  );
  if (
    !link.success ||
    link.data.reference_id !== attempt.id ||
    BigInt(link.data.amount) !== attempt.amountPaise ||
    link.data.status !== "created"
  )
    throw new OperationError(
      "Checkout is unavailable or waiting for confirmation. Refresh your invoice and try again.",
    );
  const saved = await db.rentCheckout.updateMany({
    where: { id: attempt.id, confirmedAt: null, expiresAt: { gt: new Date() } },
    data: { providerLinkId: link.data.id, checkoutUrl: link.data.short_url },
  });
  if (!saved.count)
    throw new OperationError(
      "Refresh the invoice to see the latest payment status.",
    );
  return link.data.short_url;
}

export async function acceptRentPayment(
  raw: Uint8Array,
  signature: string | null,
) {
  const settings = config();
  if (!settings || !signature || !/^[a-f0-9]{64}$/i.test(signature))
    throw new AccessError(401);
  const digest = createHmac("sha256", settings.RAZORPAY_WEBHOOK_SECRET)
    .update(raw)
    .digest();
  if (!timingSafeEqual(digest, Buffer.from(signature, "hex")))
    throw new AccessError(401);
  let body: unknown;
  try {
    body = JSON.parse(Buffer.from(raw).toString("utf8"));
  } catch {
    throw new InputError();
  }
  if (z.object({ event: z.string() }).parse(body).event !== "payment_link.paid")
    return;
  const { payload } = paidEvent.parse(body);
  const link = payload.payment_link.entity;
  const captured = payload.payment.entity;
  await getDb().$transaction(async (tx) => {
    const first = await tx.rentCheckout.findUnique({
      where: { id: link.reference_id },
      select: { invoice: { select: { propertyId: true } } },
    });
    if (!first) return;
    const propertyId = first.invoice.propertyId;
    await tx.$queryRaw`SELECT id FROM "Property" WHERE id = ${propertyId} FOR UPDATE`;
    const attempt = await tx.rentCheckout.findUniqueOrThrow({
      where: { id: link.reference_id },
      include: { invoice: { include: { balance: true, property: true } } },
    });
    if (attempt.providerPaymentId === captured.id) return;
    if (
      attempt.confirmedAt ||
      (attempt.providerLinkId && attempt.providerLinkId !== link.id) ||
      attempt.amountPaise !== BigInt(link.amount) ||
      link.amount_paid !== captured.amount ||
      link.amount !== captured.amount ||
      attempt.invoice.type !== "RENT" ||
      attempt.invoice.property.ownershipType !== "APNASTAY"
    )
      throw new InputError();
    const actor = await tx.user.findFirst({
      where: {
        id: settings.RAZORPAY_LEDGER_ACTOR_ID,
        internalRole: "SUPER_ADMIN",
        status: "ENABLED",
        emailVerified: true,
        isDevelopmentFixture: attempt.invoice.property.isDevelopmentFixture,
      },
      select: { id: true },
    });
    if (!actor) throw new Error("Razorpay ledger actor unavailable");
    const context = await financeContext(tx, propertyId, actor.id);
    const zone = await tx.propertyFinanceSettings.findUnique({
      where: { propertyId },
      select: { timeZone: true },
    });
    const paidDay = todayIn(
      zone?.timeZone,
      new Date(captured.created_at * 1000),
    );
    const row = await tx.payment.create({
      data: {
        propertyId,
        payerBillingAccountId: attempt.invoice.billingAccountId,
        amountPaise: attempt.amountPaise,
        method: "OTHER",
        source: "RAZORPAY",
        reference: captured.id,
        receivedBy: actor.id,
        paymentDate: date(paidDay),
        receiptNumber: await referenceNumber(tx, context, "REC", paidDay),
      },
    });
    const due =
      attempt.invoice.state === "ISSUED"
        ? (attempt.invoice.balance?.outstandingPaise ?? 0n)
        : 0n;
    const allocated = due < row.amountPaise ? due : row.amountPaise;
    if (allocated > 0n) {
      const allocation = await tx.paymentAllocation.create({
        data: {
          paymentId: row.id,
          invoiceId: attempt.invoiceId,
          amountPaise: allocated,
          createdBy: actor.id,
        },
      });
      await financeAudit(
        tx,
        context,
        "PAYMENT_ALLOCATED",
        "PaymentAllocation",
        allocation.id,
      );
    }
    await financeAudit(tx, context, "PAYMENT_RECORDED", "Payment", row.id);
    await financeAudit(tx, context, "PAYMENT_CONFIRMED", "Payment", row.id);
    await tx.rentCheckout.update({
      where: { id: attempt.id },
      data: {
        confirmedAt: new Date(),
        providerPaymentId: captured.id,
        providerLinkId: link.id,
        ledgerPaymentId: row.id,
      },
    });
  });
}
