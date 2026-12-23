import { blend, fade, INK, PAPER, sky, type Stage } from './draw.ts';
import { ss } from './timeline.ts';

export interface NightArt {
  isles: ImageBitmap;
  shore: ImageBitmap;
  clouds: ImageBitmap;
}

const STARS = Array.from({ length: 150 }, (_, i) => {
  const r = (k: number) => {
    const s = Math.sin(i * 91.7 + k * 47.3) * 9301.77;
    return s - Math.floor(s);
  };
  return { x: r(1), y: r(2), size: 0.5 + 1.3 * r(3) ** 3, phase: r(4) * 6.3 };
});

/** Moonlit bay, then the long fall past everything of ours that also makes noise. */
export function drawNight(s: Stage, p: number, art: NightArt) {
  const { c, W, H, u, tall, time, sway } = s;
  // The view first tilts up from the bay, then falls with the light.
  const up = ss(0.07, 0.2, p);
  const fall = (p - 0.17) / 0.21;

  const low = ss(0.34, 0.42, p);
  sky(s, [
    [0, blend('#0a1621', '#071019', up)],
    [0.45 - 0.2 * low, blend('#17324a', '#10273a', up)],
    [0.72 - 0.26 * low, blend(blend('#3a5a73', '#1d4058', up), '#4f7088', low)],
    [1, '#2c4f69'],
  ]);

  c.fillStyle = PAPER;
  for (const star of STARS) {
    const y = ((star.y + up * 0.22 - Math.max(0, fall) * 0.35 + 2) % 1) * H * 0.9;
    c.globalAlpha = (0.35 + 0.35 * Math.sin(time * 1.1 + star.phase)) * (1 - y / H);
    c.beginPath();
    c.arc(star.x * W + sway * 3, y, star.size * u, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;

  // Moon
  const moon = { x: W * (tall ? 0.7 : 0.73), y: H * (0.25 + 0.16 * up - 0.7 * Math.max(0, fall)) };
  const r = 58 * u;
  // On narrow screens it sets before it reaches the menu, whose light text it would swallow.
  if (moon.x + r > W - 270) c.globalAlpha = ss(50, 120, moon.y - r);
  const halo = c.createRadialGradient(moon.x, moon.y, r, moon.x, moon.y, r * 5);
  halo.addColorStop(0, 'rgba(244,241,234,0.16)');
  halo.addColorStop(1, 'rgba(244,241,234,0)');
  c.fillStyle = halo;
  c.fillRect(moon.x - r * 5, moon.y - r * 5, r * 10, r * 10);
  c.fillStyle = '#ece6d8';
  c.beginPath();
  c.arc(moon.x + sway * 4, moon.y, r, 0, 7);
  c.fill();
  c.globalAlpha = 1;

  if (up < 1) {
    const horizon = H * (0.63 + 1.0 * up);
    // Water, with the moon's path broken into short strokes
    const water = c.createLinearGradient(0, horizon, 0, H * 1.1);
    water.addColorStop(0, '#5f7f95');
    water.addColorStop(0.35, '#2b4f69');
    water.addColorStop(1, '#12293c');
    c.fillStyle = water;
    c.fillRect(0, horizon, W, H);
    c.fillStyle = PAPER;
    for (let i = 0; i < 26; i++) {
      const v = i / 26;
      const w = (16 + 80 * v) * u * (0.6 + 0.4 * Math.sin(time * 1.3 + i * 2.1));
      c.globalAlpha = 0.34 * (1 - v);
      c.beginPath();
      c.roundRect(
        moon.x - w / 2 + Math.sin(i * 5.3 + time * 0.5) * 16 * u * v,
        horizon + (6 + 270 * v ** 1.3) * u,
        w,
        (1.2 + 2 * v) * u,
        2
      );
      c.fill();
    }
    c.globalAlpha = 1;
    const isles = Math.max(W * 1.06, 1500 * u);
    c.drawImage(
      art.isles,
      (W - isles) * 0.5 + sway * 8,
      horizon - isles * 0.034 + H * 0.05 * up,
      isles,
      isles * 0.1
    );
    // Near shore with its pine
    const shore = Math.max(W * 1.18, 1650 * u);
    const top = H * (1 + 1.6 * up) - shore * 0.1455 + 26 * u;
    c.drawImage(
      art.shore,
      (W - shore) * (tall ? 0.06 : 0.35) + sway * 22,
      top,
      shore,
      shore * 0.1455
    );
    c.fillStyle = '#0a1620';
    c.fillRect(0, top + shore * 0.143, W, H);
  }

  if (fall > -0.35 && fall < 1.6) drawFall(s, fall, art);
}

/** Things that pass while the light falls. `at` is the moment one crosses the middle. */
function drawFall(s: Stage, fall: number, { clouds }: NightArt) {
  const { c, W, H, u, tall, time, sway } = s;
  const passing = (at: number, speed: number) => H * (0.5 + (at - fall) * speed);
  const line = (alpha: number) => fade(PAPER, alpha);

  for (const [at, speed, x, w, alpha, depth] of [
    [0.12, 1.1, -0.18, 0.75, 0.16, 6],
    [0.45, 1.7, 0.42, 0.9, 0.24, 14],
    [0.86, 2.3, -0.3, 1.1, 0.34, 26],
  ]) {
    const width = Math.max(w * W, 900 * u * w);
    const y = passing(at, speed);
    const h = width * 0.42;
    if (y + h < 0 || y - h > H) continue;
    c.globalAlpha = alpha;
    c.drawImage(clouds, x * W + sway * depth + time * depth * 0.25, y - h / 2, width, h);
  }
  c.globalAlpha = 1;

  // Radio rings around anything that transmits
  const rings = (x: number, y: number, size: number) => {
    c.lineWidth = 1.1 * u;
    for (let i = 0; i < 4; i++) {
      const k = (time * 0.22 + i / 4) % 1;
      c.strokeStyle = line(0.5 * (1 - k) * Math.min(1, k * 6));
      c.beginPath();
      c.arc(x, y, size * (0.15 + k), 0, 7);
      c.stroke();
    }
  };

  // Satellite
  let y = passing(0.2, 1.5);
  const x = W * (tall ? 0.2 : 0.8) + sway * 10;
  if (y > -200 && y < H + 200) {
    rings(x, y, 170 * u);
    c.save();
    c.translate(x, y);
    c.rotate(-0.42);
    c.scale(u * 1.15, u * 1.15);
    c.fillStyle = '#c4d2dc';
    c.fillRect(-9, -13, 18, 26);
    c.fillStyle = '#5c89b7';
    c.fillRect(-62, -10, 44, 20);
    c.fillRect(18, -10, 44, 20);
    c.strokeStyle = INK;
    c.lineWidth = 1.2;
    c.beginPath();
    for (const left of [-62, 18]) {
      c.rect(left, -10, 44, 20);
      for (let i = 1; i < 4; i++) {
        c.moveTo(left + i * 11, -10);
        c.lineTo(left + i * 11, 10);
      }
      c.moveTo(left, 0);
      c.lineTo(left + 44, 0);
    }
    c.rect(-9, -13, 18, 26);
    c.stroke();
    c.strokeStyle = line(0.9);
    c.beginPath();
    c.moveTo(-18, 0);
    c.lineTo(-9, 0);
    c.moveTo(9, 0);
    c.lineTo(18, 0);
    c.moveTo(0, 13);
    c.lineTo(0, 20);
    c.arc(0, 29, 9, -Math.PI / 2 - 1, -Math.PI / 2 + 1);
    c.stroke();
    c.restore();
  }

  // Geese
  y = passing(0.52, 1.9);
  if (y > -120 && y < H + 160) {
    c.strokeStyle = line(0.85);
    c.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const arm = i - 3;
      const bx = W * (tall ? 0.6 : 0.68) + arm * 34 * u + time * 9;
      const by = y + Math.abs(arm) * (arm < 0 ? 17 : 13) * u;
      const flap = Math.sin(time * 4 + i * 0.9) * 6 * u;
      c.lineWidth = 2 * u;
      c.beginPath();
      c.moveTo(bx - 14 * u, by - 3 * u - flap);
      c.quadraticCurveTo(bx - 5 * u, by - 5 * u, bx, by);
      c.quadraticCurveTo(bx + 5 * u, by - 5 * u, bx + 14 * u, by - 3 * u - flap);
      c.stroke();
    }
  }

  // Wires along the coast. The light leaves them behind and heads out to sea.
  y = H * (0.5 + (0.98 - Math.min(fall, 1.08)) * 2.1);
  const away = W * 1.5 * ss(0.98, 1.24, fall);
  if (y < H * 1.4) {
    const poles = tall ? [-0.05, 0.98] : [0.5, 0.86, 1.22];
    c.strokeStyle = '#050c12';
    c.fillStyle = '#050c12';
    for (const [i, at] of poles.entries()) {
      const px = at * W + sway * 30 - away;
      const top = y - (i % 2 ? 40 : 0) * u;
      rings(px, top - 6 * u, 150 * u);
      c.fillRect(px - 4 * u, top, 8 * u, H * 2);
      for (const arm of [18, 58]) {
        c.fillRect(px - 58 * u, top + arm * u, 116 * u, 6 * u);
        for (const k of [-52, -26, 26, 52]) {
          c.fillRect(px + (k - 2.5) * u, top + (arm - 10) * u, 5 * u, 11 * u);
        }
      }
      if (i === 0) continue;
      const from = poles[i - 1] * W + sway * 30 - away;
      const fromTop = y - ((i - 1) % 2 ? 40 : 0) * u;
      c.lineWidth = 1.6 * u;
      for (const k of [-52, -26, 26, 52]) {
        for (const arm of [8, 48]) {
          c.beginPath();
          c.moveTo(from + k * u, fromTop + arm * u);
          c.quadraticCurveTo(
            (from + px) / 2 + k * u,
            (fromTop + top) / 2 + (arm + 92) * u,
            px + k * u,
            top + arm * u
          );
          c.stroke();
        }
      }
    }
  }
}
