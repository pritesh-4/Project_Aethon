import {
  blend,
  boat,
  brush,
  fade,
  INK,
  mist,
  mix,
  noise,
  PAPER,
  sampled,
  sky,
  type Stage,
} from './draw.ts';
import { ss, track } from './timeline.ts';

export interface DawnArt {
  fuji: ImageBitmap;
  clouds: ImageBitmap;
  isles: ImageBitmap;
}

const WAVES = 8;

/** The paper sky, and later the bay at dawn: Mount Fuji, rolling waves and the beach. */
export function drawDawn(s: Stage, p: number, art: DawnArt) {
  const { c, W, H, u, tall, time, sway } = s;
  const d = ss(0.845, 0.985, p);
  sky(s, [
    [0, blend(PAPER, '#a9c0cd', d)],
    [0.3, blend(PAPER, '#dfe3df', d)],
    [0.56, blend(PAPER, '#f3dcc6', d)],
    [1, PAPER],
  ]);
  if (d <= 0) return;

  const horizon = H * (tall ? 0.63 : 0.62) + H * 0.62 * (1 - d);
  const shore = H * (tall ? 0.79 : 0.8) + H * 0.9 * (1 - d);

  // Mist comes and goes in front of the mountain. It is clear when the visitor arrives.
  const veil = ss(0.15, 0.95, 0.5 - 0.5 * Math.cos(time * 0.13));
  const w = tall ? Math.min(W * 1.15, H * 0.62) : Math.min(Math.max(W * 0.66, 860 * u), H * 1.02);
  const h = w * 0.5007;
  const fx = (tall ? W * 0.52 : W * 0.695) - w / 2 + sway * 5;
  const cloudW = Math.max(W, 1100 * u);
  c.globalAlpha = 0.55 * d;
  c.drawImage(
    art.clouds,
    0,
    0,
    1000,
    420,
    W - cloudW * 0.86 + sway * 9 + Math.sin(time * 0.05) * 30,
    horizon - h * 1.12,
    cloudW,
    cloudW * 0.36
  );
  c.globalAlpha = mix(1, 0.45, veil) * ss(0.86, 0.95, p);
  c.drawImage(art.fuji, fx, horizon - h * 0.97 + H * 0.16 * (1 - d), w, h);
  c.globalAlpha = 1;
  const bars: [number, number, number, number, number][] = [
    [-0.12, 0.3, 0.52, 17, 5],
    [0.56, 0.2, 0.56, 15, 12],
    [0.1, 0.62, 0.9, 21, 21],
    [0.22, 0.42, 0.95, 23, 33],
  ];
  for (const [i, [left, up, width, size, seed]] of bars.entries()) {
    // The two upper banks only arrive when the mist thickens.
    const thick = i < 2 ? 1 : ss(0.2 + 0.15 * i, 0.75 + 0.05 * i, veil);
    if (thick <= 0) continue;
    const x = fx + w * left + Math.sin(time * 0.07 + seed) * 70 * u;
    const colour = blend('#f3dcc6', '#dfe3df', up * 1.3);
    mist(c, x, horizon - h * up, w * width, size * u, fade(colour, 0.94 * d * thick), seed);
  }

  // Far islands
  const far = Math.max(W * 1.3, 1300 * u);
  c.globalAlpha = 0.5 * d;
  c.drawImage(art.isles, -far * 0.1 + sway * 7, horizon - far * 0.032, far, far * 0.1);
  c.globalAlpha = 1;

  // Waves roll from the horizon to the beach. Each keeps its shape on the way.
  c.fillStyle = '#c3d5dc';
  c.fillRect(0, horizon, W, H);
  const step = Math.max(6, W / 190);
  const moved = time * 0.075;
  for (let k = 0; k <= WAVES; k++) {
    const v = (k + (moved % 1)) / (WAVES + 1);
    const id = k - Math.floor(moved);
    const y0 = mix(horizon, shore + 6 * u, v ** 1.45);
    const size = (2 + 19 * v) * u;
    const long = (60 + 250 * v) * u;
    const crest = sampled(-10, W + step, step, (x) => {
      const wave = Math.abs(Math.sin(x / long + id * 2.4 + time * 0.05));
      return y0 - size * (1 - wave) ** 1.3 * (0.45 + 1.1 * noise(x / (long * 1.7) + id * 9.1));
    });
    const colour =
      v < 0.62
        ? blend('#b4cbd5', '#2f5f86', v / 0.62)
        : blend('#2f5f86', '#8fb4c6', (v - 0.62) / 0.38);
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(-10, H);
    for (let x = -10; x <= W + step; x += step) c.lineTo(x, crest(x));
    c.lineTo(W + 10, H);
    c.fill();
    // Foam caps where the crest is high, then the ink line
    c.fillStyle = '#fbf9f4';
    c.beginPath();
    for (let x = -10; x <= W + step; x += step) c.lineTo(x, crest(x));
    for (let x = W + step; x >= -10; x -= step) {
      const cap = Math.max(0, y0 - crest(x) - size * 0.42);
      c.lineTo(x, crest(x) + cap * (0.75 + 0.55 * Math.abs(Math.sin(x / (9 * u) + id))));
    }
    c.fill();
    c.fillStyle = fade('#163a5c', 0.35 + 0.6 * v);
    brush(c, -10, W + step, step, (0.5 + 1.8 * v) * u, id * 5.3, crest);
    c.fillStyle = fade('#163a5c', 0.1 + 0.28 * v);
    brush(
      c,
      -10,
      W + step,
      step,
      1.2 * v * u,
      id * 2.9,
      (x) => crest(x) + size * (0.95 + 0.25 * noise(x / long))
    );
  }

  // Beach
  const sand = c.createLinearGradient(0, shore, 0, H);
  sand.addColorStop(0, '#d9c7a6');
  sand.addColorStop(1, '#ecdfc8');
  const beach = sampled(
    -10,
    W + step,
    step,
    (x) => shore + (16 * noise(x / (260 * u)) + 10 * Math.sin(x / (420 * u) + 1)) * u
  );
  const edge = (x: number, reach: number, seed: number) =>
    beach(x) +
    reach * (0.55 + 0.9 * noise(x / (150 * u) + seed)) +
    5 * u * Math.abs(Math.sin(x / (15 * u) + 3 * noise(x / (40 * u) + seed)));
  const fillBelow = (y: (x: number) => number) => {
    c.beginPath();
    c.moveTo(-10, H + 10);
    for (let x = -10; x <= W + step; x += step) c.lineTo(x, y(x));
    c.lineTo(W + 10, H + 10);
    c.fill();
  };
  c.fillStyle = sand;
  fillBelow(beach);
  // Wet sand stays dark after the water draws back.
  const run = (phase: number) => 0.5 - 0.5 * Math.cos(time * 0.42 + phase);
  c.fillStyle = 'rgba(133,110,80,0.2)';
  c.beginPath();
  for (let x = -10; x <= W + step; x += step) c.lineTo(x, beach(x) - 2);
  for (let x = W + step; x >= -10; x -= step) c.lineTo(x, edge(x, 52 * u, 4) + 5 * u);
  c.fill();
  for (const [phase, seed, reach] of [
    [2.4, 9, 26],
    [0, 4, 46],
  ]) {
    const y = sampled(-10, W + step, step, (x) => edge(x, reach * u * run(phase), seed));
    c.fillStyle = 'rgba(159,193,206,0.62)';
    c.beginPath();
    for (let x = -10; x <= W + step; x += step) c.lineTo(x, beach(x) - 8 * u);
    for (let x = W + step; x >= -10; x -= step) c.lineTo(x, y(x));
    c.fill();
    c.fillStyle = '#fdfbf7';
    brush(c, -10, W + step, step, -9 * u, seed, y);
    c.fillStyle = fade('#163a5c', 0.55);
    brush(c, -10, W + step, step, 1.3 * u, seed + 2, y);
  }
  c.fillStyle = fade(INK, 0.22);
  for (let i = 0; i < 130; i++) {
    const x = noise(i * 3.7) * W * 1.2 - W * 0.1;
    const y = beach(x) + 74 * u + noise(i * 8.3 + 2) ** 1.4 * (H - shore);
    c.fillRect(x, y, 1.6 * u, 1.2 * u);
  }

  // The boat comes in with the light on board.
  const inn = ss(0.9, 0.995, p);
  boat(
    s,
    W * mix(tall ? 0.95 : 0.5, tall ? 0.74 : 0.36, inn) + sway * 12,
    mix(shore - 60 * u, beach(W * 0.36) + (tall ? 30 : 44) * u, inn),
    mix(0.8, tall ? 1.15 : 1.35, inn) * u,
    '#1b2c39',
    '#0b1722',
    1,
    track(p, [
      [0.95, 1],
      [1, 0.25],
    ])
  );
}
