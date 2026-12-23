import { createAudio } from './audio.ts';
import type { Film } from './film.ts';
import { clamp01, ss } from './shared.ts';
import { captionAt, chapterAt, tagAt, warp, windowAlpha } from './timeline.ts';

/**
 * Plays the landing film: turns the scroll position into a film position and keeps
 * the overlay, the 3D scenes and the sound on it. Without WebGL or graphics hardware, or
 * when a file fails to load, the overlay still plays over a still image (class `still`).
 *
 * Elements are found by their `data-film` name inside `root`. `?p=0.5` freezes the
 * film at that position.
 */
export function createPlayer(root: HTMLElement, onLoad: (percent: number, done: boolean) => void) {
  const get = (name: string) => {
    const el = root.querySelector<HTMLElement>(`[data-film="${name}"]`);
    if (!el) throw new Error(`Landing film: missing element "${name}"`);
    return el;
  };
  const beats = [...root.querySelectorAll<HTMLElement>('[data-window]')].map((el) => ({
    el,
    window: (el.dataset.window ?? '').split(',').map(Number),
  }));
  const [end, meter, chapter, caption, tag, tagText, prompt] = [
    'end',
    'meter',
    'chapter',
    'caption',
    'tag',
    'tagText',
    'prompt',
  ].map(get);

  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 760;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const frozen = new URLSearchParams(location.search).get('p');
  const audio = createAudio();
  const listeners = new AbortController();
  const { signal } = listeners;

  let target = 0;
  const readScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    target = frozen === null ? warp(max > 0 ? scrollY / max : 0) : clamp01(Number(frozen) || 0);
  };
  readScroll();
  let eased = target;
  let p = target;
  const pointer = { x: 0, y: 0 };
  const sway = { x: 0, y: 0, time: 0 };

  function updateOverlay(still: boolean) {
    for (const { el, window } of beats) {
      const alpha = windowAlpha(p, window);
      el.style.opacity = alpha.toFixed(3);
      el.style.translate = still ? '' : `0 ${(1 - alpha) * (p < window[1] ? 18 : -12)}px`;
    }
    const endAlpha = ss(0.955, 0.985, p);
    end.style.opacity = endAlpha.toFixed(3);
    end.style.visibility = endAlpha < 0.3 ? 'hidden' : 'visible';
    root.classList.toggle('at-end', endAlpha >= 0.3);
    meter.style.transform = `scaleX(${p.toFixed(4)})`;
    chapter.textContent = chapterAt(p);
    prompt.style.opacity = clamp01(1 - p * 30).toFixed(3);

    // The old text stays in place while it fades out.
    const captionText = captionAt(p);
    if (captionText) caption.textContent = captionText;
    caption.style.opacity = captionText ? '1' : '0';
    const status = tagAt(p);
    if (status) {
      tagText.textContent = status[2];
      tag.classList.toggle('illustration', status[3]);
    }
    tag.style.opacity = status ? '1' : '0';
  }

  let film: Film | null = null;
  let last = performance.now();
  let request = 0;
  function frame(now: number) {
    request = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    const still = reducedMotion.matches;
    if (still || frozen !== null) {
      eased = p = target;
    } else {
      // Two-stage damping eases into and out of every move.
      const speed = mobile ? 3.6 : 2.8;
      eased += (target - eased) * (1 - Math.exp(-speed * dt));
      p += (eased - p) * (1 - Math.exp(-speed * 1.6 * dt));
    }
    sway.time += dt * (still ? 0.35 : 1);
    sway.x += (pointer.x - sway.x) * (1 - Math.exp(-3 * dt));
    sway.y += (pointer.y - sway.y) * (1 - Math.exp(-3 * dt));
    updateOverlay(still);
    audio.update(p);
    film?.render(p, dt, sway.time, still || frozen !== null ? null : sway);
  }
  request = requestAnimationFrame(frame);

  addEventListener('scroll', readScroll, { passive: true, signal });
  addEventListener(
    'resize',
    () => {
      readScroll();
      film?.resize();
    },
    { signal }
  );
  addEventListener(
    'pointermove',
    (e) => {
      pointer.x = (e.clientX / innerWidth) * 2 - 1;
      pointer.y = (e.clientY / innerHeight) * 2 - 1;
    },
    { passive: true, signal }
  );

  const showStill = () => {
    film?.dispose();
    film = null;
    root.classList.add('still');
    onLoad(100, true);
  };
  const stage = get('stage');
  root.classList.remove('still');
  import('./film.ts')
    .then(({ createFilm }) =>
      createFilm(stage, get, mobile, (percent) => {
        if (!signal.aborted) onLoad(percent, false);
      })
    )
    .then((ready) => {
      if (signal.aborted) return ready.dispose();
      film = ready;
      // The event does not bubble, so catch it on the way down to the canvas.
      stage.addEventListener('webglcontextlost', showStill, { capture: true, signal });
      onLoad(100, true);
    })
    .catch((error: unknown) => {
      if (signal.aborted) return;
      console.warn('The landing film cannot play here; showing the still version.', error);
      showStill();
    });

  return {
    toggleSound: () => audio.toggle(),
    dispose() {
      listeners.abort();
      cancelAnimationFrame(request);
      audio.dispose();
      film?.dispose();
      film = null;
    },
  };
}
