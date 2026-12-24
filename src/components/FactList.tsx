import type { ReactNode } from 'react';

import { cn, isMeasured } from '@/lib/utils.ts';

export function FactList({
  rows,
  isProse,
}: {
  rows: [label: string, value: ReactNode][];
  /** For values that are sentences: they start beside the label. */
  isProse?: boolean;
}) {
  return (
    <dl className="divide-y divide-border-subtle text-[13px]">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className={cn('flex items-baseline gap-4 py-1.5', !isProse && 'justify-between')}
        >
          <dt className={cn('shrink-0 text-ink-secondary', isProse && 'w-24')}>{label}</dt>
          <dd
            className={cn(
              'min-w-0 wrap-anywhere',
              !isProse && 'text-right',
              !isProse && isMeasured(value) && 'font-mono'
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
