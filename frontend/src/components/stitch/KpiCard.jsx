export function KpiCard({
  label,
  value,
  subtext,
  icon,
  iconWrapClass = 'bg-secondary-container text-secondary',
  valueClass = 'text-primary',
  rightBadge,
  className = ''
}) {
  return (
    <article
      data-component-id="card-elevated"
      className={`bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md flex flex-col justify-between gap-2 h-full ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">
            {label}
          </p>
          <p
            data-design-text-token="headline-md"
            className={`font-headline text-headline-md tabular-nums mt-1 ${valueClass}`}
          >
            {value}
          </p>
        </div>
        {icon ? (
          <div className={`w-10 h-10 rounded-DEFAULT flex items-center justify-center shrink-0 ${iconWrapClass}`}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{icon}</span>
          </div>
        ) : rightBadge || null}
      </div>
      {subtext ? (
        <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
          {subtext}
        </p>
      ) : null}
    </article>
  );
}
