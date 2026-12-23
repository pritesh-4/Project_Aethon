/** Dark to light in one hue, so that brightness alone carries the power. */
export const RAMP = [
  [13, 20, 26],
  [27, 52, 78],
  [55, 106, 155],
  [127, 176, 220],
  [234, 244, 255],
];

export type Matrix = (number | null)[][];

/**
 * The power range to map to colours. The brightest 0.2% of cells saturate; otherwise a single
 * interference spike would leave everything else black.
 */
export function intensityRange(values: Matrix): { low: number; high: number } | null {
  const finite = Float64Array.from(
    values.flatMap((row) => row.filter((v): v is number => v != null && Number.isFinite(v)))
  ).sort();
  if (finite.length === 0) return null;
  const low = finite[Math.floor((finite.length - 1) * 0.01)];
  const high = finite[Math.floor((finite.length - 1) * 0.998)];
  return { low, high: high > low ? high : finite[finite.length - 1] };
}

/** One pixel per cell, time to the right, highest frequency on top. Missing cells stay empty. */
export function spectrogramImage(values: Matrix): HTMLCanvasElement | null {
  const range = intensityRange(values);
  if (!range) return null;
  const width = values.length;
  const height = values[0].length;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(width, height);
  const span = range.high - range.low || 1;
  for (let t = 0; t < width; t++) {
    for (let f = 0; f < height; f++) {
      const value = values[t][f];
      if (value == null || !Number.isFinite(value)) continue;
      const level = Math.max(0, Math.min(1, (value - range.low) / span)) * (RAMP.length - 1);
      const step = Math.min(RAMP.length - 2, Math.floor(level));
      const offset = 4 * ((height - 1 - f) * width + t);
      for (let c = 0; c < 3; c++) {
        image.data[offset + c] =
          RAMP[step][c] + (RAMP[step + 1][c] - RAMP[step][c]) * (level - step);
      }
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Cells of a loaded slice, counted from its first sample and lowest channel. */
export interface CellView {
  t0: number;
  f0: number;
  times: number;
  channels: number;
}

const isFiniteNumber = (value: number | null): value is number =>
  value != null && Number.isFinite(value);

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * Takes the slow slope of the receiver band out, for display only. The band level of a channel is
 * the running median over its neighbours, so a narrow signal stays even when it does not drift.
 */
export function flattenBand(values: Matrix): Matrix {
  const channels = values[0]?.length ?? 0;
  const levels = Array.from({ length: channels }, (_, f) =>
    median(values.map((row) => row[f]).filter(isFiniteNumber))
  );
  const reach = Math.max(4, Math.round(channels / 16));
  const band = levels.map((_, f) =>
    median(levels.slice(Math.max(0, f - reach), f + reach + 1).filter(isFiniteNumber))
  );
  return values.map((row) =>
    row.map((value, f) => {
      const level = band[f];
      return isFiniteNumber(value) && level != null ? value - level : null;
    })
  );
}

/** Mean power per channel and per sample of the visible cells. Null where nothing was recorded. */
export function profiles(values: Matrix, { t0, f0, times, channels }: CellView) {
  const sums = { spectrum: new Float64Array(channels), series: new Float64Array(times) };
  const counts = { spectrum: new Uint32Array(channels), series: new Uint32Array(times) };
  for (let t = 0; t < times; t++) {
    for (let f = 0; f < channels; f++) {
      const value = values[t0 + t][f0 + f];
      if (!isFiniteNumber(value)) continue;
      sums.spectrum[f] += value;
      sums.series[t] += value;
      counts.spectrum[f]++;
      counts.series[t]++;
    }
  }
  const means = (key: 'spectrum' | 'series') =>
    Array.from(sums[key], (sum, index) => (counts[key][index] ? sum / counts[key][index] : null));
  return { spectrum: means('spectrum'), series: means('series') };
}
