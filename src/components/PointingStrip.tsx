import { Check, Minus, X, type LucideIcon } from 'lucide-react';

import { describeHit, hitState, type HitState } from '@/lib/cadence.ts';
import { cn } from '@/lib/utils.ts';
import type { CadenceHit, CadencePointing } from '@/types/schemas.ts';

const CELL: Record<HitState, { className: string; icon: LucideIcon; label: string }> = {
  seen: { className: 'border-scientific-ink bg-scientific text-white', icon: Check, label: 'Seen' },
  absent: {
    className: 'border-border-strong bg-surface-card text-ink-secondary',
    icon: X,
    label: 'Not seen',
  },
  not_counted: {
    className: 'border-dashed border-border-strong text-ink-secondary',
    icon: Minus,
    label: 'Not counted: the signal could not have shown there',
  },
};

/** One cell per pointing in time order: seen, not seen, or not counted. */
export function PointingStrip({
  pointings,
  hits,
}: {
  pointings: CadencePointing[];
  hits: CadenceHit[];
}) {
  const byId = new Map(hits.map((hit) => [hit.observation_id, hit]));
  return (
    <ol className="flex flex-wrap gap-1">
      {pointings.map((pointing) => {
        const hit = byId.get(pointing.observation_id);
        if (!hit) return null;
        const { className, icon: Icon } = CELL[hitState(hit)];
        const text = `${pointing.pointing_type} ${pointing.source_name}: ${describeHit(hit)}`;
        return (
          <li
            key={pointing.observation_id}
            title={text}
            className={cn(
              'flex h-11 w-11 flex-col items-center justify-center rounded-sm border text-xs leading-tight',
              className
            )}
          >
            <span aria-hidden>{pointing.pointing_type}</span>
            <Icon aria-hidden className="size-3.5" />
            <span className="sr-only">{text}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function PointingLegend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-secondary">
      {Object.values(CELL).map(({ icon: Icon, className, label }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              'flex size-4.5 items-center justify-center rounded-[3px] border',
              className
            )}
          >
            <Icon className="size-3" />
          </span>
          {label}
        </li>
      ))}
    </ul>
  );
}
