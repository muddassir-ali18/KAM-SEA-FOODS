/** Net amount applied to customer balance (amount − discount). */
export function collectionAppliedAmount(entry) {
  const amount = Number(entry?.amount) || 0;
  const discount = Number(entry?.discount) || 0;
  return Math.max(amount - discount, 0);
}