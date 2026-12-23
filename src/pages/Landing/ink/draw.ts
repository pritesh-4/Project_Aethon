import { ss } from './timeline.ts';

/** One frame: the canvas, its size, and the time and pointer that keep it alive. */
export interface Stage {
  c: CanvasRenderingContext2D;
  W: number;
  H: number;
  /** Size unit: 1 on a 900 px high desktop screen. */
  u: number;
  /** Portrait screens stack the text over the picture. */
  tall: boolean;
  time: number;
  /** Pointer or tilt offset from -1 to 1; nearer layers move more. */
  sway: number;
}

export const INK = '#0b1722';
export const PAPER = '#f4f1ea';
export const GOLD = '#e0b060';

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** Mixes two hex colours into a hex colour. */
export function blend(a: string, b: string, t: number) {
  const y = channels(b);
  return `#${channels(a)
    .map((v, i) =>
      Math.round(mix(v, y[i], t))
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}
/** A hex colour with an opacity from 0 to 1. */
export const fade = (colour: string, alpha: number) =>
  `rgba(${channels(colour).join(',')},${alpha.toFixed(3)})`;

const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth noise from 0 to 1. */
export function noise(x: number) {
  const i = Math.floor(x);
  return mix(hash(i), hash(i + 1), ss(0, 1, x - i));
}

let paper: CanvasPattern | null = null;
/** Paper fibre and wood grain over the whole picture, so prints and drawings share a surface. */
export function grain({ c, W, H }: Stage, alpha: number) {
  if (!paper) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 320;
    const g = tile.getContext('2d');
    if (!g) return;
    for (let i = 0; i < 5200; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,250,238,0.5)' : 'rgba(6,14,22,0.5)';
      const long = i % 9 === 0;
      const size = long ? [26, 0.6] : [1.4, 1.2];
      g.fillRect(Math.random() * 320, Math.random() * 320, size[0], size[1]);
    }
    paper = c.createPattern(tile, 'repeat');
    if (!paper) return;
  }
  c.globalAlpha = alpha;
  c.fillStyle = paper;
  c.fillRect(0, 0, W, H);
  c.globalAlpha = 1;
}

/** Fills the stage with a vertical blend of colours, like a bokashi print. */
export function sky({ c, W, H }: Stage, stops: [at: number, colour: string][]) {
  const g = c.createLinearGradient(0, 0, 0, H);
  for (const [at, colour] of stops) g.addColorStop(at, colour);
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}

/**
 * A brush line that swells and thins along its way, drawn as one filled shape.
 * `y` gives the height at each x.
 */
export function brush(
  c: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  step: number,
  width: number,
  seed: number,
  y: (x: number) => number
) {
  c.beginPath();
  for (let x = x0; x <= x1; x += step) c.lineTo(x, y(x));
  for (let x = x1; x >= x0; x -= step) {
    c.lineTo(x, y(x) + width * (0.25 + 1.3 * noise(x * 0.013 + seed)));
  }
  c.fill();
}

/** Remembers a curve's height at every step, for curves that are drawn several times. */
export function sampled(x0: number, x1: number, step: number, y: (x: number) => number) {
  const at = new Float32Array(Math.ceil((x1 - x0) / step) + 3);
  for (let i = 0; i < at.length; i++) at[i] = y(x0 + i * step);
  return (x: number) => {
    const f = Math.min(at.length - 1.001, Math.max(0, (x - x0) / step));
    const i = Math.floor(f);
    return mix(at[i], at[i + 1], f - i);
  };
}

/** The light: a small core in a soft glow. */
export function light(c: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 1) {
  if (alpha <= 0.01) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r * 9);
  g.addColorStop(0, fade(GOLD, 0.55 * alpha));
  g.addColorStop(0.25, fade(GOLD, 0.16 * alpha));
  g.addColorStop(1, fade(GOLD, 0));
  c.fillStyle = g;
  c.fillRect(x - r * 9, y - r * 9, r * 18, r * 18);
  c.fillStyle = fade(blend(GOLD, PAPER, 0.45), alpha);
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
}

/** Drifting mist as flat bars with round ends, the way Japanese scrolls join two scenes. */
export function mist(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  colour: string,
  seed = 0
) {
  c.fillStyle = colour;
  c.beginPath();
  for (let i = 0; i < 4; i++) {
    // The middle bars are the longest. All share one path, so overlaps stay flat.
    const short = (i === 0 || i === 3 ? 0.3 : 0.08) + 0.14 * hash(seed + i * 3.1);
    const shift = 0.1 * (hash(seed + i * 5.7) - 0.5);
    c.roundRect(x + w * (short / 2 + shift), y + h * i * 0.93, w * (1 - short), h, h / 2);
  }
  c.fill();
}

const HULL = new Path2D('M-52-9C-34 1 6 5 34-3C46-7 56-15 65-27C64-14 57 0 44 6C14 14-32 12-46 4Z');
const HULL_LINE = new Path2D('M-50-4C-30 5 10 8 38 0C48-3 56-11 62-20');
const BOATMAN = new Path2D(
  // Straw hat, then a leaning figure in a short coat.
  'M-45-49Q-33-60-21-48Q-33-45-45-49ZM-37-46C-41-38-44-24-43-6L-24-3C-25-16-24-28-25-36L-12-31L-11-34L-24-43Z'
);
const OAR = new Path2D('M-10-34L-12-33L-72 17L-78 19L-73 13Z');
const POLE = new Path2D('M46-6L49-45Q52-49 58-46');

/** The small boat. x and y are the waterline; returns where its lantern hangs. */
export function boat(
  { c, time }: Stage,
  x: number,
  y: number,
  size: number,
  ink: string,
  edge: string,
  glow: number,
  roll = 1
) {
  const angle = 0.035 * Math.sin(time * 0.9) * roll;
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  c.lineWidth = 1.4;
  c.lineJoin = 'round';
  c.fillStyle = ink;
  c.strokeStyle = edge;
  for (const part of [OAR, BOATMAN, HULL]) {
    c.fill(part);
    c.stroke(part);
  }
  c.stroke(HULL_LINE);
  c.stroke(POLE);
  c.fillStyle = blend('#c9d4dc', GOLD, glow);
  c.beginPath();
  c.roundRect(54, -45, 8, 11, 3);
  c.fill();
  c.restore();
  const lx = 58 * size;
  const ly = -39 * size;
  const lantern = {
    x: x + lx * Math.cos(angle) - ly * Math.sin(angle),
    y: y + lx * Math.sin(angle) + ly * Math.cos(angle),
  };
  if (glow > 0.01) light(c, lantern.x, lantern.y, 3.2 * size, glow);
  return lantern;
}
