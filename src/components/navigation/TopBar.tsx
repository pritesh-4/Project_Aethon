import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { CircleCheck, CircleX, LoaderCircle, Menu as MenuIcon, Search } from 'lucide-react';

import { IconButton } from '@/components/ui/Button.tsx';
import { api } from '@/lib/api.ts';
import { nameOf } from '@/lib/observations.ts';
import { refreshRuns, useRecords } from '@/lib/records.ts';
import { isRunActive } from '@/lib/runs.ts';
import { cn } from '@/lib/utils.ts';

const POLL_MS = 2000;

/** The run that is going on, whichever page started it. */
function RunActivity() {
  const { pathname } = useLocation();
  const { runs, observations } = useRecords();
  const active = runs?.filter(isRunActive) ?? [];
  const isActive = active.length > 0;

  useEffect(() => {
    void refreshRuns();
  }, [pathname]);
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => void refreshRuns(), POLL_MS);
    return () => clearInterval(timer);
  }, [isActive]);

  if (!isActive) return null;
  // The server works on one run at a time; the others wait
  const current = active.find((run) => run.status === 'running') ?? active[active.length - 1];
  const observation = observations?.find((o) => o.id === current.observation_id);
  const percent = Math.round(current.progress_fraction * 100);
  return (
    <Link
      to={`/observatory?id=${current.observation_id}`}
      className="flex h-9 max-w-64 items-center gap-2 rounded-sm px-2 text-[13px] text-scientific-ink hover:bg-surface"
    >
      <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin" />
      <span className="hidden truncate sm:inline">
        Analysing {observation ? nameOf(observation) : 'an observation'}
      </span>
      <span className="font-mono">{percent}%</span>
      {active.length > 1 && (
        <span className="hidden whitespace-nowrap md:inline">+{active.length - 1} waiting</span>
      )}
    </Link>
  );
}

const SERVER = {
  checking: { label: 'Checking server', icon: LoaderCircle, className: 'text-ink-secondary' },
  online: { label: 'Server connected', icon: CircleCheck, className: 'text-verified-ink' },
  offline: { label: 'Server unreachable', icon: CircleX, className: 'text-error-ink' },
};

/** Asks the backend on every page change, so it never says connected without an answer. */
function ServerStatus() {
  const { pathname } = useLocation();
  const [status, setStatus] = useState<keyof typeof SERVER>('checking');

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

  const { label, icon: Icon, className } = SERVER[status];
  return (
    <div
      role="status"
      title={label}
      className={cn('flex items-center gap-1.5 text-[13px] whitespace-nowrap', className)}
    >
      <Icon aria-hidden className="size-4" />
      <span className="sr-only md:not-sr-only">{label}</span>
    </div>
  );
}

export function TopBar({
  onOpenMenu,
  onOpenSearch,
}: {
  onOpenMenu: () => void;
  onOpenSearch: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border-default bg-canvas px-3 sm:px-6 lg:px-8">
      <IconButton label="Open the menu" onClick={onOpenMenu} className="lg:hidden">
        <MenuIcon />
      </IconButton>
      <button
        type="button"
        onClick={onOpenSearch}
        className="field flex min-w-0 flex-1 items-center gap-2 text-left text-ink-secondary sm:max-w-96"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="truncate">Find an observation, candidate or page</span>
        <kbd className="ml-auto hidden shrink-0 whitespace-nowrap rounded-sm border border-border-default px-1.5 font-sans text-xs sm:inline">
          Ctrl K
        </kbd>
      </button>
      <div className="ml-auto flex items-center gap-3">
        <RunActivity />
        <ServerStatus />
      </div>
    </header>
  );
}
