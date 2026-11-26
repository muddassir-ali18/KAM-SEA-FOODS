import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { invalidateInvoiceCaches } from '../api/resourceCache.js';
import InvoiceTablePagination from './InvoiceTablePagination.jsx';
import { TableSkeleton } from './LoadingSkeletons.jsx';
import { useServerInvoiceList } from '../hooks/useServerInvoiceList.js';
import { invoiceGrandTotal } from '../utils/displayTotals.js';

const cardStyle = {
  background:
    'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
  border: '1px solid rgba(226, 232, 240, 0.1)',
  borderRadius: '16px',
  padding: '1.5rem',
  boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)'
};

export default function SalesEntriesTable({
  title = 'Sales Entries',
  invoiceLinkPrefix = '/accountant/invoices',
  onEdit,
  showEditActions = true
}) {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const pageSize = 50;
  const listBaseQuery = useMemo(() => ({ customerType: 'credit' }), []);
  const {
    invoices: pagedInvoices,
    meta: listMeta,
    loading: listLoading,
    reload: reloadList
  } = useServerInvoiceList({
    baseQuery: listBaseQuery,
    page,
    limit: pageSize,
    searchTerm
  });

  const currency = (amount = 0) =>
    Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);

  const handleDelete = async (id) => {
    if (!confirm('Delete this sales entry?')) return;
    try {
      await api.delete(`/invoices/${id}`);
      invalidateInvoiceCaches();
      reloadList();
    } catch (err) {
      alert(err.response?.data?.message || 'Delete failed');
    }
  };

  return (
    <div style={cardStyle}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#f8fafc' }}>{title}</h2>
        <input
          type="text"
          placeholder="Search by customer, bill no..."
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(1);
          }}
          style={{
            maxWidth: '320px',
            width: '100%',
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            background: 'rgba(255, 255, 255, 0.06)',
            border: '1px solid rgba(226, 232, 240, 0.12)',
            color: '#e2e8f0'
          }}
        />
      </div>
      {listLoading ? (
        <TableSkeleton rows={6} />
      ) : (listMeta?.total ?? 0) === 0 ? (
        <p style={{ color: '#94a3b8', margin: 0 }}>No sales entries found.</p>
      ) : (
        <div className="table-scroll-fit">
          <table className="table table-fit">
            <thead>
              <tr>
                <th>Bill No</th>
                <th>Customer</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Grand Total</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedInvoices.map((inv) => (
                <tr
                  key={inv._id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`${invoiceLinkPrefix}/${inv._id}`)}
                >
                  <td>{inv.billNumber || `#${inv._id.slice(-6)}`}</td>
                  <td>{inv.customerId?.name || '—'}</td>
                  <td>
                    {inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString('en-IN') : '—'}
                  </td>
                  <td style={{ textAlign: 'right' }}>{currency(invoiceGrandTotal(inv))}</td>
                  <td>{inv.status || 'draft'}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => navigate(`${invoiceLinkPrefix}/${inv._id}`)}
                      >
                        View
                      </button>
                      {showEditActions && !inv.isFinalized && onEdit && (
                        <button type="button" className="btn secondary" onClick={() => onEdit(inv._id)}>
                          Edit
                        </button>
                      )}
                      {showEditActions && (
                        <button
                          type="button"
                          className="btn secondary"
                          onClick={() => handleDelete(inv._id)}
                          style={{ color: '#fca5a5' }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!listLoading && <InvoiceTablePagination meta={listMeta} onPageChange={setPage} />}
    </div>
  );
}