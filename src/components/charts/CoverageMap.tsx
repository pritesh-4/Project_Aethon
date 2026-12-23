import { useState } from 'react';
import { Link } from 'react-router';

import { tipHandlers, useWidth, type Tip } from '@/lib/chart.ts';
import { candidateFacts, formatMHz } from '@/lib/candidates.ts';
import { bandOf, nameOf } from '@/lib/observations.ts';
import type { Candidate, ObservationRecordResponse } from '@/types/schemas.ts';

import { ChartTip } from './ChartTip.tsx';

const AXIS_HEIGHT = 46;
const STRIP_HEIGHT = 18;

const inMHz = (value: number, span: number) =>
  value.toFixed(Math.min(5, Math.max(1, 2 - Math.floor(Math.log10(span || 1)))));

/** The whole radio range that the files touch, on one logarithmic axis. */
function BandAxis({ bands }: { bands: { id: string; name: string; band: [number, number] }[] }) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip | null>(null);
  const low = Math.min(1000, ...bands.map(({ band }) => band[0])) * 0.8;
  const high = Math.max(10_000, ...bands.map(({ band }) => band[1])) * 1.25;
  const xOf = (mhz: number) => (Math.log(mhz / low) / Math.log(high / low)) * width;
  const ticks = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000, 100_000].filter(
    (mhz) => mhz >= low && mhz <= high
  );
  return (
    <div ref={ref} className="relative" style={{ height: AXIS_HEIGHT }}>
      {width > 0 && (
        <svg width={width} height={AXIS_HEIGHT} role="group" aria-label="Bands of all files">
          <line x1={0} x2={width} y1={22} y2={22} className="stroke-border-strong" />
          <g aria-hidden className="fill-ink-secondary text-xs">
            {ticks.map((mhz) => (
              <g key={mhz}>
                <line
                  x1={xOf(mhz)}
                  x2={xOf(mhz)}
                  y1={22}
                  y2={27}
                  className="stroke-border-strong"
                />
                <text x={xOf(mhz)} y={42} textAnchor="middle">
                  {mhz >= 1000 ? `${mhz / 1000} GHz` : `${mhz} MHz`}
                </text>
              </g>
            ))}
          </g>
          {bands.map(({ id, name, band }) => {
            const x = xOf(band[0]);
            const barWidth = Math.max(4, xOf(band[1]) - x);
            const span = band[1] - band[0];
            const text = `${inMHz(band[0], span)} to ${inMHz(band[1], span)} MHz`;
            return (
              <Link
                key={id}
                to={`/observatory?id=${id}`}
                aria-label={`${name}, ${text}`}
                {...tipHandlers(
                  {
                    x,
                    y: 0,
                    content: (
                      <>
                        <div className="font-medium">{name}</div>
                        <div className="font-mono text-xs">{text}</div>
                      </>
                    ),
                  },
                  setTip
                )}
              >
                <rect x={x - 4} y={2} width={barWidth + 8} height={24} fill="transparent" />
                <rect
                  x={x}
                  y={8}
                  width={barWidth}
                  height={14}
                  className="fill-scientific"
                  fillOpacity={0.75}
                />
              </Link>
            );
          })}
        </svg>
      )}
      <ChartTip tip={tip} width={width} />
    </div>
  );
}

/** One file: its band from edge to edge, with its candidates where they were found. */
function BandStrip({ band, candidates }: { band: [number, number]; candidates: Candidate[] }) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip | null>(null);
  const span = band[1] - band[0] || 1;
  return (
    <div className="relative">
      <div ref={ref} className="h-4.5 rounded-[2px] bg-surface-hover">
        {width > 0 && (
          <svg width={width} height={STRIP_HEIGHT} role="group" aria-label="Candidates in the band">
            {candidates.map((candidate) => {
              const { frequencyMHz } = candidateFacts(candidate);
              if (frequencyMHz == null) return null;
              const x = Math.max(1, Math.min(width - 1, ((frequencyMHz - band[0]) / span) * width));
              const label = formatMHz(frequencyMHz);
              return (
                <Link
                  key={candidate.candidate_id}
                  to={`/analysis/${candidate.candidate_id}`}
                  aria-label={`Candidate at ${label}`}
                  {...tipHandlers(
                    { x, y: 0, content: <span className="font-mono text-xs">{label}</span> },
                    setTip
                  )}
                >
                  <rect x={x - 6} width={12} height={STRIP_HEIGHT} fill="transparent" />
                  <rect x={x - 1} width={2} height={STRIP_HEIGHT} className="fill-attention-ink" />
                </Link>
              );
            })}
          </svg>
        )}
      </div>
      <div className="flex justify-between font-mono text-xs text-ink-secondary">
        <span>{inMHz(band[0], span)}</span>
        <span>{inMHz(band[1], span)} MHz</span>
      </div>
      <ChartTip tip={tip} width={width} />
    </div>
  );
}

export function CoverageMap({
  observations,
  candidatesOf,
  limit = 6,
}: {
  observations: ObservationRecordResponse[];
  candidatesOf: (observationId: string) => Candidate[];
  limit?: number;
}) {
  const rows = observations
    .flatMap((observation) => {
      const band = bandOf(observation);
      return band ? [{ id: observation.id, name: nameOf(observation), band }] : [];
    })
    .sort((a, b) => a.band[0] - b.band[0]);
  const unknown = observations.length - rows.length;
  if (rows.length === 0) {
    return <p className="text-ink-secondary">No stored file says which band it covers.</p>;
  }
  // Rows with candidates come first when not all of them fit
  const listed = [...rows]
    .sort((a, b) => candidatesOf(b.id).length - candidatesOf(a.id).length)
    .slice(0, limit);
  return (
    <div>
      <BandAxis bands={rows} />
      <ul className="mt-4 space-y-2.5">
        {listed.map(({ id, name, band }) => (
          <li key={id} className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3">
            <Link to={`/observatory?id=${id}`} title={name} className="link truncate text-[13px]">
              {name}
            </Link>
            <BandStrip band={band} candidates={candidatesOf(id)} />
          </li>
        ))}
      </ul>
      {(rows.length > limit || unknown > 0) && (
        <p className="mt-3 text-[13px] text-ink-secondary">
          {rows.length > limit && (
            <>
              {limit} of {rows.length} files shown.{' '}
              <Link to="/archive" className="link">
                All observations
              </Link>
              .{' '}
            </>
          )}
          {unknown > 0 &&
            `${unknown} ${unknown === 1 ? 'file does' : 'files do'} not say which band it covers.`}
        </p>
      )}
    </div>
  );
}
