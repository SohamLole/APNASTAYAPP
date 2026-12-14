import "server-only";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "@/database/client";
import { requireTenant } from "@/server/authorization/guards";
import { AccessError } from "@/server/security/errors";
import { requireCurrentTenantStay } from "@/server/services/tenants/scope";

const scope = cache(async () => {
  const auth = await requireTenant();
  const stay = await requireCurrentTenantStay(getDb(), auth.tenantId);
  return { ...auth, ...stay };
});

export const getTenantStay = cache(async () => {
  const { tenantId, id } = await scope();
  const row = await getDb().tenancy.findFirst({
    where: { id, tenantId },
    select: {
      id: true,
      lifecycle: true,
      payerType: true,
      expectedCheckIn: true,
      actualCheckInDate: true,
      expectedCheckoutDate: true,
      startedAt: true,
      createdAt: true,
      property: {
        select: {
          name: true,
          addressLine1: true,
          addressLine2: true,
          locality: true,
          city: true,
          state: true,
          postalCode: true,
          isDevelopmentFixture: true,
          amenities: {
            select: { amenity: { select: { name: true, category: true } } },
          },
          rules: {
            where: { isPublic: true },
            orderBy: { sortOrder: "asc" },
            select: { id: true, title: true, description: true },
          },
        },
      },
      tenant: {
        select: {
          phone: true,
          phoneVerifiedAt: true,
          dateOfBirth: true,
          gender: true,
          permanentAddress: true,
          previousAddress: true,
          companyName: true,
          employeeId: true,
          designation: true,
          officeAddress: true,
          officeContact: true,
          joiningDate: true,
          emergencyName: true,
          emergencyRelationship: true,
          emergencyPhone: true,
          emergencyAddress: true,
          user: {
            select: {
              name: true,
              email: true,
              emailVerified: true,
              image: true,
            },
          },
          identityVerifications: {
            orderBy: { createdAt: "desc" },
            take: 20,
            select: {
              id: true,
              method: true,
              status: true,
              assurance: true,
              provider: true,
              identifierLast4: true,
              failureCode: true,
              initiatedAt: true,
              verifiedAt: true,
              expiresAt: true,
              createdAt: true,
            },
          },
        },
      },
      booking: {
        select: {
          id: true,
          status: true,
          source: true,
          plannedCheckIn: true,
          expectedCheckoutDate: true,
          createdAt: true,
          roomType: { select: { name: true, sharingCapacity: true } },
          bed: { select: { bedCode: true, room: { select: { name: true } } } },
        },
      },
      bedAssignments: {
        where: { endsOn: null },
        orderBy: { startsOn: "desc" },
        take: 1,
        select: {
          startsOn: true,
          bed: {
            select: {
              bedCode: true,
              rentOverridePaise: true,
              room: {
                select: {
                  name: true,
                  monthlyRentPaise: true,
                  depositPaise: true,
                  roomType: {
                    select: {
                      name: true,
                      sharingCapacity: true,
                      monthlyRentPaise: true,
                      depositPaise: true,
                    },
                  },
                  floor: {
                    select: {
                      name: true,
                      number: true,
                      building: { select: { name: true } },
                    },
                  },
                  amenities: {
                    select: {
                      amenity: { select: { name: true, category: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
      rentTerms: {
        orderBy: { effectiveFrom: "desc" },
        take: 1,
        select: {
          monthlyRentPaise: true,
          currency: true,
          effectiveFrom: true,
          effectiveUntil: true,
        },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
});

export async function getTenantAgreedTerms() {
  const { tenantId, id } = await scope();
  const stay = await getDb().tenancy.findFirst({
    where: { id, tenantId },
    select: {
      registration: {
        select: {
          acceptedTerms: true,
          acceptedRevision: true,
          acceptedAt: true,
        },
      },
    },
  });
  return stay?.registration ?? null;
}

export async function getTenantFinance() {
  const { tenantId, id: tenancyId, propertyId } = await scope();
  const db = getDb();
  const account = await db.billingAccount.findUnique({
    where: { tenantId },
    select: { id: true },
  });
  const responsibilities = await db.tenancyBillingResponsibility.findMany({
    where: {
      tenancyId,
      validFrom: { lte: new Date() },
      OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
    },
    orderBy: { monthlyAmountPaise: "desc" },
    select: {
      monthlyAmountPaise: true,
      validFrom: true,
      validUntil: true,
      billingAccount: {
        select: {
          tenantId: true,
          corporateAccount: { select: { legalName: true } },
        },
      },
    },
  });
  const invoices = account
    ? await db.invoice.findMany({
        where: { tenancyId, billingAccountId: account.id },
        orderBy: [{ issueDate: "desc" }, { id: "desc" }],
        select: {
          id: true,
          invoiceNumber: true,
          type: true,
          periodStart: true,
          periodEnd: true,
          issueDate: true,
          dueDate: true,
          totalPaise: true,
          state: true,
          balance: true,
        },
      })
    : [];
  const payments = account
    ? await db.payment.findMany({
        where: {
          OR: [
            {
              allocations: {
                some: { invoice: { tenancyId, billingAccountId: account.id } },
              },
            },
            {
              // Gateway payments can include unapplied funds. Read the ledger
              // directly so rent history also works before checkout is installed.
              propertyId,
              source: "RAZORPAY",
              payerBillingAccountId: account.id,
            },
          ],
        },
        orderBy: [{ paymentDate: "desc" }, { id: "desc" }],
        select: {
          id: true,
          receiptNumber: true,
          paymentDate: true,
          amountPaise: true,
          source: true,
          method: true,
          reference: true,
          state: true,
          payerBillingAccountId: true,
          payer: { select: { tenantId: true, corporateAccountId: true } },
          allocations: {
            where: { invoice: { tenancyId, billingAccountId: account.id } },
            select: {
              id: true,
              amountPaise: true,
              reversedAt: true,
              invoice: {
                select: { id: true, invoiceNumber: true, type: true },
              },
            },
          },
        },
      })
    : [];
  const deposits = account
    ? await db.paymentAllocation.findMany({
        where: {
          invoice: {
            tenancyId,
            billingAccountId: account.id,
            type: "SECURITY_DEPOSIT",
          },
          payment: { state: "CONFIRMED" },
          reversedAt: null,
        },
        select: {
          amountPaise: true,
          payment: {
            select: {
              payer: { select: { tenantId: true, corporateAccountId: true } },
            },
          },
          depositMovements: { select: { amountPaise: true, kind: true } },
        },
      })
    : [];
  const tenantResponsibilityPaise = responsibilities
    .filter((row) => row.billingAccount.tenantId === tenantId)
    .reduce((sum, row) => sum + row.monthlyAmountPaise, 0n);
  const companyResponsibilityPaise = responsibilities
    .filter((row) => row.billingAccount.tenantId !== tenantId)
    .reduce((sum, row) => sum + row.monthlyAmountPaise, 0n);
  const outstandingPaise = invoices
    .filter((invoice) => invoice.state === "ISSUED")
    .reduce(
      (sum, invoice) => sum + (invoice.balance?.outstandingPaise ?? 0n),
      0n,
    );
  const nextDueDate =
    invoices
      .filter(
        (invoice) =>
          invoice.state === "ISSUED" &&
          (invoice.balance?.outstandingPaise ?? 0n) > 0n,
      )
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0]?.dueDate ??
    null;
  const depositHeldPaise = deposits.reduce(
    (sum, deposit) =>
      sum +
      deposit.amountPaise -
      deposit.depositMovements.reduce(
        (m, movement) => m + movement.amountPaise,
        0n,
      ),
    0n,
  );
  return {
    accountId: account?.id ?? null,
    responsibilities,
    invoices,
    payments: payments.map(({ source, amountPaise, ...payment }) => ({
      ...payment,
      online: source === "RAZORPAY" && payment.payer.tenantId === tenantId,
      displayAmountPaise:
        source === "RAZORPAY" && payment.payer.tenantId === tenantId
          ? amountPaise
          : payment.allocations.reduce(
              (sum, allocation) => sum + allocation.amountPaise,
              0n,
            ),
      reference: payment.payer.tenantId === tenantId ? payment.reference : null,
      payerLabel:
        payment.payer.tenantId === tenantId
          ? "You"
          : "Company / third-party payer",
    })),
    deposits,
    summary: {
      tenantResponsibilityPaise,
      companyResponsibilityPaise,
      outstandingPaise,
      nextDueDate,
      depositHeldPaise,
    },
  };
}

export async function getTenantInvoice(id: string) {
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const { tenantId, id: tenancyId } = await scope();
  const row = await getDb().invoice.findFirst({
    where: { id, tenancyId, billingAccount: { tenantId } },
    select: {
      id: true,
      invoiceNumber: true,
      type: true,
      periodStart: true,
      periodEnd: true,
      issueDate: true,
      dueDate: true,
      totalPaise: true,
      state: true,
      balance: true,
      property: {
        select: {
          id: true,
          name: true,
          ownershipType: true,
          isDevelopmentFixture: true,
        },
      },
      lines: {
        select: {
          id: true,
          description: true,
          quantity: true,
          unitAmountPaise: true,
          totalPaise: true,
        },
      },
      allocations: {
        select: {
          id: true,
          amountPaise: true,
          reversedAt: true,
          payment: {
            select: {
              id: true,
              receiptNumber: true,
              paymentDate: true,
              state: true,
            },
          },
        },
      },
      adjustments: {
        select: { id: true, amountPaise: true, category: true, reason: true },
      },
    },
  });
  if (!row) throw new AccessError(404);
  return row;
}

export async function getTenantReceipt(id: string) {
  if (!z.uuid().safeParse(id).success) throw new AccessError(404);
  const { tenantId, id: tenancyId, propertyId } = await scope();
  const row = await getDb().payment.findFirst({
    where: {
      id,
      OR: [
        {
          allocations: {
            some: { invoice: { tenancyId, billingAccount: { tenantId } } },
          },
        },
        {
          propertyId,
          source: "RAZORPAY",
          payer: { tenantId },
        },
      ],
    },
    select: {
      id: true,
      receiptNumber: true,
      paymentDate: true,
      amountPaise: true,
      source: true,
      method: true,
      reference: true,
      state: true,
      payer: { select: { tenantId: true, corporateAccountId: true } },
      property: { select: { name: true, isDevelopmentFixture: true } },
      allocations: {
        where: { invoice: { tenancyId, billingAccount: { tenantId } } },
        select: {
          id: true,
          amountPaise: true,
          reversedAt: true,
          invoice: {
            select: {
              id: true,
              invoiceNumber: true,
              type: true,
              periodStart: true,
            },
          },
          depositMovements: {
            select: {
              id: true,
              kind: true,
              amountPaise: true,
              date: true,
              reason: true,
            },
          },
        },
      },
    },
  });
  if (!row) throw new AccessError(404);
  const { source, amountPaise, ...receipt } = row;
  const online = source === "RAZORPAY" && receipt.payer.tenantId === tenantId;
  return {
    ...receipt,
    online,
    authorizedAmountPaise: online
      ? amountPaise
      : row.allocations.reduce(
          (sum, allocation) => sum + allocation.amountPaise,
          0n,
        ),
    reference: row.payer.tenantId === tenantId ? row.reference : null,
    payerLabel:
      row.payer.tenantId === tenantId ? "You" : "Company / third-party payer",
  };
}

export async function getTenantDocuments() {
  const { tenantId, id: tenancyId } = await scope();
  return getDb().document.findMany({
    where: {
      OR: [
        {
          tenancyId,
          category: {
            in: ["TENANT_IDENTITY", "TENANT_EMPLOYMENT", "TENANCY_AGREEMENT"],
          },
        },
        {
          request: { tenancy: { tenantId } },
          category: {
            in: [
              "MAINTENANCE_ATTACHMENT",
              "COMPLAINT_ATTACHMENT",
              "REQUEST_ATTACHMENT",
            ],
          },
        },
      ],
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      filename: true,
      mediaType: true,
      size: true,
      category: true,
      status: true,
      scanProvider: true,
      createdAt: true,
      requestId: true,
    },
  });
}

export async function getLeavingNotices() {
  const { tenantId } = await requireTenant();
  return getDb().leavingNotice.findMany({
    where: { tenancy: { tenantId } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      type: true,
      intendedLeavingDate: true,
      expectedCheckoutDate: true,
      reason: true,
      notes: true,
      status: true,
      createdAt: true,
      events: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          note: true,
          actorType: true,
          createdAt: true,
        },
      },
    },
  });
}
