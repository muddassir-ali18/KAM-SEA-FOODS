import { Link } from 'react-router-dom';

export function BrandMark({ collapsed = false, subtitle = 'Wholesale & Retail ERP', to = '/', onNavigate }) {
  return (
    <Link to={to} onClick={onNavigate} className="flex items-center gap-2.5 min-w-0">
      <div className="w-9 h-9 rounded-DEFAULT bg-secondary flex items-center justify-center text-on-secondary shrink-0">
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">set_meal</span>
      </div>
      {!collapsed && (
        <div className="sidebar-label min-w-0">
          <p data-design-text-token="title-md" className="font-headline text-title-md text-on-primary leading-tight truncate">
            KAM SEA FOODS
          </p>
          <p data-design-text-token="label-md" className="font-label text-label-md text-inverse-primary truncate">
            {subtitle}
          </p>
        </div>
      )}
    </Link>
  );
}
