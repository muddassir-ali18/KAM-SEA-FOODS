export function SummaryCards({ summary }) {
  const cards = [
    { 
      label: 'Revenue', 
      value: currency(summary.revenue),
      icon: '💰',
      gradient: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      color: '#e2e8f0'
    },
    { 
      label: 'Collected', 
      value: currency(summary.collected),
      icon: '✅',
      gradient: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
      color: '#e2e8f0'
    },
    { 
      label: 'Expenses', 
      value: currency(summary.expenses),
      icon: '📊',
      gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
      color: '#e2e8f0'
    },
    { 
      label: 'Profit', 
      value: currency(summary.profit),
      icon: '📈',
      gradient: summary.profit >= 0 
        ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
        : 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
      color: '#ffffff'
    }
  ];
  
  return (
    <div style={{ 
      display: 'grid', 
      gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
      gap: '1.5rem'
    }}>
      {cards.map((c) => (
        <div 
          key={c.label}
          className="card" 
          style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '16px',
            padding: '2rem',
            boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
            color: '#e2e8f0',
            position: 'relative',
            overflow: 'hidden',
            transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
            cursor: 'pointer'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-8px)';
            e.currentTarget.style.boxShadow = '0 30px 60px rgba(0, 0, 0, 0.4)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = '0 25px 50px rgba(0, 0, 0, 0.3)';
          }}
        >
          {/* Gradient Accent Bar */}
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: '4px',
            background: c.gradient,
            borderRadius: '16px 16px 0 0'
          }}></div>
          
          {/* Icon */}
          <div style={{
            fontSize: '2.5rem',
            marginBottom: '1rem',
            lineHeight: 1
          }}>
            {c.icon}
          </div>
          
          {/* Label */}
          <p style={{ 
            margin: 0, 
            color: '#94a3b8', 
            fontSize: '0.875rem',
            fontWeight: '600',
            textTransform: 'uppercase',
            letterSpacing: '0.05em',
            marginBottom: '0.75rem'
          }}>
            {c.label}
          </p>
          
          {/* Value */}
          <h2 style={{ 
            margin: 0,
            fontSize: '2rem',
            fontWeight: '800',
            background: c.gradient,
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text',
            lineHeight: 1.2
          }}>
            {c.value}
          </h2>
          
          {/* Decorative Circle */}
          <div style={{
            position: 'absolute',
            bottom: '-20px',
            right: '-20px',
            width: '100px',
            height: '100px',
            borderRadius: '50%',
            background: c.gradient,
            opacity: 0.1,
            filter: 'blur(20px)'
          }}></div>
        </div>
      ))}
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}

