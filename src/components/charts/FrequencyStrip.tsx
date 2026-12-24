import { useWidth } from '@/lib/chart.ts';
import { stripPosition } from '@/lib/lookAlikes.ts';
import type { LookAlike } from '@/types/schemas.ts';

const PAD = 8;
const AXIS = 30;
const HEIGHT = 74;

/** A dot above the line has the same drift; an open diamond below it has the mirrored one. */
const dot = (x: number) => (
  <>
    <line x1={x} x2={x} y1={AXIS} y2={AXIS - 12} className="stroke-scientific" />
    <circle cx={x} cy={AXIS - 15} r={4} className="fill-scientific" />
  </>
);
const diamond = (x: number) => (
  <>
    <line x1={x} x2={x} y1={AXIS} y2={AXIS + 11} className="stroke-ink" />
    <path
      d={`M${x} ${AXIS + 11}l5 5-5 5-5-5z`}
      strokeWidth={1.5}
      className="fill-none stroke-ink"
    />
  </>
);

/** The searched frequency range with the candidate and its look-alikes. */
export function FrequencyStrip({
  from,
  to,
  candidateHz,
  matches,
}: {
  from: number;
  to: number;
  candidateHz: number | null;
  matches: LookAlike[];
}) {
  const [ref, width] = useWidth();
  const xOf = (hz: number) => {
    const at = stripPosition(hz, from, to);
    return at == null ? null : PAD + at * (width - 2 * PAD);
  };
  const candidateX = candidateHz == null ? null : xOf(candidateHz);
  const ends = [from, to].map((hz) => `${(hz / 1e6).toFixed(3)} MHz`);

  return (
    <figure>
      <div ref={ref} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Searched range from ${ends[0]} to ${ends[1]}. The table lists the frequencies.`}
          >
            <line x1={PAD} x2={width - PAD} y1={AXIS} y2={AXIS} className="stroke-border-strong" />
            {candidateX != null && (
              <line
                x1={candidateX}
                x2={candidateX}
                y1={4}
                y2={AXIS + 24}
                strokeWidth={2.5}
                className="stroke-attention"
              />
            )}
            {matches.map((match) => {
              const x = xOf(match.frequency_hz);
              return (
                x != null && (
                  <g key={`${match.frequency_hz}:${match.kind}`}>
                    {match.kind === 'same' ? dot(x) : diamond(x)}
                  </g>
                )
              );
            })}
            <text x={PAD} y={HEIGHT - 4} className="fill-ink-secondary text-xs">
              {ends[0]}
            </text>
            <text
              x={width - PAD}
              y={HEIGHT - 4}
              textAnchor="end"
              className="fill-ink-secondary text-xs"
            >
              {ends[1]}
            </text>
          </svg>
        )}
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
        {candidateX != null && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-3 w-0.5 bg-attention" />
            This candidate
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <svg width="10" height="10" aria-hidden>
            <circle cx="5" cy="5" r="4" className="fill-scientific" />
          </svg>
          Same drift
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden>
            <path d="M6 1l5 5-5 5-5-5z" strokeWidth="1.5" className="fill-none stroke-ink" />
          </svg>
          Mirrored drift
        </span>
      </figcaption>
    </figure>
  );
}
