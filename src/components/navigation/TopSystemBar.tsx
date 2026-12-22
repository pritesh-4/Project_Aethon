import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Menu } from 'lucide-react';
import { api } from '@/lib/api.ts';
import { cn } from '@/lib/utils.ts';

const SERVER_STATUS = {
  checking: { label: 'Checking server', dot: 'bg-[#D6D2C9]' },
  online: { label: 'Server connected', dot: 'bg-[#3D7D54]' },
  offline: { label: 'Server unreachable', dot: 'bg-[#B64B4B]' },
};

/** Asks the backend on every page change, so the light is never green without an answer. */
function ServerStatus() {
  const { pathname } = useLocation();
  const [status, setStatus] = useState<keyof typeof SERVER_STATUS>('checking');

  useEffect(() => {
    let isCurrent = true;
    api.getHealth().then(
      () => isCurrent && setStatus('online'),
      () => isCurrent && setStatus('offline')
    );
    return () => {
      isCurrent = false;
    };
  }, [pathname]);

  const { label, dot } = SERVER_STATUS[status];
  return (
    <div role="status" className="flex items-center gap-1.5 text-[11px] text-[#56616A]">
      <span className={cn('h-1.5 w-1.5 rounded-full', dot)} />
      {label}
    </div>
  );
}

export interface TopSystemBarProps {
  onOpenMobileNav: () => void;
  className?: string;
}

export function TopSystemBar({ onOpenMobileNav, className }: TopSystemBarProps) {
  const location = useLocation();

  const getSubsystemTitle = (path: string) => {
    if (path.startsWith('/observatory')) return 'Observe';
    if (path.startsWith('/discover')) return 'Discover';
    if (path.startsWith('/candidates')) return 'Candidates';
    if (path.startsWith('/analysis')) return 'Analysis';
    if (path.startsWith('/model')) return 'Method';
    if (path.startsWith('/archive')) return 'Archive';
    if (path.startsWith('/cadence')) return 'ON/OFF test';
    if (path.startsWith('/blc1')) return 'Case: blc1';
    if (path.startsWith('/about')) return 'About';
    return 'Observe';
  };

  const activeSubsystem = getSubsystemTitle(location.pathname);

  return (
    <header
      className={cn(
        'sticky top-0 z-20 h-12 w-full shrink-0 border-b border-[#D6D2C9] bg-[#FAF8F5] px-4 sm:px-6 font-sans select-none flex items-center justify-between',
        className
      )}
    >
      {/* Left: Brand & Active Workspace */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
          title="Open navigation"
          className="lg:hidden flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#D6D2C9] bg-[#EAE7E0] text-[#56616A] hover:text-[#17202A] hover:border-[#BCB6A8] transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[#376A9B]"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-xs font-sans">
          <span className="text-[#7E8B96] font-mono text-[11px]">Aethon</span>
          <span className="text-[#D6D2C9]">/</span>
          <span className="text-[#17202A] font-medium">{activeSubsystem}</span>
        </div>
      </div>

      <ServerStatus />
    </header>
  );
}
