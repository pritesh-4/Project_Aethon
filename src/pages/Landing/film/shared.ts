import type * as THREE from 'three';

export type SurfaceName =
  'rock' | 'grit' | 'cracked' | 'concrete' | 'corrugated' | 'fine' | 'streaks';
export type SurfaceTextures = Record<SurfaceName, THREE.Texture>;

/** Robust z-scores of the real Green Bank crop, as z[time][frequency]. */
export interface GbtPlate {
  z: number[][];
}

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** Smoothstep from a to b. */
export const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export function canvas2d(
  width: number,
  height: number,
  options?: CanvasRenderingContext2DSettings
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', options);
  if (!ctx) throw new Error('2D canvas is not available');
  return ctx;
}
