import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CreditsDialog } from './components/CreditsDialog.tsx';
import { createPlayer } from './film/player.ts';
import './landing.css';

const GITHUB_URL = 'https://github.com/pritesh-4/Project_Aethon';

const PIPELINE = [
  'Read .fil, .h5 and FITS',
  'Scan the whole file',
  'Three detectors',
  'Drift rate',
  'Interference checks',
  'Score 0–100',
  'Human review',
];

/**
 * The landing film: scrolling moves a camera from a radio dish under the real sky,
 * past Earth at night, over a plain of signals, to one candidate. React renders the
 * text; `film/player.ts` fades it (`data-window` = fade in from, to, fade out from, to)
 * and draws the scenes. Every scene is real data or labelled as an illustration.
 */
export default function LandingPage() {
  const root = useRef<HTMLDivElement>(null);
  const credits = useRef<HTMLDialogElement>(null);
  const player = useRef<ReturnType<typeof createPlayer>>(null);
  const [load, setLoad] = useState({ percent: 0, done: false });
  const [sound, setSound] = useState(false);

  useEffect(() => {
    if (!root.current) return;
    const p = createPlayer(root.current, (percent, done) => setLoad({ percent, done }));
    player.current = p;
    return () => p.dispose();
  }, []);

  return (
    <div className="film" ref={root}>
      <div className={load.done ? 'loader done' : 'loader'} role="status">
        <p className="wordmark">AETHON</p>
        <p>{load.done ? 'Ready' : `Loading the sky · ${load.percent}%`}</p>
        <div className="load-bar">
          <i style={{ transform: `scaleX(${load.percent / 100})` }} />
        </div>
      </div>

      <div className="stage" data-film="stage" aria-hidden="true" />

      <header>
        <div className="bar">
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
          <div className="chapter" data-film="chapter" />
          <nav aria-label="Landing page">
            <button
              type="button"
              aria-pressed={sound}
              onClick={() => void player.current?.toggleSound().then(setSound)}
            >
              {sound ? 'Sound on' : 'Sound off'}
            </button>
            <button type="button" onClick={() => credits.current?.showModal()}>
              Credits
            </button>
            <Link className="skip" to="/observatory">
              Observatory
            </Link>
          </nav>
        </div>
        <div className="meter">
          <i data-film="meter" />
        </div>
      </header>
      <div className="tag" data-film="tag">
        <b />
        <span data-film="tagText" />
      </div>

      <main id="top">
        <section className="beat top" data-window="0.08,0.115,0.155,0.185">
          <h2>The sky is full of signals</h2>
          <p>Satellites, phones, radar and distant stars all give off radio waves.</p>
        </section>
        <section className="beat low" data-window="0.205,0.235,0.29,0.325">
          <h2>Most of them are known</h2>
          <p>Satellites and ground transmitters leave patterns that telescopes see all the time.</p>
        </section>
        <section className="beat top" data-window="0.37,0.4,0.455,0.49">
          <h2>The challenge isn’t finding signals</h2>
          <p>It is finding the one worth looking at.</p>
        </section>
        <section className="beat top" data-window="0.62,0.65,0.71,0.745">
          <h2>What doesn’t fit?</h2>
          <p>
            The familiar signals fade. One trace, drifting slowly in frequency, differs from
            everything around it.
          </p>
        </section>
        <section className="beat top method" data-window="0.75,0.765,0.81,0.83">
          <h2>Aethon looks for the difference</h2>
          <p>
            It compares each part of a recording with the rest, then brings forward what stands out.
          </p>
          <ol aria-label="What AETHON does">
            {PIPELINE.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
        <section className="card" data-window="0.845,0.87,0.93,0.95">
          <p className="note">Illustrative candidate</p>
          <h2>Look closer</h2>
          <p>An anomaly is not an answer. It is a reason to look closer.</p>
          <dl>
            <div>
              <dt>Drift rate</dt>
              <dd>−0.32 Hz/s</dd>
            </div>
            <div>
              <dt>Lasts</dt>
              <dd>180 s</dd>
            </div>
            <div>
              <dt>Interference rules</dt>
              <dd>No match</dd>
            </div>
            <div>
              <dt>Review</dt>
              <dd>Not reviewed yet</dd>
            </div>
          </dl>
          <p className="note">Example values. A person reviews every candidate.</p>
        </section>

        <section className="end" data-film="end">
          <h1>AETHON</h1>
          <p>Observation instrument for the unclassified sky.</p>
          <div className="actions">
            <Link className="primary" to="/observatory">
              Open the app
            </Link>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
          <p className="note">
            AETHON ranks unusual signals for human review. It has not found an extraterrestrial one.
          </p>
        </section>
      </main>

      <div aria-hidden="true">
        <div className="label star" data-film="star">
          <Corners />
          <div className="text">
            <b>HIP 35136</b>A nearby Sun-like star in Lynx
            <br />
            Observed by the Green Bank Telescope
          </div>
        </div>
        <div className="label dot leo" data-film="leo">
          <div className="text">
            <b>Satellite downlinks</b>Low Earth orbit
          </div>
        </div>
        <div className="label dot" data-film="geo">
          <div className="text">
            <b>Geostationary belt</b>Steady in frequency
          </div>
        </div>
        <div className="label dot" data-film="ground">
          <div className="text">
            <b>Ground transmitters</b>Radio, radar, mobile networks
          </div>
        </div>
        <div className="label plate" data-film="plate">
          <div className="text">
            <b>Real data from the Green Bank Telescope</b>
            HIP 35136 · 1340.0–1340.2 MHz · 34 seconds
            <em>Nothing here stands above the noise. Most real data looks like this.</em>
          </div>
        </div>
        <div className="label forest" data-film="forest">
          <div className="text" data-film="forestText" />
        </div>
        <div className="label" data-film="lock">
          <Corners name="lockBox" />
        </div>
      </div>

      <div className="caption" data-film="caption" />
      <div className="prompt" data-film="prompt">
        Scroll to observe
        <i />
      </div>

      <CreditsDialog ref={credits} />
    </div>
  );
}

function Corners({ name }: { name?: string }) {
  return (
    <div className="corners" data-film={name}>
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}
