import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { INITIAL_PROPOSED_BATCHES } from '../services/mockErpService.js';

export default function SeafoodBatchesProposedPage() {
  return (
    <ErpShell
      breadcrumbs={[{ label: 'Inventory', to: '/stocks' }, { label: 'Seafood Batches' }]}
      headerRight={
        <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">
          Proposed Future Module
        </span>
      }
      showDefaultHeaderTools={false}
    >
      <div>
        <h1 className="font-headline text-headline-lg text-primary">Seafood Batch &amp; Lot Tracking</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Proposed addition: Trace every catch lot from supplier arrival through cold-room storage to customer sale.
        </p>
      </div>

      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Active Cold Batches</p>
          <p className="font-headline text-headline-lg text-primary tabular-nums mt-1">{INITIAL_PROPOSED_BATCHES.length} Lots</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Expiring Within 24h</p>
          <p className="font-headline text-headline-lg text-warning tabular-nums mt-1">
            {INITIAL_PROPOSED_BATCHES.filter((b) => b.expiryHours <= 24).length} Lots
          </p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Cold Room Avg Temp</p>
          <p className="font-headline text-headline-lg text-secondary tabular-nums mt-1">-1.8°C</p>
        </article>
      </section>

      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Lot #</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Seafood &amp; Grade</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Supplier</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Arrival</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Remaining Weight</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Storage Temp</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Freshness</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {INITIAL_PROPOSED_BATCHES.map((b) => (
                <tr key={b.lotId} className="hover:bg-surface-container-low/50">
                  <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">{b.lotId}</td>
                  <td className="px-gutter-md py-3.5">
                    <p className="font-body text-body-md font-medium">{b.product}</p>
                    <p className="font-body text-body-sm text-on-surface-variant">{b.grade}</p>
                  </td>
                  <td className="px-gutter-md py-3.5 font-body text-body-md">{b.supplier}</td>
                  <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">{b.catchDate}</td>
                  <td className="px-gutter-md py-3.5 font-mono text-mono-md tabular-nums">{b.remainingKg.toFixed(2)} kg</td>
                  <td className="px-gutter-md py-3.5 font-body text-body-sm">{b.tempC}</td>
                  <td className="px-gutter-md py-3.5">
                    <StatusBadge variant={b.expiryHours <= 24 ? 'warning' : 'success'}>
                      {b.expiryHours <= 24 ? `DISPATCH TODAY (${b.expiryHours}h)` : `FRESH (${b.expiryHours}h)`}
                    </StatusBadge>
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
