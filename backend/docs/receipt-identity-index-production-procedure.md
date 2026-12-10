# ReceiptIdentity — Production Unique Index Procedure (B5 / C4-E)

**Index declaration (code only — not proof of production presence):**

| Field | Value |
|-------|--------|
| Collection | `receiptidentities` |
| Key | `{ reference: 1 }` |
| Name | `receipt_reference_unique` |
| Unique | `true` |

Source: `backend/src/models/ReceiptIdentity.js`

**Do not run `syncIndexes()` on production.** Use explicit ops steps below.

---

## 1. Preflight (read-only)

```bash
cd backend
export MONGO_URI='<authorized read-only URI for billing>'
node scripts/receipt-identity-index-preflight.js \
  --json-out ./reports/receipt-identity-preflight.json
```

| Exit | Meaning |
|------|---------|
| 0 | `SAFE_FOR_INDEX` |
| 3 | `REVIEW_REQUIRED` — resolve registry integrity before index |
| 2 | `UNSAFE_FOR_INDEX` — duplicate `reference` rows exist; **stop** |

Also run `node scripts/inspect-cross-channel-receipts.js` for historical cross-channel strings (business review, not always index blockers).

---

## 2. Atlas backup / PITR verification (before createIndex)

**Read-only ops checks** (Atlas UI or authorized API). Do not skip for staging or production.

| Check | Action |
|-------|--------|
| Continuous backup / Cloud Backup | Confirm enabled on the cluster hosting `billing` |
| PITR window | Note restore window (e.g. 24h / 7d per tier) in change ticket |
| Recent snapshot | Confirm latest snapshot completed successfully before index build |
| Target database | Confirm URI database name is **staging** (e.g. `billing_staging`) or approved prod — never accidental cross-env |

If backup is disabled or snapshots are failing, **stop** — do not run `createIndex` until backup policy is fixed.

**Rollback limitation:** Dropping an index does not restore data deleted in a mistaken remediation; PITR is the recovery path for catastrophic mistakes.

---

## 3. Create index (authorized ops only)

Only when preflight is **SAFE** or owner accepts a **REVIEW** remediation plan:

```javascript
// mongosh — billing database, authorized write user
db.receiptidentities.createIndex(
  { reference: 1 },
  { unique: true, name: 'receipt_reference_unique' }
);
```

Verify:

```javascript
db.receiptidentities.getIndexes().find((i) => i.name === 'receipt_reference_unique');
```

**Prerequisites:**

- MongoDB replica set (same as `COLLECTION_USE_TRANSACTIONS`).
- No duplicate `reference` values in `receiptidentities`.

---

## 4. Duplicate-key handling

If `createIndex` fails with **E11000 duplicate key**:

1. **Stop** — do not drop conflicting documents automatically.
2. Query duplicates (read-only):

```javascript
db.receiptidentities.aggregate([
  { $group: { _id: '$reference', count: { $sum: 1 }, ids: { $push: '$_id' } } },
  { $match: { count: { $gt: 1 } } }
]);
```

3. Resolve under finance/ops approval (separate CR). Re-run preflight.

At runtime, duplicate claims return **HTTP 409** via `ReceiptReferenceConflictError` when the index exists.

---

## 5. Rollback

1. Deploy backend that does not require registry (only if no production `receiptReference` usage).
2. Drop index (ops CR):

```javascript
db.receiptidentities.dropIndex('receipt_reference_unique');
```

3. **Do not** bulk-delete `receiptidentities` or Payment/Collection rows without a remediation plan.

Rollback does not revert historical invoice paid amounts.

---

## 6. Application coupling

- Enable `COLLECTION_USE_TRANSACTIONS=true` and `COLLECTION_REQUIRE_TRANSACTIONS=true` **before** or **with** index go-live.
- Server sets `autoIndex: false` on connect (`server.js`) — index must exist via ops step above.
- Identity rows are created only when clients send `receiptReference` (no historical backfill).

---

## 7. C4-E / C4-G scope note

This document is **procedure only**. C4-E did **not** create or modify any live index.