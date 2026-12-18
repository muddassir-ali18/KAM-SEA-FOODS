import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { INITIAL_PROPOSED_ORDERS } from '../services/mockErpService.js';

export default function OrdersDeliveriesProposedPage() {
  return (
    <ErpShell
      breadcrumbs={[{ label: 'Operations' }, { label: 'Orders & Deliveries' }]}
      headerRight={
        <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">
          Proposed Future Module
        </span>
      }
      showDefaultHeaderTools={false}
    >
      <div>
        <h1 className="font-headline text-headline-lg text-primary">Wholesale Orders &amp; Deliveries</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Proposed addition: Coordinate morning ice-box packing, van dispatch, and customer delivery confirmation.
        </p>
      </div>

      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Order ID</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Customer</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Crates &amp; Window</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Vehicle / Driver</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {INITIAL_PROPOSED_ORDERS.map((ord) => (
                <tr key={ord.id} className="hover:bg-surface-container-low/50">
                  <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">{ord.id}</td>
                  <td className="px-gutter-md py-3.5 font-body text-body-md font-medium">{ord.customer}</td>
                  <td className="px-gutter-md py-3.5 font-body text-body-sm">
                    {ord.crates} Ice Crates • {ord.window}
                  </td>
                  <td className="px-gutter-md py-3.5 font-body text-body-sm">{ord.vehicle}</td>
                  <td className="px-gutter-md py-3.5">
                    <StatusBadge status={ord.status}>{ord.status.toUpperCase()}</StatusBadge>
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
