import { useWidth } from '@/lib/chart.ts';
import { formatDrift } from '@/lib/candidates.ts';
import { driftAxis } from '@/lib/earthMotion.ts';

const PAD = 10;
/** One lane for each mark, so that their labels never collide. */
const LANE = 40;
const HEIGHT = 3 * LANE + 22;

/** Zero, the drift expected from the Earth's motion and the measured drift on one Hz/s axis. */
export function DriftAxisChart({
  expected,
  measured,
  uncertainty,
}: {
  expected: number;
  measured: number;
  uncertainty: number | null;
}) {
  const [ref, width] = useWidth();
  const axis = driftAxis(expected, measured, uncertainty);
  const xOf = (rate: number) =>
    PAD + ((rate - axis.min) / (axis.max - axis.min)) * (width - 2 * PAD);
  const anchorAt = (x: number) =>
    x < width * 0.3 ? 'start' : x > width * 0.7 ? 'end' : ('middle' as const);
  const isOff = axis.measured !== 'on';
  const edge = axis.measured === 'below' ? PAD : width - PAD;
  const tip = axis.measured === 'below' ? 9 : -9;
  const zeroX = xOf(0);
  const expectedX = xOf(expected);
  const measuredX = isOff ? edge : xOf(measured);
  const markY = (lane: number) => lane * LANE + 28;
  const label = (lane: number, x: number, text: string) => (
    <text
      x={x}
      y={lane * LANE + 13}
      textAnchor={anchorAt(x)}
      paintOrder="stroke"
      strokeWidth={4}
      className="fill-ink stroke-canvas text-xs"
    >
      {text}
    </text>
  );

  return (
    <figure>
      <div ref={ref} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Drift rate axis. Fixed to the ground: 0 Hz/s. Expected from the Earth’s motion: ${formatDrift(expected)}. Measured: ${formatDrift(measured)}${isOff ? ', beyond the end of this axis' : ''}.`}
          >
            <line
              x1={zeroX}
              x2={zeroX}
              y1={markY(0)}
              y2={3 * LANE}
              strokeDasharray="3 3"
              className="stroke-border-strong"
            />
            <line
              x1={PAD}
              x2={width - PAD}
              y1={3 * LANE}
              y2={3 * LANE}
              className="stroke-border-strong"
            />
            {label(0, zeroX, 'Fixed to the ground: 0')}
            <circle cx={zeroX} cy={markY(0)} r={5} className="fill-ink-secondary" />
            {label(1, expectedX, `Expected: ${formatDrift(expected)}`)}
            <path d={`M${expectedX} ${markY(1) - 6}l6 6-6 6-6-6z`} className="fill-scientific" />
            {label(
              2,
              measuredX,
              `Measured: ${formatDrift(measured)}${isOff ? ', off this axis' : ''}`
            )}
            {axis.bar && (
              <path
                d={`M${xOf(axis.bar[0])} ${markY(2)}H${xOf(axis.bar[1])}M${xOf(axis.bar[0])} ${markY(2) - 5}v10M${xOf(axis.bar[1])} ${markY(2) - 5}v10`}
                strokeWidth={1.5}
                fill="none"
                className="stroke-ink"
              />
            )}
            {isOff ? (
              <path d={`M${edge} ${markY(2)}l${tip} -6v12z`} className="fill-ink" />
            ) : (
              <circle cx={measuredX} cy={markY(2)} r={4} className="fill-ink" />
            )}
            <text x={PAD} y={HEIGHT - 6} className="fill-ink-secondary text-xs">
              {formatDrift(Number(axis.min.toPrecision(2)))}
            </text>
            <text
              x={width - PAD}
              y={HEIGHT - 6}
              textAnchor="end"
              className="fill-ink-secondary text-xs"
            >
              {formatDrift(Number(axis.max.toPrecision(2)))}
            </text>
          </svg>
        )}
      </div>
      {(isOff || axis.barIsCut || uncertainty == null) && (
        <figcaption className="text-[13px] text-ink-secondary">
          {isOff
            ? 'The measured drift is too far from the expected one to draw both to scale.'
            : axis.barIsCut
              ? 'The uncertainty bar runs past the end of the axis.'
              : 'The uncertainty of the measurement is unknown, so no bar is drawn.'}
        </figcaption>
      )}
    </figure>
  );
}
