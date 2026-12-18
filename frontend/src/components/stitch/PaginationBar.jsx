export function PaginationBar({
  page = 1,
  totalPages = 1,
  totalItems = 0,
  pageSize = 25,
  onPageChange,
  itemLabel = 'records'
}) {
  const safeTotal = Math.max(1, totalPages);
  const start = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  const visiblePages = [];
  const startPage = Math.max(1, page - 2);
  const endPage = Math.min(safeTotal, page + 2);
  for (let p = startPage; p <= endPage; p++) {
    visiblePages.push(p);
  }

  return (
    <div className="px-gutter-md py-3 border-t border-outline-variant bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant tabular-nums">
        Showing {start}–{end} of {totalItems} {itemLabel}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low disabled:opacity-45 disabled:cursor-not-allowed font-label text-label-md transition-colors duration-state-change"
        >
          Previous
        </button>
        {visiblePages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            aria-current={p === page ? 'page' : undefined}
            className={`px-3 py-1.5 rounded font-label text-label-md transition-colors duration-state-change tabular-nums ${
              p === page
                ? 'bg-primary text-on-primary'
                : 'border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low'
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          disabled={page >= safeTotal}
          onClick={() => onPageChange(page + 1)}
          className="px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low disabled:opacity-45 disabled:cursor-not-allowed font-label text-label-md transition-colors duration-state-change"
        >
          Next
        </button>
      </div>
    </div>
  );
}
