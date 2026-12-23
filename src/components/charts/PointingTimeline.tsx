import { useState } from 'react';

import { tipHandlers, useWidth, type Tip } from '@/lib/chart.ts';
import type { Role } from '@/lib/cadence.ts';

import { ChartTip } from './ChartTip.tsx';

export interface TimedPointing {
  id: string;
  name: string;
  role: Role;
  /** Modified Julian date. */
  start: number;
  /** Null when the file does not say; the block then only marks the start. */
  seconds: number | null;
}

const LANE = 26;
const LABEL_WIDTH = 40;
const DAY_S = 86_400;

function formatSpan(seconds: number): string {
  if (seconds >= 2 * DAY_S) return `${(seconds / DAY_S).toFixed(1)} days`;
  if (seconds >= 2 * 3600) return `${(seconds / 3600).toFixed(1)} hours`;
  if (seconds >= 120) return `${Math.round(seconds / 60)} minutes`;
  return `${Math.round(seconds)} seconds`;
}

/** The chosen observations on one time axis, ON above OFF, so that the alternation shows. */
export function PointingTimeline({ pointings }: { pointings: TimedPointing[] }) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip | null>(null);
  if (pointings.length === 0) return null;
  const first = Math.min(...pointings.map((p) => p.start));
  const seconds = Math.max(
    1,
    ...pointings.map((p) => (p.start - first) * DAY_S + (p.seconds ?? 0))
  );
  const plotWidth = width - LABEL_WIDTH;
  const xOf = (s: number) => LABEL_WIDTH + (s / seconds) * plotWidth;
  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg width={width} height={2 * LANE + 22} role="group" aria-label="Pointings in time">
          {(['ON', 'OFF'] as const).map((role, lane) => (
            <g key={role}>
              <text x={0} y={lane * LANE + 17} className="fill-ink-secondary text-xs">
                {role}
              </text>
              <line
                x1={LABEL_WIDTH}
                x2={width}
                y1={(lane + 1) * LANE}
                y2={(lane + 1) * LANE}
                className="stroke-border-default"
              />
              {pointings
                .filter((p) => p.role === role)
                .map((p) => {
                  const offset = (p.start - first) * DAY_S;
                  const x = Math.min(xOf(offset), width - 5);
                  const text = `${p.name}, starts after ${formatSpan(offset)}${
                    p.seconds == null ? '' : `, ${formatSpan(p.seconds)} long`
                  }`;
                  return (
                    <g
                      key={p.id}
                      tabIndex={0}
                      role="img"
                      aria-label={`${role} ${text}`}
                      {...tipHandlers({ x, y: lane * LANE, content: text }, setTip)}
                    >
                      <rect
                        x={x}
                        y={lane * LANE + 4}
                        width={Math.max(4, xOf(offset + (p.seconds ?? 0)) - x - 1)}
                        height={LANE - 6}
                        rx={2}
                        className={
                          role === 'ON'
                            ? 'fill-scientific'
                            : 'fill-surface-card stroke-border-strong'
                        }
                      />
                    </g>
                  );
                })}
            </g>
          ))}
          <g aria-hidden className="fill-ink-secondary text-xs">
            <text x={LABEL_WIDTH} y={2 * LANE + 17}>
              first start
            </text>
            <text x={width} y={2 * LANE + 17} textAnchor="end">
              {formatSpan(seconds)} later
            </text>
          </g>
        </svg>
      )}
      <ChartTip tip={tip} width={width} />
    </div>
  );
}
