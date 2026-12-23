import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';

import { tipHandlers, useWidth, type Tip } from '@/lib/chart.ts';
import { nameOf } from '@/lib/observations.ts';
import { formatDec, formatRa, galacticToEquatorial, projectSky } from '@/lib/sky.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

import { ChartTip } from './ChartTip.tsx';

const MARGIN = 14;
/** Files closer than this share a mark. */
const SAME_POINTING_DEG = 0.05;

const range = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Splits a line where it jumps from one edge of the map to the other. */
function toPath(
  points: { x: number; y: number }[],
  place: (p: { x: number; y: number }) => string
) {
  return points
    .map((point, i) => {
      const isJump = i === 0 || Math.abs(point.x - points[i - 1].x) > 0.5;
      return `${isJump ? 'M' : 'L'}${place(point)}`;
    })
    .join('');
}

const MERIDIANS = range(0, 360, 45).map((ra) =>
  range(-90, 90, 5).map((dec) => projectSky(ra, dec))
);
const PARALLELS = [-60, -30, 0, 30, 60].map((dec) =>
  range(0, 360, 5).map((ra) => projectSky(ra, dec))
);
const GALACTIC_PLANE = range(0, 360, 2).map((l) => {
  const { ra, dec } = galacticToEquatorial(l, 0);
  return projectSky(ra, dec);
});

export function SkyMap({
  observations,
  candidates,
  selectedId,
}: {
  observations: ObservationRecordResponse[];
  candidates: Candidate[];
  selectedId?: string;
}) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip | null>(null);
  const height = width / 2;
  const edgeId = useId();
  const place = ({ x, y }: { x: number; y: number }) => ({
    x: MARGIN + ((x + 1) / 2) * (width - 2 * MARGIN),
    y: MARGIN + (y + 0.5) * (height - 2 * MARGIN),
  });
  const write = (point: { x: number; y: number }) => {
    const { x, y } = place(point);
    return `${x.toFixed(1)} ${y.toFixed(1)}`;
  };

  const pointings = useMemo(() => {
    const withCandidates = new Set(candidates.flatMap((c) => c.source_observation_ids));
    const groups: { ra: number; dec: number; items: ObservationRecordResponse[]; hits: number }[] =
      [];
    for (const observation of observations) {
      const { ra_deg: ra, dec_deg: dec } = observation.metadata;
      if (ra == null || dec == null) continue;
      const hit = withCandidates.has(observation.id) ? 1 : 0;
      const same = groups.find(
        (g) => Math.abs(g.ra - ra) < SAME_POINTING_DEG && Math.abs(g.dec - dec) < SAME_POINTING_DEG
      );
      if (same) {
        same.items.push(observation);
        same.hits += hit;
      } else {
        groups.push({ ra, dec, items: [observation], hits: hit });
      }
    }
    return groups;
  }, [observations, candidates]);

  return (
    <figure className="rounded-md bg-instrument p-3 text-instrument-secondary sm:p-4">
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            role="group"
            aria-label="Sky map of the observed targets"
          >
            <g aria-hidden fill="none" className="stroke-instrument-border">
              {[...MERIDIANS, ...PARALLELS].map((line, index) => (
                <path key={index} d={toPath(line, write)} />
              ))}
            </g>
            <clipPath id={edgeId}>
              <ellipse
                cx={width / 2}
                cy={height / 2}
                rx={width / 2 - MARGIN}
                ry={height / 2 - MARGIN}
              />
            </clipPath>
            <path
              aria-hidden
              clipPath={`url(#${edgeId})`}
              d={toPath(GALACTIC_PLANE, write)}
              fill="none"
              className="stroke-instrument-ink"
              strokeOpacity={0.22}
              strokeWidth={Math.max(3, height / 70)}
              strokeLinejoin="round"
              strokeLinecap="square"
            />
            <g aria-hidden className="fill-instrument-secondary text-xs" textAnchor="middle">
              {(width < 480 ? [90, 270] : [45, 90, 135, 180, 225, 270, 315]).map((ra) => {
                const { x, y } = place(projectSky(ra, 0));
                return (
                  <text key={ra} x={x} y={y + 14}>
                    {ra / 15} h
                  </text>
                );
              })}
              {(width < 480 ? [-60, 60] : [-60, -30, 30, 60]).map((dec) => {
                const { x, y } = place(projectSky(180, dec));
                return (
                  <text key={dec} x={x + 4} y={y - 4} textAnchor="start">
                    {formatDec(dec).replace('.0', '')}
                  </text>
                );
              })}
            </g>
            {pointings.map(({ ra, dec, items, hits }) => {
              const { x, y } = place(projectSky(ra, dec));
              const [first] = items;
              const isSelected = items.some((o) => o.id === selectedId);
              const label =
                items.length === 1 ? nameOf(first) : `${nameOf(first)}, ${items.length} files`;
              const position = `${formatRa(ra)}, ${formatDec(dec)}`;
              const found = hits > 0 ? 'Has candidates' : 'No candidates';
              return (
                <Link
                  key={first.id}
                  to={
                    items.length === 1
                      ? `/archive?view=map&id=${first.id}`
                      : `/archive?q=${encodeURIComponent(nameOf(first))}`
                  }
                  aria-label={`${label}, ${position}. ${found}.`}
                  className="outline-offset-4"
                  {...tipHandlers(
                    {
                      x,
                      y,
                      content: (
                        <>
                          <div className="font-medium">{label}</div>
                          <div className="font-mono text-xs">{position}</div>
                          <div className="text-ink-secondary">{found}</div>
                        </>
                      ),
                    },
                    setTip
                  )}
                >
                  <circle cx={x} cy={y} r={14} fill="transparent" />
                  {isSelected && (
                    <circle cx={x} cy={y} r={10} fill="none" className="stroke-instrument-ink" />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={5}
                    strokeWidth={2}
                    className={
                      hits > 0
                        ? 'fill-instrument-mark stroke-instrument'
                        : 'fill-instrument stroke-instrument-accent'
                    }
                  />
                </Link>
              );
            })}
          </svg>
        )}
        <ChartTip tip={tip} width={width} />
      </div>
      <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
        <span className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden>
            <circle cx="6" cy="6" r="5" className="fill-instrument-mark" />
          </svg>
          Has candidates
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden>
            <circle
              cx="6"
              cy="6"
              r="4"
              fill="none"
              strokeWidth="2"
              className="stroke-instrument-accent"
            />
          </svg>
          No candidates
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-5 rounded-full bg-instrument-ink/20" />
          Milky Way plane
        </span>
      </figcaption>
    </figure>
  );
}
