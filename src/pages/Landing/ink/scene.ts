import { drawDawn } from './dawn.ts';
import { fade, grain, INK, light, mix, type Stage } from './draw.ts';
import { drawNight } from './night.ts';
import { drawSea, toWaves, type Recording } from './sea.ts';
import { ss, track } from './timeline.ts';

const ART = '/landing/ink/';
const FILES = ['isles', 'shore', 'clouds', 'wave', 'fuji', 'app'] as const;
type Art = Record<(typeof FILES)[number], ImageBitmap>;

/** Position of the signal plot inside app.webp, as shares of the picture. */
const PLOT = { x: 0.2411, y: 0.3854, w: 0.395, h: 0.4354 };

async function picture(name: string) {
  const reply = await fetch(`${ART}${name}.webp`);
  if (!reply.ok) throw new Error(`${name}.webp: HTTP ${reply.status}`);
  // Decoded now, so no scene stutters when its art first appears.
  return createImageBitmap(await reply.blob());
}

/** Loads the art and returns a function that draws the story at position p. */
export async function loadScene() {
  const [recording, ...images] = await Promise.all([
    fetch('/landing/gbt-hip35136.json').then((r) => {
      if (!r.ok) throw new Error(`Recording: HTTP ${r.status}`);
      return r.json() as Promise<{ z: Recording }>;
    }),
    ...FILES.map(picture),
  ]);
  const art = Object.fromEntries(FILES.map((name, i) => [name, images[i]])) as Art;
  const waves = toWaves(recording.z);
  return (s: Stage, p: number) => draw(s, p, art, waves);
}

function draw(s: Stage, p: number, art: Art, waves: number[][]) {
  const { c, W, H, u, tall } = s;
  c.globalAlpha = 1;
  const zoom = ss(0.715, 0.775, p);
  if (zoom > 0) {
    drawDawn(s, p, art);
    grain(s, 0.08);
  }
  if (zoom <= 0) {
    if (p < 0.7) drawNight(s, p, art);
    if (p > 0.29) drawSea(s, p, waves, art.wave);
    if (p < 0.4) drawFallingLight(s, p);
    // A darker foot keeps the note readable.
    const foot = c.createLinearGradient(0, H * 0.86, 0, H);
    foot.addColorStop(0, fade(INK, 0));
    foot.addColorStop(0.6, fade(INK, 0.86));
    foot.addColorStop(1, fade(INK, 0.92));
    c.fillStyle = foot;
    c.fillRect(0, H * 0.86, W, H * 0.14);
    grain(s, 0.13);
    return;
  }

  // The night sea shrinks into the plot of the real app, and the app rides away.
  const ratio = art.app.height / art.app.width;
  const width = tall
    ? Math.min((W * 0.88) / PLOT.w, (H * 0.56) / ratio)
    : Math.min(W * 0.64, (H * 0.76) / ratio);
  const end = {
    x: tall ? W / 2 - width * (PLOT.x + PLOT.w / 2) : W * 0.97 - width,
    y: (tall ? H * 0.36 : (H - width * ratio) / 2 + H * 0.02) - H * 0.5 * ss(0.845, 0.92, p),
  };
  const size1 = width * PLOT.w;
  const size0 = Math.max(W, H / ((PLOT.h / PLOT.w) * ratio));
  const plotW = Math.exp(mix(Math.log(size0), Math.log(size1), zoom));
  const k = (plotW - size1) / (size0 - size1);
  const appW = plotW / PLOT.w;
  const appH = appW * ratio;
  const plotH = appH * PLOT.h;
  const plot = {
    x: mix(end.x + width * PLOT.x, W / 2 - plotW / 2, k),
    y: mix(end.y + width * ratio * PLOT.y, H / 2 - plotH / 2, k),
  };
  const x = plot.x - appW * PLOT.x;
  const y = plot.y - appH * PLOT.y;
  const leaving = ss(0.86, 0.9, p);
  if (leaving >= 1) return;

  c.globalAlpha = 1 - leaving;
  c.save();
  c.shadowColor = fade('#17202a', 0.28);
  c.shadowBlur = 50 * u;
  c.shadowOffsetY = 22 * u;
  c.fillStyle = '#eae7e0';
  c.beginPath();
  c.roundRect(x, y, appW, appH, 10 * u);
  c.fill();
  c.restore();
  c.save();
  c.beginPath();
  c.roundRect(x, y, appW, appH, 10 * u);
  c.clip();
  c.drawImage(art.app, x, y, appW, appH);
  c.restore();

  const cover = 1 - ss(0.775, 0.8, p);
  if (cover <= 0) return;
  c.save();
  c.beginPath();
  c.rect(plot.x, plot.y, plotW, plotH);
  c.clip();
  c.globalAlpha = cover;
  c.translate(plot.x + plotW / 2, plot.y + plotH / 2);
  c.scale(plotW / W, plotH / H);
  c.translate(-W / 2, -H / 2);
  drawSea(s, p, waves, art.wave);
  c.restore();
  c.globalAlpha = 1;
}

/** The travelling light on its way from the night sky to the sea. */
function drawFallingLight(s: Stage, p: number) {
  const { c, W, H, u, tall, time } = s;
  const x = (at: number) =>
    W *
    track(at, [
      [0.05, tall ? 0.34 : 0.55],
      [0.2, tall ? 0.7 : 0.6],
      [0.38, tall ? 0.62 : 0.66],
    ]);
  const y = (at: number) =>
    H *
    track(at, [
      [0.05, tall ? 0.2 : 0.17],
      [0.18, 0.3],
      [0.3, 0.52],
      [0.4, 0.36],
    ]);
  const falling = ss(0.16, 0.2, p) * (1 - ss(0.34, 0.39, p));
  if (falling > 0) {
    const tail = 250 * u * falling;
    const g = c.createLinearGradient(0, y(p) - tail, 0, y(p));
    g.addColorStop(0, fade('#e0b060', 0));
    g.addColorStop(1, fade('#e0b060', 0.75));
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x(p) - 2.2 * u, y(p));
    c.quadraticCurveTo(
      x(p) - 14 * u * falling,
      y(p) - tail * 0.5,
      x(p) - 34 * u * falling,
      y(p) - tail
    );
    c.quadraticCurveTo(x(p) - 8 * u * falling, y(p) - tail * 0.5, x(p) + 2.2 * u, y(p));
    c.fill();
  }
  const twinkle = 0.86 + 0.14 * Math.sin(time * 2.2);
  light(c, x(p), y(p), (3.6 + 1.6 * falling) * u, twinkle * (1 - ss(0.385, 0.4, p)));
}
