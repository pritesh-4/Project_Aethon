import { NavLink } from 'react-router';

import { MAIN_NAV, REFERENCE_NAV, type NavItem } from '@/app/navigation.ts';
import { useRecords } from '@/lib/records.ts';
import { cn } from '@/lib/utils.ts';

const OPEN_STATUSES = ['unreviewed', 'under_review'];

export function Menu({
  isCollapsed = false,
  onNavigate,
}: {
  isCollapsed?: boolean;
  onNavigate?: () => void;
}) {
  const { candidates } = useRecords();
  const openReviews = candidates?.filter((c) => OPEN_STATUSES.includes(c.status)).length ?? 0;

  const renderItem = ({ label, path, icon: Icon }: NavItem) => {
    const count = path === '/candidates' ? openReviews : 0;
    return (
      <li key={path}>
        <NavLink
          to={path}
          onClick={onNavigate}
          title={isCollapsed ? label : undefined}
          className={({ isActive }) =>
            cn(
              'flex h-9 items-center gap-2.5 rounded-sm px-2.5 text-sm transition-colors duration-150',
              isActive
                ? 'bg-surface-card font-medium text-ink'
                : 'text-ink-secondary hover:bg-surface-hover hover:text-ink'
            )
          }
        >
          {({ isActive }) => (
            <>
              <Icon
                aria-hidden
                className={cn('size-4 shrink-0', isActive && 'text-scientific')}
                strokeWidth={1.75}
              />
              <span className={cn('truncate', isCollapsed && 'sr-only')}>{label}</span>
              {count > 0 && !isCollapsed && (
                <span
                  className="ml-auto text-xs text-ink-secondary"
                  title={`${count} waiting for a decision`}
                >
                  {count}
                  <span className="sr-only"> waiting for a decision</span>
                </span>
              )}
            </>
          )}
        </NavLink>
      </li>
    );
  };

  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto p-2">
      <ul className="space-y-0.5">{MAIN_NAV.map(renderItem)}</ul>
      {isCollapsed ? (
        <hr className="mx-2 my-3 border-border-default" />
      ) : (
        <p className="mt-5 mb-1 px-2.5 text-xs text-ink-secondary">Reference</p>
      )}
      <ul className="space-y-0.5">{REFERENCE_NAV.map(renderItem)}</ul>
    </nav>
  );
}
