/** Where a frequency lies in the searched range, from 0 to 1. Null when it cannot be drawn. */
export function stripPosition(hz: number, from: number, to: number): number | null {
  return to > from && hz >= from && hz <= to ? (hz - from) / (to - from) : null;
}

/** A signed distance in frequency, in the unit that keeps it short. */
export function formatOffset(hz: number): string {
  const size = Math.abs(hz);
  const [scale, unit] = size >= 1e6 ? [1e6, 'MHz'] : size >= 1e3 ? [1e3, 'kHz'] : [1, 'Hz'];
  return `${hz > 0 ? '+' : ''}${Number((hz / scale).toPrecision(4))} ${unit}`;
}

/** How many were found, and how many of those are listed. Zero only follows a real search. */
export function matchCount(total: number | null, shown: number): string {
  if (total == null) return 'The number of look-alikes is unknown.';
  if (total > shown) return `${total} look-alikes found. Only ${shown} of them are shown.`;
  return total === 1 ? '1 look-alike found.' : `${total} look-alikes found.`;
}
