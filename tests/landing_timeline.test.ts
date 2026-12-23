import test from 'node:test';
import assert from 'node:assert/strict';
import {
  nearestStill,
  noteAt,
  SCENES,
  track,
  warp,
  windowAlpha,
} from '../src/pages/Landing/ink/timeline.ts';

test('Landing story: scrolling moves it from start to end without going back', () => {
  assert.equal(warp(0), 0);
  assert.equal(warp(1), 1);
  assert.equal(warp(-0.5), 0);
  assert.equal(warp(1.5), 1);
  let last = 0;
  for (let i = 1; i <= 1000; i++) {
    const p = warp(i / 1000);
    assert.ok(p > last, `the story must move forward at scroll ${i / 1000}`);
    last = p;
  }
});

test('Landing story: a text fades in, holds and fades out', () => {
  const window = [0.2, 0.3, 0.4, 0.5];
  assert.equal(windowAlpha(0.1, window), 0);
  assert.ok(Math.abs(windowAlpha(0.25, window) - 0.5) < 1e-9);
  assert.equal(windowAlpha(0.35, window), 1);
  assert.ok(Math.abs(windowAlpha(0.45, window) - 0.5) < 1e-9);
  assert.equal(windowAlpha(0.6, window), 0);
});

test('Landing story: a track holds its ends and passes through its keys', () => {
  const keys: [number, number][] = [
    [0.2, 10],
    [0.4, 30],
    [0.6, 20],
  ];
  assert.equal(track(0, keys), 10);
  assert.ok(Math.abs(track(0.3, keys) - 20) < 1e-9);
  assert.equal(track(0.4, keys), 30);
  assert.equal(track(1, keys), 20);
});

test('Landing story: with reduced motion every scene is reachable by scrolling', () => {
  const seen = new Set<number>();
  for (let i = 0; i <= 200; i++) seen.add(nearestStill(warp(i / 200)));
  assert.deepEqual(
    [...seen],
    SCENES.map((scene) => scene.still)
  );
});

test('Landing story: simulated and real parts are labelled', () => {
  assert.equal(noteAt(0.03), 'Illustration');
  assert.match(noteAt(0.46), /real Green Bank Telescope recording/);
  assert.match(noteAt(0.635), /simulated gold signal/);
  assert.match(noteAt(0.8), /simulated signal/);
});
