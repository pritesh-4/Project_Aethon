import type { ReactNode } from 'react';

import { cn } from '@/lib/utils.ts';

/** A titled part of a page. A line above it separates it from the part before. */
export function Section({
  title,
  note,
  actions,
  children,
  className,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('min-w-0 border-t border-border-default pt-4 pb-8', className)}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">{title}</h2>
          {note && <p className="max-w-prose text-[13px] text-ink-secondary">{note}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
