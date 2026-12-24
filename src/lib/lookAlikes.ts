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

/** Said only when the server left some out; its own sentence already gives the number found. */
export function cutNote(total: number | null, shown: number): string | null {
  return total != null && total > shown
    ? `The list shows the strongest ${shown} of ${total}.`
    : null;
}
