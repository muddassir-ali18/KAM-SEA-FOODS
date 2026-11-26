export default function DashboardInvoiceSearch({
  value,
  onChange,
  placeholder = 'Search by customer or invoice ID...'
}) {
  return (
    <div
      style={{
        display: 'flex',
        gap: '1rem',
        marginBottom: '1.5rem',
        flexWrap: 'wrap',
        alignItems: 'center',
        width: '100%'
      }}
    >
      <div style={{ position: 'relative', flex: '1', minWidth: '250px' }}>
        <input
          type="text"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: '100%',
            padding: '0.875rem 1rem 0.875rem 3rem',
            paddingRight: value ? '3rem' : '1rem',
            borderRadius: '12px',
            background: 'rgba(255, 255, 255, 0.06)',
            border: '1px solid rgba(226, 232, 240, 0.2)',
            color: '#e2e8f0',
            fontSize: '0.95rem',
            transition: 'all 0.2s ease'
          }}
          onFocus={(e) => {
            e.target.style.borderColor = '#22d3ee';
            e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
          }}
          onBlur={(e) => {
            e.target.style.borderColor = 'rgba(226, 232, 240, 0.2)';
            e.target.style.boxShadow = 'none';
          }}
        />
        <span
          style={{
            position: 'absolute',
            left: '1rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: '#94a3b8',
            pointerEvents: 'none'
          }}
          aria-hidden
        >
          🔍
        </span>
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Clear search"
            style={{
              position: 'absolute',
              right: '0.75rem',
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'rgba(239, 68, 68, 0.2)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '6px',
              width: '24px',
              height: '24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#fca5a5',
              fontSize: '0.875rem',
              padding: 0
            }}
          >
            ×
          </button>
        ) : null}
      </div>
    </div>
  );
}