import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CreditsDialog } from './components/CreditsDialog.tsx';
import { createPlayer } from './ink/player.ts';
import './landing.css';

const GITHUB_URL = 'https://github.com/pritesh-4/Project_Aethon';

/**
 * The landing page: one ink picture that moves from night to dawn while the visitor
 * scrolls. A gold light, the signal, falls into a sea drawn from a real recording, and a
 * small boat finds it. React renders the text; `ink/player.ts` draws the picture and fades
 * each text by its `data-window` (fade in from, to, fade out from, to).
 */
export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const credits = useRef<HTMLDialogElement>(null);
  const player = useRef<ReturnType<typeof createPlayer>>(null);
  const [picture, setPicture] = useState<'loading' | 'drawn' | 'missing'>('loading');
  const [sound, setSound] = useState(false);

  useEffect(() => {
    if (!root.current) return;
    const p = createPlayer(root.current, (drawn) => setPicture(drawn ? 'drawn' : 'missing'));
    player.current = p;
    return () => p.dispose();
  }, []);

  return (
    <div className="ink-story" ref={root} data-picture={picture}>
      <canvas className="stage" data-ink="stage" aria-hidden="true" />

      <header>
        <a
          className="wordmark"
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          AETHON
        </a>
        <nav aria-label="Landing page">
          <button
            type="button"
            aria-pressed={sound}
            onClick={() => void player.current?.toggleSound().then(setSound)}
          >
            {sound ? 'Sound on' : 'Sound off'}
          </button>
          <Link to="/overview">Skip to the app</Link>
        </nav>
      </header>

      <main id="top">
        <section className="beat night" data-window="-1,-0.5,0.055,0.095">
          <h1>AETHON</h1>
          <p>It finds the odd signal in a radio telescope recording, and brings it to you.</p>
        </section>
        <section className="beat fall" data-window="0.195,0.23,0.29,0.325">
          <h2>The sky is loud.</h2>
          <p>Most of it is us. Satellites, phones and power lines talk over anything faint.</p>
        </section>
        <section className="beat sea" data-window="0.41,0.44,0.49,0.525">
          <h2>Everything lands in the same noise.</h2>
          <p>
            A telescope records it all at once. Each wave here is one radio channel, heard for 34
            seconds.
          </p>
        </section>
        <section className="beat boat" data-window="0.585,0.615,0.66,0.69">
          <h2>One line moves differently.</h2>
          <p>
            AETHON looks for the signal that drifts while the rest stays still. Our planet turns, so
            a source far beyond it slowly slides in pitch.
          </p>
        </section>
        <section className="beat app" data-window="0.77,0.79,0.83,0.855">
          <h2>You decide what it is.</h2>
          <p>
            Every find arrives with its evidence: how strong it is, how it drifts, how long it
            lasts. A person makes the call.
          </p>
        </section>
        <section className="beat dawn" data-window="0.945,0.98,2,3">
          <h2>See what doesn’t fit.</h2>
          <p>Bring a recording of your own, or start with a simulated one.</p>
          <div className="actions">
            <Link className="primary" to="/overview">
              Open the app
            </Link>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
        </section>
      </main>

      <footer data-window="0.965,0.995,2,3">
        <p>
          AETHON ranks unusual signals for human review. It has not found an extraterrestrial one.
        </p>
        <nav aria-label="More about AETHON">
          <Link to="/model">Method</Link>
          <Link to="/about">About</Link>
          <button type="button" onClick={() => credits.current?.showModal()}>
            Credits
          </button>
        </nav>
      </footer>

      <p className="note" data-ink="note" />
      <CreditsDialog ref={credits} />
    </div>
  );
}
