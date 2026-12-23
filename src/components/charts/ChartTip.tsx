import type { Tip } from '@/lib/chart.ts';

/** Drawn above a mark, and kept inside the chart at its edges. */
export function ChartTip({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null;
  const side =
    tip.x > width * 0.6 ? { right: width - tip.x + 10 } : { left: Math.max(0, tip.x + 10) };
  return (
    <div
      role="tooltip"
      style={{ top: Math.max(0, tip.y - 12), ...side }}
      className="pointer-events-none absolute z-20 max-w-64 rounded-sm border border-border-default bg-surface-card px-2.5 py-1.5 text-[13px] text-ink shadow-md"
    >
      {tip.content}
    </div>
  );
}
