/** Grand total for list columns (includes previous balance when stored). */
export function invoiceGrandTotal(inv) {
  if (!inv?.totals) return 0;
  if (inv.totals.grandTotal != null) return Number(inv.totals.grandTotal) || 0;
  return Number(inv.totals.total) || 0;
}

export function purchaseGrandTotal(p) {
  const t = p?.totals;
  if (!t) return 0;
  const sub = Number(t.subtotal) || 0;
  const exp = Number(t.expense) || 0;
  const prev = Number(p.previousBalance) || 0;
  const bill = Number(t.billAmount);
  if (bill != null && !Number.isNaN(bill)) {
    return bill + prev;
  }
  if (t.grandTotal != null) return Number(t.grandTotal) || 0;
  return Math.max(sub - exp, 0) + prev;
}