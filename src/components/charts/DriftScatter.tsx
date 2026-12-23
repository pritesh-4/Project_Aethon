import { useState } from 'react';
import { Link } from 'react-router';

import { tipHandlers, useWidth, type Tip } from '@/lib/chart.ts';
import { candidateFacts, formatDrift, formatMHz, formatSnr } from '@/lib/candidates.ts';
import type { Candidate } from '@/types/schemas.ts';

import { ChartTip } from './ChartTip.tsx';

const HEIGHT = 300;
const PAD = { left: 44, right: 12, top: 12, bottom: 40 };
/** Below this rate the drift axis is nearly linear, above it logarithmic, for both signs. */
const LINEAR_HZ_PER_S = 0.01;
const bend = (rate: number) => Math.sign(rate) * Math.log10(1 + Math.abs(rate) / LINEAR_HZ_PER_S);

export function DriftScatter({
  candidates,
  nameOfSource,
}: {
  candidates: Candidate[];
  nameOfSource: (candidate: Candidate) => string;
}) {
  const [ref, width] = useWidth();
  const [tip, setTip] = useState<Tip | null>(null);

  const points = candidates.flatMap((candidate) => {
    const facts = candidateFacts(candidate);
    const { driftRateHzPerSec: drift, snr } = facts;
    return drift != null && snr != null && snr > 0 ? [{ candidate, facts, drift, snr }] : [];
  });
  const undrawn = candidates.length - points.length;

  const reach = Math.max(1, ...points.map((p) => Math.abs(p.drift))) * 1.6;
  const plotWidth = width - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const xOf = (rate: number) => PAD.left + ((bend(rate) / bend(reach) + 1) / 2) * plotWidth;
  const [low, high] = [
    Math.log10(Math.min(5, ...points.map((p) => p.snr / 1.3))),
    Math.log10(Math.max(100, ...points.map((p) => p.snr * 1.4))),
  ];
  const yOf = (snr: number) => PAD.top + (1 - (Math.log10(snr) - low) / (high - low)) * plotHeight;

  const powers = [0.1, 1, 10, 100, 1000, 10_000].filter((rate) => rate <= reach);
  // On a narrow chart every second power is enough
  const shown = plotWidth / (2 * powers.length + 1) < 46 ? powers.filter((_, i) => i % 2) : powers;
  const xTicks = [...shown.map((rate) => -rate), 0, ...shown];
  const yTicks = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10_000].filter(
    (snr) => Math.log10(snr) >= low && Math.log10(snr) <= high
  );

  return (
    <div>
      <div ref={ref} className="relative" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="group"
            aria-label="Signal strength against drift rate"
          >
            <g aria-hidden className="fill-ink-secondary text-xs">
              {yTicks.map((snr) => (
                <g key={snr}>
                  <line
                    x1={PAD.left}
                    x2={width - PAD.right}
                    y1={yOf(snr)}
                    y2={yOf(snr)}
                    className="stroke-border-default"
                  />
                  <text x={PAD.left - 6} y={yOf(snr) + 4} textAnchor="end">
                    {snr} σ
                  </text>
                </g>
              ))}
              <line
                x1={xOf(0)}
                x2={xOf(0)}
                y1={PAD.top}
                y2={HEIGHT - PAD.bottom}
                className="stroke-border-strong"
              />
              {xTicks.map((rate) => (
                <text key={rate} x={xOf(rate)} y={HEIGHT - 22} textAnchor="middle">
                  {rate < 0 ? `−${-rate}` : rate}
                </text>
              ))}
              <text x={PAD.left + plotWidth / 2} y={HEIGHT - 4} textAnchor="middle">
                Drift rate in Hz/s, logarithmic on both sides of zero
              </text>
            </g>
            {points.map(({ candidate, facts, drift, snr }) => {
              const [x, y] = [xOf(drift), yOf(snr)];
              const name = `${formatMHz(facts.frequencyMHz, 'Candidate')} in ${nameOfSource(candidate)}`;
              const values = `${formatSnr(snr)}, ${formatDrift(drift)}`;
              return (
                <Link
                  key={candidate.candidate_id}
                  to={`/analysis/${candidate.candidate_id}`}
                  aria-label={`${name}: ${values}${facts.matchesInterference ? ', matches an interference rule' : ''}`}
                  {...tipHandlers(
                    {
                      x,
                      y,
                      content: (
                        <>
                          <div className="font-medium">{name}</div>
                          <div className="font-mono text-xs">{values}</div>
                          {facts.matchesInterference && <div>Matches an interference rule</div>}
                        </>
                      ),
                    },
                    setTip
                  )}
                >
                  <circle cx={x} cy={y} r={14} fill="transparent" />
                  {facts.matchesInterference ? (
                    <path
                      d={`M${x - 4.5} ${y - 4.5}l9 9m0-9l-9 9`}
                      strokeWidth={2.25}
                      strokeLinecap="round"
                      className="stroke-error"
                    />
                  ) : (
                    <circle
                      cx={x}
                      cy={y}
                      r={5}
                      strokeWidth={1.5}
                      className="fill-scientific stroke-canvas"
                    />
                  )}
                </Link>
              );
            })}
          </svg>
        )}
        <ChartTip tip={tip} width={width} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-secondary">
        <span className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden>
            <circle cx="6" cy="6" r="5" className="fill-scientific" />
          </svg>
          No interference rule matches
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden>
            <path
              d="M2 2l8 8m0-8l-8 8"
              strokeWidth="2.25"
              strokeLinecap="round"
              className="stroke-error"
            />
          </svg>
          Matches an interference rule
        </span>
        {undrawn > 0 && (
          <span>
            {undrawn} without a measured drift {undrawn === 1 ? 'is' : 'are'} not drawn
          </span>
        )}
      </div>
    </div>
  );
}
