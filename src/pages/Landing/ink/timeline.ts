export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Smoothstep from a to b. */
export const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Value at p on a list of [position, value] keys, eased between them. */
export function track(p: number, keys: [at: number, value: number][]) {
  const next = keys.findIndex(([at]) => p < at);
  if (next === 0) return keys[0][1];
  if (next === -1) return keys[keys.length - 1][1];
  const [a, from] = keys[next - 1];
  const [b, to] = keys[next];
  return from + (to - from) * ss(a, b, p);
}

/** The story runs from 0 to 1. `still` is the frame that shows a scene at its best. */
export const SCENES = [
  { name: 'night', still: 0.03 },
  { name: 'fall', still: 0.26 },
  { name: 'sea', still: 0.46 },
  { name: 'boat', still: 0.635 },
  { name: 'app', still: 0.8 },
  { name: 'dawn', still: 1 },
] as const;

/** The scene's still frame nearest to p, for visitors who asked for less motion. */
export const nearestStill = (p: number) =>
  SCENES.reduce(
    (best, { still }) => (Math.abs(still - p) < Math.abs(best - p) ? still : best),
    SCENES[0].still as number
  );

/** What is real on screen and what is drawn. */
const NOTES: [start: number, end: number, text: string][] = [
  [0, 0.38, 'Illustration'],
  [0.38, 0.565, 'Illustration. The waves trace a real Green Bank Telescope recording.'],
  [0.565, 0.72, 'Illustration. Real recording, simulated gold signal.'],
  [0.74, 0.87, 'The real app, showing a simulated signal.'],
];
export const noteAt = (p: number) => NOTES.find((n) => p >= n[0] && p < n[1])?.[2] ?? '';

/** Opacity of a text that fades in from a to b, holds, and fades out from c to d. */
export function windowAlpha(p: number, [a, b, c, d]: number[]) {
  if (p < a || p > d) return 0;
  if (p < b) return (p - a) / (b - a);
  return p <= c ? 1 : 1 - (p - c) / (d - c);
}

// The scroll is warped so each text gets a long hold, the way an editor lets a shot
// breathe. A higher weight means more scroll for that moment. The negative ones hurry the
// two long journeys, so every scene is about one turn of the wheel from the next. After a
// change here, adjust the page height in landing.css to keep the other distances.
const HOLDS = [
  [0, 0.05, 0.2],
  [0.075, 0.2, -0.7],
  [0.23, 0.29, 1.6],
  [0.43, 0.49, 1.8],
  [0.61, 0.66, 1.8],
  [0.785, 0.83, 1],
  [0.86, 0.955, -0.7],
];
const N = 2000;
const cumulative = new Float32Array(N + 1);
for (let i = 1; i <= N; i++) {
  const p = (i - 0.5) / N;
  let d = 1;
  for (const [a, b, w] of HOLDS) {
    d += w * ss(a - 0.02, a + 0.01, p) * (1 - ss(b - 0.01, b + 0.02, p));
  }
  cumulative[i] = cumulative[i - 1] + d;
}
const total = cumulative[N];

/** Story position for a scroll position, both from 0 to 1. */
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
