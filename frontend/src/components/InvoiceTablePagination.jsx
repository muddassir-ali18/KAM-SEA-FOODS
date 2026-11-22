export default function InvoiceTablePagination({ meta, onPageChange, disabled = false }) {
  if (!meta || meta.totalPages <= 1) return null;

  const { page, totalPages, total, limit, hasPreviousPage, hasNextPage } = meta;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        padding: '1rem 1.25rem',
        borderTop: '1px solid rgba(226, 232, 240, 0.1)',
        color: '#94a3b8',
        fontSize: '0.875rem'
      }}
    >
      <span>
        Showing {from}–{to} of {total}
        {meta.clientFiltered ? ' (filtered)' : ''}
      </span>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <button
          type="button"
          className="btn secondary"
          disabled={disabled || !hasPreviousPage}
          onClick={() => onPageChange(page - 1)}
          style={{ padding: '0.4rem 0.85rem', opacity: hasPreviousPage && !disabled ? 1 : 0.5 }}
        >
          Previous
        </button>
        <span style={{ color: '#cbd5e1', minWidth: '5rem', textAlign: 'center' }}>
          Page {page} / {totalPages}
        </span>
        <button
          type="button"
          className="btn secondary"
          disabled={disabled || !hasNextPage}
          onClick={() => onPageChange(page + 1)}
          style={{ padding: '0.4rem 0.85rem', opacity: hasNextPage && !disabled ? 1 : 0.5 }}
        >
          Next
        </button>
      </div>
    </div>
  );
}