import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';

import { Guide } from '@/components/Guide.tsx';
import { IconButton } from '@/components/ui/Button.tsx';
import { useFreshRecords } from '@/lib/records.ts';
import { cn } from '@/lib/utils.ts';
import { CommandPalette } from './CommandPalette.tsx';
import { Menu } from './Menu.tsx';
import { TopBar } from './TopBar.tsx';

const COLLAPSED_KEY = 'aethon.menu-collapsed';

function Wordmark() {
  return (
    <Link
      to="/"
      title="Back to the introduction"
      className="rounded-sm px-2.5 text-[15px] font-semibold tracking-[0.08em]"
    >
      AETHON
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  useFreshRecords();
  const [isCollapsed, setIsCollapsed] = useState(
    () => window.localStorage.getItem(COLLAPSED_KEY) === 'true'
  );
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsSearchOpen((isOpen) => !isOpen);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleCollapsed = () => {
    window.localStorage.setItem(COLLAPSED_KEY, String(!isCollapsed));
    setIsCollapsed(!isCollapsed);
  };

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only z-50 rounded-sm bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border-default bg-surface lg:flex',
          isCollapsed ? 'w-[53px]' : 'w-56'
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between pr-2 pl-2">
          {!isCollapsed && <Wordmark />}
          <IconButton
            label={isCollapsed ? 'Widen the menu' : 'Narrow the menu'}
            aria-expanded={!isCollapsed}
            onClick={toggleCollapsed}
          >
            {isCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </IconButton>
        </div>
        <Menu isCollapsed={isCollapsed} />
      </aside>

      <dialog
        ref={drawerRef}
        aria-label="Menu"
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-surface text-ink backdrop:bg-ink/40"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-14 shrink-0 items-center justify-between px-2">
            <Wordmark />
            <IconButton label="Close the menu" onClick={() => drawerRef.current?.close()}>
              <X />
            </IconButton>
          </div>
          <Menu onNavigate={() => drawerRef.current?.close()} />
        </div>
      </dialog>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          onOpenMenu={() => drawerRef.current?.showModal()}
          onOpenSearch={() => setIsSearchOpen(true)}
        />
        <Guide />
        <main
          id="main"
          tabIndex={-1}
          className="outline-none mx-auto w-full max-w-[90rem] flex-1 px-4 py-6 sm:px-6 lg:px-8"
        >
          {children}
        </main>
      </div>

      {isSearchOpen && <CommandPalette onClose={() => setIsSearchOpen(false)} />}
    </div>
  );
}
