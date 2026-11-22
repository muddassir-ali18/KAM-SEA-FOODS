export function SummaryCardsSkeleton() {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
        gap: '1.5rem'
      }}
      aria-busy="true"
      aria-label="Loading summary"
    >
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          style={{
            height: 120,
            borderRadius: '16px',
            background: 'linear-gradient(90deg, rgba(255,255,255,0.04) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 75%)',
            backgroundSize: '200% 100%',
            animation: 'shimmer 1.2s infinite'
          }}
        />
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }) {
  return (
    <div className="card" style={{ padding: '1.5rem', marginBottom: '2rem' }} aria-busy="true">
      <div
        style={{
          height: 28,
          width: '40%',
          marginBottom: '1.25rem',
          borderRadius: 8,
          background: 'rgba(255,255,255,0.06)'
        }}
      />
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          style={{
            height: 44,
            marginBottom: 8,
            borderRadius: 8,
            background: 'rgba(255,255,255,0.04)'
          }}
        />
      ))}
    </div>
  );
}

export function RouteLoadingFallback() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '50vh' }}>
      <p style={{ color: '#94a3b8' }}>Loading page…</p>
    </div>
  );
}