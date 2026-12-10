# Cash Invoice Historical Compatibility (C4-D-003 / C4-E)

## Accepted C4-C facts (unchanged by C4-E)

- **47** cash invoices (`customerId` null) with stored `totals.paid` > 0.
- **₹1,02,045** aggregate stored paid.
- **0** `Payment` and **0** linked `Collection` rows supporting canonical B1 recompute.
- Finance remediation **deferred** — see `c4c-finance-owner-approval-sheet.md`.

## C4-E technical scope

| Action | Status |
|--------|--------|
| Rewrite `totals.paid` / balance on historical invoices | **Not done** |
| Backfill `Payment` records | **Not done** |
| Create artificial receipts / ReceiptIdentity rows | **Not done** |
| Change cash POST API to match finance Decision A/B/C | **Deferred** (finance approval) |

## Current code behavior (preserved)

- **Customer invoices:** POST ignores body `paid`; paid is receipt-driven (B3).
- **Cash invoices:** POST still accepts `paid` and may set `totals.paid` without a `Payment` row (`invoices.js`). This matches historical data shape and remains until finance selects Option A/B/C.

## Guards (verified — do not weaken without approval)

| Guard | Purpose |
|-------|---------|
| `HistoricalCashInvoicePaymentBlockedError` | Blocks new Payment on cash invoice with unexplained stored paid |
| B1.2 unexplained paid mutation | 409 on invoice/receipt mutations that would change historical paid without receipts |
| B4 invoice delete | 409 when Payment or Collection references invoice |

Integration coverage: `invoiceUnexplainedPaid.integration.test.js`, `invoicePayments.integration.test.js`.

## Finance decisions still required

From approval sheet **Decision A**:

- Option A — Documented cash-sale waiver (no Payment rows).
- Option B — Correct as unpaid (separate migration CR).
- Option C — Evidence-backed Payment backfill (separate migration CR).

**No production or historical data change until signed.**

## New cash sales (interim technical note)

Until product/finance alignment, new cash sales via the UI may continue the same pattern (paid on invoice, no Payment). Operators should be aware canonical B1 reporting and C4-C reconciliation will flag absent receipt rows.

Recommended future direction (post-approval): cash sale → `POST .../payments` with cash method, or waiver documented in ERP policy.