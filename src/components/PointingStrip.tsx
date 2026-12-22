import { describeHit, hitState, type HitState } from '@/lib/cadence.ts';
import { cn } from '@/lib/utils.ts';
import type { CadenceHit, CadencePointing } from '@/types/schemas.ts';

const CELL: Record<HitState, { className: string; mark: string }> = {
  seen: { className: 'bg-[#376A9B] border-[#2E5983] text-white', mark: '●' },
  absent: { className: 'bg-[#FAF8F5] border-[#BCB6A8] text-[#56616A]', mark: '○' },
  not_counted: { className: 'border-dashed border-[#BCB6A8] text-[#76828D]', mark: '–' },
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
        const { className, mark } = CELL[hitState(hit)];
        const text = `${pointing.pointing_type} ${pointing.source_name}: ${describeHit(hit)}`;
        return (
          <li
            key={pointing.observation_id}
            title={text}
            className={cn(
              'flex w-9 flex-col items-center rounded-[2px] border py-0.5 font-mono text-[10px] leading-tight',
              className
            )}
          >
            <span aria-hidden="true">{pointing.pointing_type}</span>
            <span aria-hidden="true">{mark}</span>
            <span className="sr-only">{text}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function PointingLegend() {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#56616A]">
      <span>● seen</span>
      <span>○ not seen</span>
      <span>– not counted: the signal could not have shown there</span>
    </p>
  );
}
