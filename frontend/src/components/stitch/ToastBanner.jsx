export function ToastBanner({ message, tone = 'info', onClose }) {
  if (!message) return null;
  const icon = tone === 'error' ? 'error' : tone === 'warning' ? 'warning' : 'check_circle';
  const iconColor = tone === 'error' ? 'text-error-container' : 'text-inverse-primary';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 bg-inverse-surface text-inverse-on-surface px-4 py-2.5 rounded-DEFAULT shadow-lg font-body text-body-sm max-w-md no-print"
    >
      <span className={`material-symbols-outlined text-[18px] shrink-0 ${iconColor}`} aria-hidden="true">
        {icon}
      </span>
      <span className="flex-1">{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="text-inverse-primary hover:text-white ml-1"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">close</span>
        </button>
      )}
    </div>
  );
}
