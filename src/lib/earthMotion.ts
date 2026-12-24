/** How far beyond the expected drift the axis still reaches to show a measurement. */
const REACH = 5;

export interface DriftAxis {
  min: number;
  max: number;
  /** Where the measured drift lies. It is off the axis when a true scale cannot hold both. */
  measured: 'on' | 'below' | 'above';
  /** The uncertainty bar, cut at the ends of the axis. Null when unknown or off the axis. */
  bar: [from: number, to: number] | null;
  barIsCut: boolean;
}

/**
 * A linear axis in Hz/s that always holds zero and the expected drift. It widens for the
 * measurement only as far as the expected drift stays visible.
 */
export function driftAxis(
  expected: number,
  measured: number,
  uncertainty: number | null
): DriftAxis {
  const reach = REACH * (Math.abs(expected) || uncertainty || Math.abs(measured) || 1);
  const isOn = Math.abs(measured) <= reach;
  const spread = isOn ? (uncertainty ?? 0) : 0;
  const clamp = (value: number) => Math.max(-reach, Math.min(reach, value));
  const ends = [0, expected];
  if (isOn) ends.push(measured, clamp(measured - spread), clamp(measured + spread));
  const low = Math.min(...ends);
  const high = Math.max(...ends);
  const pad = (high - low) * 0.12 || 1;
  const min = low - pad;
  const max = high + pad;
  if (!isOn) {
    return { min, max, measured: measured < 0 ? 'below' : 'above', bar: null, barIsCut: false };
  }
  const bar: DriftAxis['bar'] =
    uncertainty == null
      ? null
      : [Math.max(min, measured - uncertainty), Math.min(max, measured + uncertainty)];
  const barIsCut = bar != null && (bar[0] > measured - spread || bar[1] < measured + spread);
  return { min, max, measured: 'on', bar, barIsCut };
}
