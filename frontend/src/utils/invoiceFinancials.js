/** Round today's bill (subtotal − expense) to nearest rupee. */
export function computeInvoiceTotals({
  subtotal = 0,
  expense = 0,
  previousBalance = 0,
  paid = 0
}) {
  const expenseAmount = Number(expense) || 0;
  const billRaw = Math.max(Number(subtotal) - expenseAmount, 0);
  const billAmount = Math.round(billRaw);
  const roundOff = billAmount - billRaw;
  const prev = Number(previousBalance) || 0;
  const grandTotal = billAmount + prev;
  const paidAmount = Number(paid) || 0;
  const balanceDue = Math.max(grandTotal - paidAmount, 0);

  return {
    subtotal: Number(subtotal) || 0,
    total: Number(subtotal) || 0,
    expense: expenseAmount,
    billAmount,
    roundOff,
    balance: billAmount,
    previousBalance: prev,
    grandTotal,
    paid: paidAmount,
    totalBalance: balanceDue
  };
}
