/** Show / hide the fixed navigation sidebar for wider content area. */
export default function SidebarToggle({ collapsed, onToggle }) {
  return (
    <button
      type="button"
      className="sidebar-toggle"
      onClick={onToggle}
      aria-expanded={!collapsed}
      aria-label={collapsed ? 'Show sidebar' : 'Hide sidebar'}
      title={collapsed ? 'Show menu' : 'Hide menu'}
    >
      {collapsed ? '☰ Menu' : '◀ Hide menu'}
    </button>
  );
}