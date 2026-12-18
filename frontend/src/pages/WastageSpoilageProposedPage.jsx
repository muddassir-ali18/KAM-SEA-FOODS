import { useState } from 'react';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { addProposedWastageLog, getProposedWastageLogs } from '../services/mockErpService.js';
import { formatINR } from '../utils/formatters.js';

export default function WastageSpoilageProposedPage() {
  const { showToast } = useToast();
  const [logs, setLogs] = useState(() => getProposedWastageLogs());
  const [form, setForm] = useState({
    lot: 'LOT-261214-TP2',
    product: 'Tiger Prawns (Jhinga 16/20)',
    qtyKg: '1.25',
    cause: 'Ice-melt shrinkage',
    estLoss: '900.00',
    unit: 'Cold Room 01'
  });

  const handleLog = (e) => {
    e.preventDefault();
    const qty = Number(form.qtyKg) || 0;
    const estLoss = Number(form.estLoss) || 0;
    const next = addProposedWastageLog({
      lot: form.lot,
      product: form.product,
      qtyKg: qty,
      cause: form.cause,
      unit: form.unit,
      estLoss
    });
    setLogs(next);
    showToast(`Logged ${qty} kg wastage entry locally`);
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Inventory', to: '/stocks' }, { label: 'Wastage & Spoilage' }]}
      headerRight={
        <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">
          Proposed Future Module
        </span>
      }
      showDefaultHeaderTools={false}
    >
      <div>
        <h1 className="font-headline text-headline-lg text-primary">Wastage &amp; Spoilage Log</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Proposed addition: Record seafood trim loss, ice-melt shrinkage, and spoilage by batch.
        </p>
      </div>

      <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm">
        <h2 className="font-headline text-title-lg text-primary mb-gutter-md">Record Wastage Entry</h2>
        <form onSubmit={handleLog} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-end">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface">Batch / Lot #</span>
            <select
              value={form.lot}
              onChange={(e) => {
                const v = e.target.value;
                setForm((f) => ({
                  ...f,
                  lot: v,
                  product: v.includes('TP2') ? 'Tiger Prawns (Jhinga 16/20)' : 'King Fish (Vanjaram)'
                }));
              }}
              className="rounded border border-outline-variant px-3 py-2 text-body-md"
            >
              <option value="LOT-261214-TP2">LOT-261214-TP2 (Tiger Prawns)</option>
              <option value="LOT-261214-VF1">LOT-261214-VF1 (King Fish)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface">Weight Lost (kg)</span>
            <input
              type="number"
              step="0.05"
              required
              value={form.qtyKg}
              onChange={(e) => setForm((f) => ({ ...f, qtyKg: e.target.value }))}
              className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono tabular-nums"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface">Reason</span>
            <select
              value={form.cause}
              onChange={(e) => setForm((f) => ({ ...f, cause: e.target.value }))}
              className="rounded border border-outline-variant px-3 py-2 text-body-md"
            >
              <option>Ice-melt shrinkage</option>
              <option>Cleaning / Trim loss</option>
              <option>Spoilage</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface">Estimated Cost Loss (₹)</span>
            <input
              type="number"
              value={form.estLoss}
              onChange={(e) => setForm((f) => ({ ...f, estLoss: e.target.value }))}
              className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono tabular-nums"
            />
          </label>
          <button
            type="submit"
            className="px-4 py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
          >
            Log Wastage
          </button>
        </form>
      </section>

      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Date</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Lot #</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Product</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Reason</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Weight Lost</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Value Impact</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {logs.map((row) => (
                <tr key={row.id} className="hover:bg-surface-container-low/50">
                  <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">{row.date}</td>
                  <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">{row.lot}</td>
                  <td className="px-gutter-md py-3.5 font-body text-body-md font-medium">{row.product}</td>
                  <td className="px-gutter-md py-3.5 font-body text-body-md">{row.cause}</td>
                  <td className="px-gutter-md py-3.5 font-mono text-mono-md text-right tabular-nums">
                    {Number(row.qtyKg || 0).toFixed(2)} kg
                  </td>
                  <td className="px-gutter-md py-3.5 font-body text-body-md text-error text-right tabular-nums">
                    {formatINR(row.estLoss || 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </ErpShell>
  );
}
