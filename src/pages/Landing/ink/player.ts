import { createAudio } from './audio.ts';
import type { Stage } from './draw.ts';
import { loadScene } from './scene.ts';
import { clamp01, nearestStill, noteAt, warp, windowAlpha } from './timeline.ts';

/**
 * Plays the story: turns the scroll into a story position from 0 to 1, draws the picture
 * and fades the texts in `root` (`data-window` = fade in from, to, fade out from, to).
 * With reduced motion it shows six still pictures instead. `?p=0.5` freezes one frame.
 */
export function createPlayer(root: HTMLElement, onReady: (drawn: boolean) => void) {
  const get = (name: string) => {
    const el = root.querySelector<HTMLElement>(`[data-ink="${name}"]`);
    if (!el) throw new Error(`Landing page: missing element "${name}"`);
    return el;
  };
  const canvas = get('stage') as HTMLCanvasElement;
  const note = get('note');
  const texts = [...root.querySelectorAll<HTMLElement>('[data-window]')].map((el) => ({
    el,
    window: (el.dataset.window ?? '').split(',').map(Number),
  }));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const frozen = new URLSearchParams(location.search).get('p');
  const audio = createAudio();
  const listeners = new AbortController();
  const { signal } = listeners;
  const c = canvas.getContext('2d', { alpha: false });

  let draw: Awaited<ReturnType<typeof loadScene>> | null = null;
  let target = 0;
  let eased = 0;
  let p = 0;
  let drawnStill = -1;
  let pointer = 0;
  let time = 9;
  // Slower machines get a softer picture instead of a jerky one.
  let quality = 1;
  let pace = 1 / 60;
  const stage = { c, W: 0, H: 0, u: 1, tall: false, time, sway: 0 } as Stage;

  function readScroll() {
    const max = document.documentElement.scrollHeight - innerHeight;
    target = frozen === null ? warp(max > 0 ? scrollY / max : 0) : clamp01(Number(frozen) || 0);
  }
  function resize() {
    const { clientWidth: W, clientHeight: H } = canvas;
    // Sharp enough for the ink lines without asking too much of 4K screens.
    const scale = quality * Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (W * H)));
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    c?.setTransform(scale, 0, 0, scale, 0, 0);
    const tall = W / H < 0.9;
    Object.assign(stage, { W, H, tall, u: tall ? Math.min(W / 560, H / 900) : H / 900 });
    drawnStill = -1;
    readScroll();
  }
  resize();
  eased = p = target;

  let last = performance.now();
  let request = 0;
  function frame(now: number) {
    request = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const still = reduced.matches;
    if (still || frozen !== null) {
      p = eased = frozen === null ? nearestStill(target) : target;
      stage.sway = 0;
      if (p === drawnStill) return;
    } else {
      // Two-stage damping eases into and out of every move.
      eased += (target - eased) * (1 - Math.exp(-3.6 * dt));
      p += (eased - p) * (1 - Math.exp(-5 * dt));
      time += dt;
      pace += (dt - pace) * 0.04;
      if (draw && pace > 1 / 40 && quality > 0.6) {
        quality -= 0.15;
        pace = 1 / 60;
        resize();
      }
      stage.sway += (pointer - stage.sway) * (1 - Math.exp(-3 * dt));
    }
    stage.time = time;
    for (const { el, window } of texts) {
      const alpha = windowAlpha(p, window);
      el.style.opacity = alpha.toFixed(3);
      el.style.visibility = alpha < 0.05 ? 'hidden' : 'visible';
      el.style.translate = still
        ? ''
        : `0 ${((1 - alpha) * (p < window[1] ? 26 : -26)).toFixed(1)}px`;
    }
    root.classList.toggle('on-paper', p > 0.729);
    const words = noteAt(p);
    if (note.textContent !== words) note.textContent = words;
    audio.update(p);
    if (!draw) return;
    draw(stage, p);
    drawnStill = p;
  }
  request = requestAnimationFrame(frame);

  addEventListener('scroll', readScroll, { passive: true, signal });
  addEventListener('resize', resize, { signal });
  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType === 'mouse') pointer = 1 - (e.clientX / innerWidth) * 2;
    },
    { passive: true, signal }
  );

  if (c) {
    loadScene()
      .then((scene) => {
        if (signal.aborted) return;
        draw = scene;
        drawnStill = -1;
        onReady(true);
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        console.warn('The landing picture could not load; showing the text only.', error);
        onReady(false);
      });
  } else onReady(false);

  return {
    toggleSound: () => audio.toggle(),
    dispose() {
      listeners.abort();
      cancelAnimationFrame(request);
      audio.dispose();
    },
  };
}
