import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

import { IconButton } from './Button.tsx';

/**
 * Details of the selected row: docked beside the list on wide screens, over it on small ones.
 * The parent lays out a flex row; without a selection it leaves the panel out.
 */
export function SidePanel({
  label,
  title,
  actions,
  onClose,
  children,
}: {
  label: string;
  title: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeRef.current();
    };
    window.addEventListener('keydown', handleKeyDown);
    // Over the page the panel is a dialog, so the page behind it must not scroll or take focus
    const isOverlay = !window.matchMedia('(min-width: 1024px)').matches;
    const opener = document.activeElement as HTMLElement | null;
    if (isOverlay) {
      document.body.style.overflow = 'hidden';
      panelRef.current?.focus();
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (isOverlay) {
        document.body.style.overflow = '';
        opener?.focus();
      }
    };
  }, []);

  return (
    <aside
      ref={panelRef}
      aria-label={label}
      tabIndex={-1}
      className="fixed inset-0 z-40 flex flex-col bg-surface-card outline-none lg:sticky lg:inset-auto lg:top-18 lg:z-0 lg:max-h-[calc(100dvh-6rem)] lg:w-[26rem] lg:shrink-0 lg:self-start lg:rounded-md lg:border lg:border-border-default xl:w-[30rem]"
    >
      <div className="flex items-start gap-1 border-b border-border-default py-3 pr-2 pl-4">
        <div className="min-w-0 flex-1 pt-1">{title}</div>
        {actions}
        <IconButton label="Close" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>
    </aside>
  );
}
