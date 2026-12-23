import type { Ref } from 'react';

const link = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);

/** Where the pictures and the recording come from, and what is drawn. */
export function CreditsDialog({ ref }: { ref: Ref<HTMLDialogElement> }) {
  return (
    <dialog ref={ref} aria-labelledby="credits-title">
      <form method="dialog">
        <button type="submit">Close</button>
      </form>
      <h2 id="credits-title">Credits</h2>

      <h3>Prints</h3>
      <p>All three are in the public domain. They were cut into layers and recoloured.</p>
      <ul>
        <li>
          Katsushika Hokusai,{' '}
          {link(
            'https://www.metmuseum.org/art/collection/search/45434',
            'Under the Wave off Kanagawa'
          )}
          . The Metropolitan Museum of Art.
        </li>
        <li>
          Katsushika Hokusai,{' '}
          {link('https://clevelandart.org/art/1930.189', 'South Wind, Clear Sky')} (Mount Fuji and
          the clouds). The Cleveland Museum of Art, CC0.
        </li>
        <li>
          Utagawa Hiroshige,{' '}
          {link('https://clevelandart.org/art/1921.410', 'Eight Views of Kanazawa at Night')} (the
          bay). The Cleveland Museum of Art, CC0.
        </li>
      </ul>

      <h3>Recording</h3>
      <p>
        The night waves trace a Green Bank Telescope observation of the star HIP 35136, from the
        Breakthrough Listen / UC Berkeley SETI Research Center filterbank tutorial (GPL-3.0). Each
        wave is one frequency between 1340.0 and 1340.2 MHz over 34 seconds. The steady part of each
        channel was removed, and the waves are smoothed and rock gently.
      </p>

      <h3>Illustration</h3>
      <p>
        The gold signal, the boat, the satellite, the wires and the dawn sea are drawn. The app
        picture is a real screenshot of a simulated test signal.
      </p>
    </dialog>
  );
}
