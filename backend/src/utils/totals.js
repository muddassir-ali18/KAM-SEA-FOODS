export function calcTotals(items) {
  const subtotal = items.reduce((sum, i) => sum + i.qty * i.price, 0);
  const tax = items.reduce((sum, i) => sum + (i.tax || 0) * i.qty, 0);
  const total = subtotal + tax;
  return { subtotal, tax, total, paid: 0, balance: total };
}

