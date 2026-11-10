/** Round to nearest 0/5 rupee in ones place (223→220, 226→225, 227→230). */
export function roundBillAmount(rawAmount) {
  const n = Math.round(Number(rawAmount) || 0);
  const ones = n % 10;
  const base = n - ones;
  let billAmount = n;
  if (ones <= 4) billAmount = base;
  else if (ones <= 6) billAmount = base + 5;
  else billAmount = base + 10;
  const roundOff = billAmount - (Number(rawAmount) || 0);
  return { billAmount, roundOff };
}

export function computeInvoiceTotals({
  subtotal = 0,
  expense = 0,
  previousBalance = 0,
  paid = 0
}) {
  const expenseAmount = Number(expense) || 0;
  const billRaw = Math.max(Number(subtotal) - expenseAmount, 0);
  const { billAmount, roundOff } = roundBillAmount(billRaw);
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
