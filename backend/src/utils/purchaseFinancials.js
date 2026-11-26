import { roundBillAmount } from './invoiceFinancials.js';

export function buildPurchaseTotals({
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
  const balance = Math.max(grandTotal - paidAmount, 0);

  return {
    subtotal: Number(subtotal) || 0,
    expense: expenseAmount,
    total: billAmount,
    billAmount,
    roundOff,
    grandTotal,
    paid: paidAmount,
    balance
  };
}