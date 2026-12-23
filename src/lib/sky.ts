const RAD = Math.PI / 180;

/**
 * Hammer projection of the sky (equal area) with 12 h in the middle and right ascension growing
 * to the left, as the sky is seen from below. The map spans -1 to 1 in x and -0.5 to 0.5 in y,
 * with y growing downwards.
 */
export function projectSky(raDeg: number, decDeg: number): { x: number; y: number } {
  const half = ((180 - raDeg) * RAD) / 2;
  const dec = decDeg * RAD;
  const scale = Math.sqrt(1 + Math.cos(dec) * Math.cos(half));
  return {
    x: (Math.cos(dec) * Math.sin(half)) / scale,
    y: -Math.sin(dec) / scale / 2,
  };
}

/** Galactic to equatorial coordinates (J2000), in degrees. */
export function galacticToEquatorial(l: number, b: number): { ra: number; dec: number } {
  const [poleRa, poleDec, node] = [192.85948, 27.12825 * RAD, 122.93192];
  const angle = (node - l) * RAD;
  const lat = b * RAD;
  const dec = Math.asin(
    Math.sin(poleDec) * Math.sin(lat) + Math.cos(poleDec) * Math.cos(lat) * Math.cos(angle)
  );
  const ra = Math.atan2(
    Math.cos(lat) * Math.sin(angle),
    Math.cos(poleDec) * Math.sin(lat) - Math.sin(poleDec) * Math.cos(lat) * Math.cos(angle)
  );
  return { ra: (ra / RAD + poleRa + 360) % 360, dec: dec / RAD };
}

export function formatRa(raDeg: number): string {
  const minutes = Math.round((raDeg / 15) * 60) % (24 * 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

export const formatDec = (decDeg: number): string =>
  `${decDeg < 0 ? '−' : '+'}${Math.abs(decDeg).toFixed(1)}°`;
