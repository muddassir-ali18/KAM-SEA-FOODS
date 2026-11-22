export function filterPendingSalesInvoices(allInvoices = []) {
  const pending = (allInvoices || []).filter(
    (inv) =>
      !inv.isFinalized &&
      (inv.status === 'draft' || (inv.status !== 'draft' && (inv.totals?.balance || 0) > 0))
  );
  pending.sort((a, b) => {
    const dateA = new Date(a.updatedAt || a.createdAt || 0);
    const dateB = new Date(b.updatedAt || b.createdAt || 0);
    if (dateB.getTime() !== dateA.getTime()) {
      return dateB.getTime() - dateA.getTime();
    }
    const billNumA = parseInt(a.billNumber || '0', 10);
    const billNumB = parseInt(b.billNumber || '0', 10);
    return billNumB - billNumA;
  });
  return pending;
}

export function filterCashSalesInvoices(allInvoices = []) {
  return (allInvoices || []).filter((inv) => !inv.customerId || inv.customerId === null);
}

export function filterCustomerSalesInvoices(allInvoices = []) {
  return (allInvoices || []).filter((inv) => inv.customerId);
}