import "server-only";
import { monthPeriod, prorateRent } from "@/domain/billing/domain";
import { sumPaise, parseAmount } from "@/shared/money";
import { AccessError, OperationError } from "@/server/security/errors";
import type { FinanceInput } from "@/domain/billing/schemas";
import {
  type Tx,
  type FinanceContext,
  date,
  day,
  createInvoice,
  scopedAccount,
  financeAudit,
} from "./core";

// Called atomically by check-in. Unconfigured historical stays require explicit finance setup.
export async function snapshotCheckinRent(
  tx: Tx,
  tenancyId: string,
  bedId: string,
  startsOn: Date,
  actorId: string,
) {
  const stay = await tx.tenancy.findUniqueOrThrow({
    where: { id: tenancyId },
    include: {
      rentTerms: true,
      responsibilities: {
        where: {
          validFrom: { lte: startsOn },
          OR: [{ validUntil: null }, { validUntil: { gt: startsOn } }],
        },
      },
    },
  });
  if (stay.rentTerms.length) return;
  let monthly = sumPaise(
    stay.responsibilities.map((r) => r.monthlyAmountPaise),
  );
  if (!monthly && (!stay.payerType || stay.payerType === "TENANT")) {
    const bed = await tx.bed.findUniqueOrThrow({
      where: { id: bedId },
      include: { room: { include: { roomType: true } } },
    });
    monthly =
      bed.rentOverridePaise ??
      bed.room.monthlyRentPaise ??
      bed.room.roomType.monthlyRentPaise ??
      0n;
    if (!monthly) return;
    const account = await tx.billingAccount.upsert({
      where: { tenantId: stay.tenantId },
      create: { tenantId: stay.tenantId },
      update: {},
    });
    await tx.tenancyBillingResponsibility.create({
      data: {
        tenancyId,
        billingAccountId: account.id,
        monthlyAmountPaise: monthly,
        validFrom: startsOn,
      },
    });
  }
  if (!monthly) return;
  const term = await tx.tenancyRentTerm.create({
    data: {
      tenancyId,
      monthlyRentPaise: monthly,
      effectiveFrom: startsOn,
      source: "CHECK_IN_SNAPSHOT",
    },
  });
  await financeAudit(
    tx,
    { propertyId: stay.propertyId, actorId, today: day(startsOn) },
    "RENT_TERM_CREATED",
    "TenancyRentTerm",
    term.id,
  );
}

export async function reviseRent(
  tx: Tx,
  c: FinanceContext,
  data: Extract<FinanceInput, { action: "rent.term" }>,
) {
  const stay = await tx.tenancy.findFirst({
    where: { id: data.tenancyId, propertyId: c.propertyId },
    include: { rentTerms: { orderBy: { effectiveFrom: "desc" }, take: 1 } },
  });
  if (!stay) throw new AccessError(404);
  const monthly = parseAmount(data.amount);
  if (
    new Set(data.responsibilities.map((r) => r.billingAccountId)).size !==
      data.responsibilities.length ||
    sumPaise(data.responsibilities.map((r) => parseAmount(r.amount))) !==
      monthly
  )
    throw new OperationError(
      "The exact responsibilities must add up to the agreed monthly rent.",
    );
  const previous = stay.rentTerms[0];
  if (
    previous &&
    (data.effectiveFrom <= c.today ||
      !data.effectiveFrom.endsWith("-01") ||
      date(data.effectiveFrom) <= previous.effectiveFrom)
  )
    throw new OperationError(
      "Rent revisions start on the first day of a future month, after the latest term.",
    );
  if (
    await tx.invoice.count({
      where: {
        tenancyId: stay.id,
        type: "RENT",
        periodEnd: { gt: date(data.effectiveFrom) },
      },
    })
  )
    throw new OperationError(
      "Rent has already been billed for this date. Correct the billed obligation separately.",
    );
  const owners = [];
  for (const responsibility of data.responsibilities) {
    const account = await scopedAccount(tx, c, responsibility.billingAccountId);
    if (account.tenantId && account.tenantId !== stay.tenantId)
      throw new OperationError(
        "Tenant responsibility must belong to this occupant.",
      );
    owners.push(account);
  }
  if (previous)
    await tx.tenancyRentTerm.update({
      where: { id: previous.id },
      data: { effectiveUntil: date(data.effectiveFrom) },
    });
  const old = await tx.tenancyBillingResponsibility.findMany({
    where: { tenancyId: stay.id, validUntil: null },
  });
  for (const r of old) {
    if (r.validFrom >= date(data.effectiveFrom))
      throw new OperationError(
        "Choose an effective date after the existing billing responsibility.",
      );
    await tx.tenancyBillingResponsibility.update({
      where: { id: r.id },
      data: { validUntil: date(data.effectiveFrom) },
    });
  }
  for (const r of data.responsibilities)
    await tx.tenancyBillingResponsibility.create({
      data: {
        tenancyId: stay.id,
        billingAccountId: r.billingAccountId,
        monthlyAmountPaise: parseAmount(r.amount),
        validFrom: date(data.effectiveFrom),
      },
    });
  const term = await tx.tenancyRentTerm.create({
    data: {
      tenancyId: stay.id,
      effectiveFrom: date(data.effectiveFrom),
      monthlyRentPaise: monthly,
      source: data.reason,
    },
  });
  await tx.tenancy.update({
    where: { id: stay.id },
    data: {
      payerType:
        owners.length > 1
          ? "SPLIT"
          : owners[0].corporateAccountId
            ? "CORPORATE"
            : "TENANT",
    },
  });
  await financeAudit(tx, c, "RENT_TERM_CREATED", "TenancyRentTerm", term.id);
  return { id: term.id };
}

export async function generateRent(tx: Tx, c: FinanceContext, month: string) {
  const settings = await tx.propertyFinanceSettings.findUnique({
    where: { propertyId: c.propertyId },
  });
  if (!settings)
    throw new OperationError(
      "Configure a rent proration rule and due day before generating rent.",
    );
  const period = monthPeriod(month),
    nextMonth = monthPeriod(monthPeriod(c.today.slice(0, 7)).end.slice(0, 7));
  if (
    period.start < `${Number(c.today.slice(0, 4)) - 1}-01-01` ||
    period.start >= nextMonth.end
  )
    throw new OperationError(
      "Generate rent from last year through next month only.",
    );
  const stays = await tx.tenancy.findMany({
    where: {
      propertyId: c.propertyId,
      actualCheckInDate: { lt: date(period.end) },
      OR: [
        { actualCheckoutDate: null },
        { actualCheckoutDate: { gt: date(period.start) } },
      ],
    },
    select: {
      id: true,
      actualCheckInDate: true,
      actualCheckoutDate: true,
      rentTerms: {
        where: {
          effectiveFrom: { lt: date(period.end) },
          OR: [
            { effectiveUntil: null },
            { effectiveUntil: { gt: date(period.start) } },
          ],
        },
      },
      responsibilities: {
        where: {
          validFrom: { lt: date(period.end) },
          OR: [
            { validUntil: null },
            { validUntil: { gt: date(period.start) } },
          ],
        },
      },
    },
    take: 2001,
    orderBy: { id: "asc" },
  });
  if (stays.length > 2000)
    throw new OperationError(
      "This property exceeds the controlled generation batch limit.",
    );
  const existing = await tx.invoice.findMany({
    where: {
      propertyId: c.propertyId,
      type: "RENT",
      periodStart: date(period.start),
      generationKey: { not: null },
    },
    select: { generationKey: true },
  });
  const keys = new Set(existing.map((i) => i.generationKey));
  let created = 0,
    unchanged = 0;
  const skipped: { tenancyId: string; reason: string }[] = [];
  for (const stay of stays) {
    const start = [period.start, day(stay.actualCheckInDate!)].sort().at(-1)!;
    const end = [
      period.end,
      stay.actualCheckoutDate ? day(stay.actualCheckoutDate) : period.end,
    ].sort()[0];
    if (end <= start) {
      skipped.push({
        tenancyId: stay.id,
        reason: "No billable days under the checkout-exclusive rent rule.",
      });
      continue;
    }
    const term = stay.rentTerms.find(
      (t) =>
        day(t.effectiveFrom) <= start &&
        (!t.effectiveUntil || day(t.effectiveUntil) >= end),
    );
    if (!term) {
      skipped.push({
        tenancyId: stay.id,
        reason:
          "Agreed rent term missing for this period. Configure the historical agreement.",
      });
      continue;
    }
    const responsibilities = stay.responsibilities
      .filter(
        (r) =>
          day(r.validFrom) <= start &&
          (!r.validUntil || day(r.validUntil) >= end),
      )
      .sort((a, b) => a.billingAccountId.localeCompare(b.billingAccountId));
    if (
      !responsibilities.length ||
      sumPaise(responsibilities.map((r) => r.monthlyAmountPaise)) !==
        term.monthlyRentPaise
    ) {
      skipped.push({
        tenancyId: stay.id,
        reason: "Billing responsibilities do not cover the agreed rent.",
      });
      continue;
    }
    const amounts = prorateRent(
      term.monthlyRentPaise,
      responsibilities.map((r) => r.monthlyAmountPaise),
      (date(end).getTime() - date(start).getTime()) / 86400000,
      (date(period.end).getTime() - date(period.start).getTime()) / 86400000,
      settings.proration,
    );
    for (const [index, r] of responsibilities.entries()) {
      const generationKey = `${stay.id}:${month}:RENT:${r.billingAccountId}`;
      if (keys.has(generationKey)) {
        unchanged++;
        continue;
      }
      if (amounts[index] === 0n) continue;
      const issue = c.today;
      const due = `${month}-${String(settings.dueDay).padStart(2, "0")}`;
      await createInvoice(tx, c, {
        billingAccountId: r.billingAccountId,
        tenancyId: stay.id,
        type: "RENT",
        periodStart: period.start,
        periodEnd: period.end,
        issueDate: issue,
        dueDate: due < issue ? issue : due,
        description: `Rent ${month} · ${settings.proration === "FULL_MONTH" ? "full month" : `${start} to ${end} (end exclusive)`}`,
        amountPaise: amounts[index],
        generationKey,
      });
      created++;
    }
  }
  return { created, unchanged, skipped };
}
