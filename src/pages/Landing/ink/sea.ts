import { blend, boat, brush, fade, GOLD, light, mix, PAPER, sampled, type Stage } from './draw.ts';
import { ss, track } from './timeline.ts';

/** Robust z-scores of a real Green Bank recording, as z[time][frequency]. */
export type Recording = number[][];

/** Height of the simulated signal in the app's plot at its left and right edge, from the top. */
const SIGNAL = { left: 0.634, right: 0.477 };

/** Every third channel becomes one wave: its power over time. */
export const toWaves = (z: Recording) =>
  z[0].flatMap((_, channel) => (channel % 3 ? [] : [z.map((row) => row[channel])]));

/** Smooth height of a wave at position f (0 to 1) along it. */
function level(wave: number[], f: number) {
  const at = Math.min(1, Math.max(0, f)) * (wave.length - 1);
  const i = Math.min(wave.length - 2, Math.floor(at));
  return mix(wave[i], wave[i + 1], ss(0, 1, at - i));
}

/**
 * The sea. Each wave is one frequency of the recording, time runs to the right, and height
 * is power. A signal that drifts in frequency therefore cuts across the waves: that line is
 * the wake of the boat. `flat` turns the sea into the plot that the app draws.
 */
export function drawSea(s: Stage, p: number, waves: number[][], print: ImageBitmap) {
  const { c, W, H, u, tall, time, sway } = s;
  const flat = ss(0.665, 0.73, p);
  const rise = H * 0.8 * (1 - ss(0.3, 0.4, p));
  const horizon = mix(H * (tall ? 0.47 : 0.43), 0, flat) + rise;
  const deep = (depth: number) =>
    horizon + mix(H * 1.08 - (horizon - rise), H, flat) * mix(depth ** 1.55, depth, flat);
  const storm = track(p, [
    [0.34, 0.45],
    [0.46, 1],
    [0.54, 0.9],
    [0.62, 0.65],
  ]);
  const boatX = track(p, [
    [0.52, -0.2],
    [0.635, 0.7],
    [0.71, 1.3],
  ]);
  const wake = (x: number) => mix(SIGNAL.left, SIGNAL.right, x / W);
  // The sea calms behind the boat.
  const calm = (x: number) => ss(0.02, -0.3, x / W - boatX);

  const step = Math.max(6, W / 150);
  const n = waves.length;
  const boatRow = Math.round(wake(boatX * W) * (n - 1));
  const printRow = Math.round(n * 0.4);

  for (let i = 0; i < n; i++) {
    const v = i / (n - 1);
    const y0 = deep(v);
    const near = mix(0.14 + 0.86 * v, 0.4, flat);
    const body = deep(Math.min(1.4, v + 4 / n)) - y0 + 50 * u;
    if (y0 - 120 * u > H) break;
    const heave = Math.sin(time * 0.55 + i * 0.8) * 5 * u * near * (1 - flat);
    const drift = (time * 0.0035 * (i % 2 ? 1 : -1) + sway * 0.01 * near) * (1 - flat);
    const crest = sampled(-10, W + step, step, (x) => {
      const z = level(waves[i], 0.5 + (x / W - 0.5) * 0.94 + Math.sin(drift) * 0.03);
      const swell = Math.sin(x / (170 * u * near + 60) + time * 0.4 + i * 1.9);
      const height = (z * 20 + swell * 12) * storm * mix(1, 0.3, calm(x)) * mix(1, 0.55, flat);
      return y0 + heave - height * u * near;
    });

    c.fillStyle = blend(
      blend(i % 3 ? '#2f5f80' : '#3d6f8e', i % 3 ? '#0c2438' : '#12324c', v ** 0.8),
      '#0d141a',
      flat * 0.9
    );
    c.beginPath();
    c.moveTo(-10, y0 + body);
    for (let x = -10; x <= W + step; x += step) c.lineTo(x, crest(x));
    c.lineTo(W + step, y0 + body);
    c.fill();
    // Foam on the highest crests, scalloped like a carved print
    if (flat < 1 && i > 2) {
      c.fillStyle = fade('#eef0ec', (1 - flat) * (0.35 + 0.65 * v));
      c.beginPath();
      for (let x = -10; x <= W + step; x += step) c.lineTo(x, crest(x));
      for (let x = W + step; x >= -10; x -= step / 2) {
        const top = crest(x);
        const cap = Math.max(0, y0 + heave - top - 15 * u * near);
        c.lineTo(x, top + cap * (0.35 + 0.75 * Math.abs(Math.sin(x / (13 * u * near + 3) + i))));
      }
      c.fill();
    }
    // Carved lines under the crest, then the crest itself
    if (flat < 0.98 && v > 0.22) {
      for (const [k, alpha] of [
        [1, 0.5],
        [2.1, 0.28],
      ].slice(0, v > 0.5 ? 2 : 1)) {
        c.fillStyle = fade('#7fa5c1', alpha * (1 - flat) * (0.4 + 0.6 * v));
        brush(
          c,
          -10,
          W + step,
          step,
          1.7 * near * u,
          i * 3.7 + k,
          (x) => crest(x) + 12 * k * near * u
        );
      }
    }
    c.fillStyle = fade(blend('#a9c0ce', PAPER, v), mix(0.4 + 0.55 * v, 0.42, flat));
    brush(c, -10, W + step, step, (0.6 + 2.8 * near) * u, i * 7.3, crest);

    // The part of the wake that lies between this wave and the next
    const [a, b] = [v + 0.5 / (n - 1), v - 0.5 / (n - 1)].map(
      (row) => ((row - SIGNAL.left) / (SIGNAL.right - SIGNAL.left)) * W
    );
    const from = Math.max(-10, a);
    const to = Math.min(W + 10, b, boatX * W - 46 * u);
    if (to > from) {
      for (const [width, alpha] of [
        [13, 0.16],
        [3.2, 1],
      ]) {
        c.strokeStyle = fade(GOLD, alpha);
        c.lineWidth = width * u;
        c.lineCap = 'butt';
        c.beginPath();
        for (let x = from; x < to + 4; x += 4) {
          const at = Math.min(x, to);
          c.lineTo(at, deep(wake(at)) + Math.sin(at / (46 * u) + time) * 1.6 * u * (1 - flat));
        }
        c.stroke();
      }
    }

    if (i === printRow) {
      drawPrint(s, p, print, y0 + rise * 0.3);
      // The light sinks between two waves and is lost.
      const x = W * (tall ? 0.62 : 0.66);
      const y = mix(horizon - rise - 60 * u, y0 + 50 * u, ss(0.41, 0.5, p));
      light(c, x, y, 4.5 * u, ss(0.385, 0.4, p) * (1 - ss(0.47, 0.51, p)));
    }
    if (i === boatRow && boatX > -0.15 && boatX < 1.2) {
      const x = boatX * W;
      const size = (tall ? 1.05 : 1.45) * u;
      boat(s, x, mix(crest(x), deep(wake(x)), 0.6), size, '#0a151f', '#e6ebee', ss(0.55, 0.62, p));
    }
  }
}

/** Hokusai's great wave rears up between the drawn waves, then falls back. */
function drawPrint(
  { c, W, H, u, tall, time, sway }: Stage,
  p: number,
  print: ImageBitmap,
  y: number
) {
  const up = track(p, [
    [0.35, 0],
    [0.455, 1],
    [0.495, 1.03],
    [0.6, 0],
  ]);
  if (up <= 0) return;
  // The height limits keep the crest clear of the text on tablets and short screens.
  const w = tall
    ? Math.min(Math.max(W * 1.2, 560 * u), H * 0.6)
    : Math.min(Math.max(W * 0.61, 800 * u), H * 1.05);
  const h = (w * print.height) / print.width;
  c.drawImage(
    print,
    mix(-w * 0.7, tall ? Math.min(W * 0.84 - w, -w * 0.06) : -w * 0.08, Math.min(1, up)) +
      sway * 14,
    y - h * 0.84 * up + 60 * u + Math.sin(time * 0.5) * 6 * u,
    w,
    h
  );
}
