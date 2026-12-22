import test from 'node:test';
import assert from 'node:assert/strict';
import { captionAt, tagAt, warp, windowAlpha } from '../src/pages/Landing/film/timeline.ts';

test('Landing film: scrolling moves the film from start to end without going back', () => {
  assert.equal(warp(0), 0);
  assert.equal(warp(1), 1);
  assert.equal(warp(-0.5), 0);
  assert.equal(warp(1.5), 1);
  let last = 0;
  for (let i = 1; i <= 1000; i++) {
    const p = warp(i / 1000);
    assert.ok(p > last, `the film must move forward at scroll ${i / 1000}`);
    last = p;
  }
});

test('Landing film: a text fades in, holds and fades out', () => {
  const window = [0.2, 0.3, 0.4, 0.5];
  assert.equal(windowAlpha(0.1, window), 0);
  assert.ok(Math.abs(windowAlpha(0.25, window) - 0.5) < 1e-9);
  assert.equal(windowAlpha(0.35, window), 1);
  assert.ok(Math.abs(windowAlpha(0.45, window) - 0.5) < 1e-9);
  assert.equal(windowAlpha(0.6, window), 0);
});

test('Landing film: simulated scenes are labelled as illustrations, real ones are not', () => {
  for (const p of [0.4, 0.68, 0.79, 0.89]) {
    assert.deepEqual(tagAt(p)?.slice(2), ['Illustration', true], `film position ${p}`);
  }
  assert.deepEqual(tagAt(0.1)?.slice(2), ['Real sky data', false]);
  assert.deepEqual(tagAt(0.52)?.slice(2), ['Real telescope data', false]);
  assert.match(captionAt(0.1), /CC BY-SA 4\.0/, 'the sky image needs its licence on screen');
  assert.match(captionAt(0.68), /not a detection/);
});
