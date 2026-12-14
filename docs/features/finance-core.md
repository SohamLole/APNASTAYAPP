# Property Admin finance core

This phase adds a property-scoped financial ledger to the existing operations app. The single Property Admin assignment remains the authority for every finance read and command. It is an operational accounting foundation, with explicit cash and liability treatment; it does not claim statutory accounts, tax compliance or investment returns.

## Architecture and integrity

The existing `BillingAccount` and `TenancyBillingResponsibility` models remain authoritative. `Invoice`, `InvoiceLineItem`, `Payment`, `PaymentAllocation`, `InvoiceAdjustment`, `DepositMovement`, `Expense`, `Bill`, `StaffPayee` and `SalaryObligation` now persist the financial history. The old billing contract module exports the generated persistence types.

`finance.ts` authenticates and validates a command. The existing `adminTransaction` locks the assigned property and rechecks the live assignment, user status, verified email and internal role. `finance-posting.ts` performs the accounting operations. Its lower-level transaction helpers are server-only and also serve the guarded development seed. The HTTP entry point is `POST /api/admin/finance`: strict input schemas, same-origin enforcement, an 8 KiB body limit, rate limiting, safe errors and no-store responses. There is no client-selectable property.

Financial money is PostgreSQL `bigint` paise and JavaScript `bigint`. The accepted form range is positive INR 0.01 through 999,999,999.99; permitted zero deductions are explicit. Parsing rejects signs, scientific notation, excess decimals and non-finite inputs. INR display uses centralized `Intl` formatting. Proportional allocation uses largest remainders with deterministic account ordering. Percentage helpers require exactly 10,000 basis points; rent responsibility currently uses fixed paise amounts instead.

Every command has a property-scoped UUID retry key and a SHA-256 fingerprint of its normalized input. The command result commits in the same transaction as its records and audits. Identical retries return the original result; different input with the same committed key fails. Failed transactions consume neither payment records nor receipt references. Invoice and receipt counters are transactional, per property, year and document kind: `APS-{configured property code}-{INV|REC}-{year}-{sequence}`.

Database triggers serialize direct financial writes on the same property row. Checks, restrictive foreign keys, immutable-record triggers and deferred posting validation enforce exact line totals, positive amounts, date ordering, scoped relationships, account ownership, rent-term totals, allocation ceilings and linked outflow consistency. One active outflow per bill/salary has a partial unique index. Tests include concurrent service requests and direct PostgreSQL allocation attempts.

## Invoices, payments and corrections

Persisted invoice states are `DRAFT`, `ISSUED`, `VOID`. The read-only SQL `InvoiceBalance` view derives `PAID`, `PARTIALLY_PAID` and `OVERDUE` from issued totals, active allocations and credits. Overdue means a positive balance and a due date before today's property-local date; it takes precedence over partial-payment status. Drafts and voids do not contribute to rent billed.

Invoice outstanding = total − allocations from confirmed, unreversed payments and allocations − credits. Totals are never manually editable. A draft can be issued or voided. An invoice without allocation/adjustment history can be voided with a reason. An invoice with accounting history requires a credit or a separately issued replacement/additional charge. Even a reversed allocation is retained and prevents historical voiding. Credits are append-only; correcting an erroneous credit requires a separately documented debit invoice.

Manual methods are cash, bank transfer, manually recorded UPI, cheque and other. Records are confirmed by the admin's acknowledgement of receipt, with `ADMIN_RECORDED` source. This is not a provider-confirmed payment. Unused funds stay visible in `PaymentBalance` and the all-date unallocated-payment register. They are not revenue until allocated to an operating charge.

The responsible invoice account and actual payment payer are separate relationships. A company can pay multiple employee obligations with one receipt. Payment entry defaults to invoices owned by the payer; paying another account's obligation requires an explicit third-party confirmation. Both sides must belong to the assigned property. A receipt preserves every allocation, including reversals. Reversal excludes the original payment or allocation from current settlement calculations without deleting or zeroing its original amount.

Credits support discount, credit, write-off, correction and withholding. Withholding is disabled unless explicitly enabled in property finance configuration by a business-authorized operator. The application does not calculate tax or expose tax rates, registration numbers or fabricated legal details.

## Rent agreements and generation

`TenancyRentTerm` stores agreed rent in intervals `[effectiveFrom, effectiveUntil)`. The corresponding dated billing responsibilities must sum exactly to the term amount. Terms cannot overlap; responsibility changes must align with term boundaries. Existing terms and responsibilities can only be closed, not overwritten or deleted.

At check-in, an available agreed responsibility sum becomes the rent snapshot. For a tenant-paid stay without responsibilities, the existing hierarchy is bed rent override → room rent → room-type rent; a tenant billing account and exact responsibility are created atomically. A missing rate or unconfigured corporate agreement is left for explicit finance setup. It does not invent a rate or block the existing operations-only check-in flow. Existing stays without terms require review of the historical agreement before generation; migration does not silently backfill current listing prices.

Rent setup supports one responsible account or two fixed shares. An explicit rent revision starts on the first of a future month after the latest term. Already billed periods cannot be repriced. Closing the prior interval and creating the new agreement/responsibilities are one transaction.

Generation is controlled, without a scheduler. It covers actual stays intersecting the selected month, including checked-out stays whose actual dates intersect it. Expected checkout is not treated as an accomplished checkout. An agreed term and responsibility set must cover the occupied interval; missing coverage is reported as skipped. The supported generation window is the start of last year through next month, with a 2,000-stay transaction limit. A globally unique generation key identifies stay + month + rent + responsible account, including after void. Rerunning does not revive or duplicate voided obligations; corrections use an explicit charge.

Each property must choose its rule before generation:

- `FULL_MONTH`: any occupied portion incurs the full agreed monthly amount.
- `DAILY_PRORATION`: calendar days in the month; actual checkout is exclusive. Round the total half-up once to paise, then distribute it by exact responsibility using largest remainders.

Check-in and checkout on the same date have zero billable days under this checkout-exclusive rule. Generation reports that stay as skipped and continues with the other obligations.

Revisions within a month are intentionally unsupported. New generated invoices use the real issue date. Their due date is the configured monthly due day or today, whichever is later, so a newly generated arrears invoice is not assigned a fabricated historical issue date. Audit timestamps remain UTC; invoice and payment dates are date-only. Property timezone defaults to `Asia/Kolkata`.

## Deposits

A security-deposit invoice requests the liability; confirmed funding is the payment allocation. The allocation preserves the actual payer separately from the resident and responsible account. A deposit can have multiple payers through distinct allocations.

Held deposit = confirmed active deposit allocation − its documented refunds − its documented deductions. Refunds must name the original payer as recipient, cannot predate receipt, and cannot exceed held funds. The admin service supports audited refund/deduction records; the receipt displays these movements. Payments or allocations with deposit settlement history cannot be reversed through the ordinary correction flow.

Deposits, including their unpaid requests, are excluded from rent and ordinary income. Refunds reduce the liability rather than becoming operating expenses. A documented deduction realizes other income on its movement date. A full checkout settlement UI, reassignment of refund recipients, and general unallocated-credit refunds remain deferred to the later settlement workflow.

## Expenses, bills and salaries

Expenses are actual paid outflows, categorized by a structured category table. They include payee, payment method/date/reference, description, notes and actor. Ordinary entry cannot disguise salary as an anonymous expense. Corrections reverse the original expense; the admin records a new outflow with the correct details.

Bills represent unpaid vendor obligations. Due and overdue are date-derived; payment creates exactly one active linked expense of the same property, amount and category. Concurrent or repeated payment cannot create a second active outflow. Reversing the outflow reopens the bill; a subsequent payment keeps both histories. An unpaid bill can be voided. Recurring bills can later add source/template links, but no bills are generated without source data in this phase.

`StaffPayee` contains only name, role label and property. Salary obligations store one staff/month period, gross, documented deductions and exact net payable. Paying creates a linked `SALARY` expense. Salary data is served only through the Property Admin authorization boundary; full staff/HR management is deferred. A voided salary remains in its unique staff/month slot; an amended payroll/replacement workflow is a future extension rather than a silent rewrite.

Attachments are explicitly unavailable in the forms until secure document storage is ready. No public upload paths were added.

## Analytics and periods

URL filters support this month, last month, last three/six calendar months, this year through the current month, and an inclusive custom range of 1–366 days. Invalid custom input shows an error and the current month. Internally range ends are exclusive. Registers page at 30 rows. Form account/stay/staff options cap at 500 and allocation selection at 100 oldest outstanding invoices with search. The reconciliation register aggregates account credit across all dates and pages its results.

All calculations run in the server/repository layer, using the SQL balance views and bounded queries/aggregations. React renders trusted totals; only advisory form validation runs in the browser.

| Metric                        | Formula and timing                                                                                                |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Rent billed                   | Issued RENT invoice totals whose billing period begins in the selected range                                      |
| Rent collected                | Currently valid allocations to those rent invoices, as of now                                                     |
| Rent credits                  | Valid adjustments to those rent invoices, as of now                                                               |
| Outstanding rent              | Billed − collected − credits                                                                                      |
| Collection rate               | Collected ÷ billed, truncated to two percentage decimals; unavailable at zero billed                              |
| Rent receipts dated in period | Active rent allocations whose payment date is in the selected range, including arrears from other billing periods |
| Other income                  | Active allocations to additional/late/other charges by payment date, plus deposit deductions by movement date     |
| Operating expenses            | Unreversed paid expenses by payment date; includes bill and salary outflows once                                  |
| Net Operating Result          | Rent receipts dated in period + other income − operating expenses                                                 |
| Expense ratio                 | Paid operating expenses ÷ operating income; unavailable at zero income                                            |
| Deposits held                 | All currently funded deposits less refund/deduction movements                                                     |
| Unallocated credit            | All confirmed receipts less active allocations, across all dates                                                  |

The billing-period collection panel and receipt-date operating result deliberately state their timing. Corrections restate these current projections; closed accounting periods and historical “as-of” reports are not implemented. ROI is unavailable because an investment basis is not configured. No investment values or accounting-profit claims are invented. Per-bed income and average rent metrics are omitted because a denominator policy is not yet defined. Exact tables provide the useful data without introducing chart dependencies.

## Routes, mobile and privacy

The shell activates Rent & Payments, Expenses, and Bills & Salaries. The main dashboard retains occupancy, arrivals/departures and operations attention, and adds a compact finance panel with overdue rent, due bills and unallocated-credit links.

`/admin/payments` links to `/setup`, `/record`, `/charges`, `/unallocated`, `/invoices/[id]` and `/receipts/[id]`. Expenses and payables have dedicated list and creation routes. Invoice and receipt pages are print-friendly HTML and reauthorize access, including on direct ID navigation.

Finance DTOs select occupant name, stay/room/bed context and legitimate billing names. They do not select phone, email, identity verification records, identity numbers, emergency contacts, complaints or documents. A corporate account association grants no access to internal Admin finance or salaries. No new corporate/tenant portal APIs were added.

At mobile widths, invoice/expense/payable tables become labeled operational rows. Forms remain stacked and labeled. Status labels include text; semantic colors are shared. Native disclosure controls provide keyboard access, and mutation success/error text uses live regions. Print styles omit navigation and action forms. Manrope and the existing neutral/orange Admin styling remain in place.

## Development fixtures

The guarded seed extends development login `2 / 2` with tenant-paid, corporate-paid and split obligations, paid/partial/outstanding/overdue invoices, a company-funded deposit for a tenant responsibility, operating expenses, a utility bill, a named salary and unused payment credit. Every payment is fictional and admin recorded. The batch runs once and never resets accounting edits during reseeding.

The existing split fixture is retained: INR 8,000 agreed rent, corporate INR 4,800 and tenant INR 3,200. Mira has an explicit fictional INR 12,000 tenant agreement. A completed corporate stay has INR 15,000 rent and adds no active occupied bed to the existing operations fixtures.

On a clean current-month seed, billed rent is INR 35,000; collected rent INR 17,600; outstanding INR 17,400; other income INR 250; expenses INR 1,500.50; operating result INR 16,349.50; unallocated credit INR 600; held deposits INR 10,000. These are tested records, not hard-coded dashboard values.

## Audit and validation

Audits cover finance configuration, rent terms, invoice creation/issue/void, payment recording/confirmation/allocation/reversal, allocation reversal, credits, deposit funding/refund/deduction, expenses/corrections, bills/payment/void and staff/salary obligations/payment/void. Existing append-only audit protection and metadata allowlists remain in force. Free-text accounting reasons stay on their protected records, not in audit metadata.

See [finance-validation.md](../validation/finance-validation.md) for the requested completion matrix, executed checks and limitations. Finance migrations append to Prompt 1–4 migrations; they do not rewrite those phases or reset live data.
