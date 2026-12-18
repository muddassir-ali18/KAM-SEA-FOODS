const VARIANT_CLASSES = {
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  error: 'bg-error-container text-on-error-container',
  secondary: 'bg-secondary-container text-on-secondary-container',
  primary: 'bg-primary text-on-primary',
  neutral: 'bg-surface-container-low text-on-surface-variant'
};

export function inferStatusVariant(status) {
  const s = String(status || '').toLowerCase().trim();
  if (['paid', 'present', 'active', 'delivered', 'completed', 'finalized', 'ok'].includes(s)) return 'success';
  if (['partial', 'partially paid', 'sent', 'pending', 'half-day', 'packing ice', 'out for delivery', 'proposed'].includes(s)) return 'warning';
  if (['overdue', 'absent', 'critical', 'low stock', 'restricted', 'cancelled', 'failed'].includes(s)) return 'error';
  if (['dispatched', 'ready for pickup', 'cash', 'upi'].includes(s)) return 'secondary';
  return 'neutral';
}

export function StatusBadge({ children, variant, status, className = '' }) {
  const resolved = variant || inferStatusVariant(status || children);
  const cls = VARIANT_CLASSES[resolved] || VARIANT_CLASSES.neutral;
  return (
    <span
      data-design-text-token="label-md"
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-md shrink-0 whitespace-nowrap ${cls} ${className}`}
    >
      {children}
    </span>
  );
}
