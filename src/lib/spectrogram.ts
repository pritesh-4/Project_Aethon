/** Dark to light in one hue, so that brightness alone carries the power. */
const RAMP = [
  [13, 20, 26],
  [27, 52, 78],
  [55, 106, 155],
  [127, 176, 220],
  [234, 244, 255],
];

type Matrix = (number | null)[][];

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
