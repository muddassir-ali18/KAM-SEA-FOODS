import { roundBillAmount } from './invoiceFinancials.js';

/** Purchase bill: subtotal - expense (rounded) + supplier previous balance. */
export function computePurchaseTotals({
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
  const totalBalance = Math.max(grandTotal - paidAmount, 0);

  return {
    subtotal: Number(subtotal) || 0,
    expense: expenseAmount,
    balance: billAmount,
    billAmount,
    roundOff,
    previousBalance: prev,
    grandTotal,
    paid: paidAmount,
    totalBalance,
    total: billAmount
  };
}