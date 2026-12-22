import { clamp01, ss } from './shared.ts';

// The film runs from 0 to 1. These lists say what the overlay shows at each point.
const CHAPTERS: [start: number, name: string][] = [
  [0, 'Observatory'],
  [0.2, 'Known signals'],
  [0.35, 'Signal space'],
  [0.455, 'Real recording'],
  [0.6, 'Something different'],
  [0.75, 'Search'],
  [0.83, 'Candidate'],
  [0.95, ''],
];

const CAPTIONS: [start: number, end: number, text: string][] = [
  [
    0,
    0.185,
    'Sky: Gaia EDR3 Milky Way render (ESA/Gaia/DPAC, K. M. Loch, CC BY-SA 4.0) and Hipparcos stars. Dish: a model, not a real telescope.',
  ],
  [0.195, 0.34, 'Earth: NASA imagery with real city lights. Satellite orbits: illustration.'],
  [
    0.35,
    0.455,
    'Frequency runs across, time runs ahead, height is power. All signals here are simulated.',
  ],
  [0.6, 0.755, 'Gold trace: a simulated drifting signal, not a detection.'],
];

const TAGS: [start: number, end: number, text: string, illustration: boolean][] = [
  [0, 0.185, 'Real sky data', false],
  [0.195, 0.34, 'Real imagery, illustrated orbits', false],
  [0.35, 0.455, 'Illustration', true],
  [0.455, 0.585, 'Real telescope data', false],
  [0.6, 0.95, 'Illustration', true],
];

export const chapterAt = (p: number) => CHAPTERS.findLast((c) => p >= c[0])?.[1] ?? '';
export const captionAt = (p: number) => CAPTIONS.find((c) => p >= c[0] && p < c[1])?.[2] ?? '';
export const tagAt = (p: number) => TAGS.find((c) => p >= c[0] && p < c[1]);

/** Opacity of a text that fades in from a to b, holds, and fades out from c to d. */
export function windowAlpha(p: number, [a, b, c, d]: number[]) {
  if (p < a || p > d) return 0;
  if (p < b) return (p - a) / (b - a);
  return p <= c ? 1 : 1 - (p - c) / (d - c);
}

// The scroll is warped so each line of text gets a long hold, the way an editor
// lets a title card breathe. A higher weight means more scroll for that moment.
const HOLDS = [
  [0.0, 0.03, 1.2],
  [0.115, 0.155, 2.2],
  [0.235, 0.29, 2.2],
  [0.4, 0.455, 2.0],
  [0.49, 0.545, 2.0],
  [0.65, 0.71, 2.2],
  [0.775, 0.815, 2.6],
  [0.87, 0.93, 2.2],
  [0.982, 1.0, 1.5],
];
const N = 2000;
const cumulative = new Float32Array(N + 1);
for (let i = 1; i <= N; i++) {
  const p = (i - 0.5) / N;
  let d = 1;
  for (const [a, b, w] of HOLDS) {
    d += w * ss(a - 0.012, a + 0.006, p) * (1 - ss(b - 0.006, b + 0.012, p));
  }
  cumulative[i] = cumulative[i - 1] + d;
}
const total = cumulative[N];

/** Film position for a scroll position, both from 0 to 1. */
export function warp(scroll: number) {
  const s = clamp01(scroll) * total;
  let lo = 0;
  let hi = N;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cumulative[m] < s) lo = m;
    else hi = m;
  }
  const f = (s - cumulative[lo]) / (cumulative[hi] - cumulative[lo]);
  return (lo + f) / N;
}
