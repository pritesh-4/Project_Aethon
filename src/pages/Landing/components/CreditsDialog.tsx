import type { Ref } from 'react';

/** Sources and licences. The sky image and the telescope data require this credit. */
export function CreditsDialog({ ref }: { ref: Ref<HTMLDialogElement> }) {
  return (
    <dialog ref={ref} aria-labelledby="credits-title">
      <form method="dialog">
        <button type="submit">Close</button>
      </form>
      <h2 id="credits-title">Credits and data</h2>
      <p>Everything on this page is either real data or labelled as an illustration.</p>

      <h3>Real data and imagery</h3>
      <ul>
        <li>
          Milky Way: 360° render from Gaia EDR3 by Kevin M. Loch (bsrender), ESA/Gaia/DPAC,{' '}
          <a
            href="https://commons.wikimedia.org/wiki/File:Milky_Way_360_equirectangular_rendering_with_foreground_stars_removed.png"
            target="_blank"
            rel="noreferrer"
          >
            CC BY-SA 4.0
          </a>
          . Resized and recompressed, then dimmed and tinted while drawing.
        </li>
        <li>
          Stars: Hipparcos catalogue positions, magnitudes and colours via d3-celestial
          (BSD-3-Clause), drawn to magnitude 8.
        </li>
        <li>
          Earth by day, night lights, clouds and ocean mask: NASA imagery (public domain), via the
          earth-visualization package.
        </li>
        <li>
          Telescope recording: Green Bank Telescope observation of HIP 35136, Breakthrough Listen /
          UC Berkeley SETI Research Center filterbank tutorial (GPL-3.0). Cropped to 1340.0–1340.2
          MHz and 32 integrations of 1.07 s, bandpass divided out, shown as robust z-scores.
        </li>
        <li>
          Surface detail: CC0 normal maps from the pmndrs assets collection (rock, gravel, concrete,
          cracked ground, corrugated and brushed metal).
        </li>
      </ul>

      <h3>Illustrations</h3>
      <ul>
        <li>The radio dish, its site and the displays are models, not a specific observatory.</li>
        <li>
          The satellites, the plain of signals, the gold drifting trace and the candidate are
          simulated.
        </li>
        <li>
          The Isolation Forest display runs the real algorithm on toy points in your browser. Its
          split counts are computed.
        </li>
      </ul>
    </dialog>
  );
}
