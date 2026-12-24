# AETHON

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Python](https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-emerald.svg?style=flat-square)](LICENSE)
[![Status: Research Prototype](https://img.shields.io/badge/Status-Research_Prototype-f59e0b?style=flat-square)](#limits)

![The landing page: a boat with a lantern leaves a gold line across an ink sea, beside the words "One line moves differently."](docs/images/landing.webp)

**[Open the live demo](https://aethon-eight-chi.vercel.app)** · [Get started](#get-started) · [How well it works](#how-well-it-works) · [Limits](#limits)

AETHON finds unusual signals in radio telescope recordings and sorts them for a person to review. You give it a file, it searches the whole file, and every candidate comes with evidence that you can check.

It is a research prototype. It does not decide what a signal is, and a high score is not evidence of extraterrestrial origin. AETHON has not found an extraterrestrial signal.

## What it does

- **Reads** `.fil`, `.h5` and radio `.fits` files. You can upload one, import one from the Breakthrough Listen archive or load a demo.
- **Searches** the whole file on the server with three detectors: a robust z-score, an Isolation Forest, and drift integration, which sums power along straight drift paths.
- **Measures** the drift rate of each signal in Hz/s, with its uncertainty.
- **Checks** for known interference: transmitter bands, clock harmonics, frequency combs of four or more carriers and signals without drift.
- **Compares** ON and OFF pointings. A signal that is still there when the telescope looks elsewhere does not come from the target.
- **Compares** the drift of a signal with the drift that the motion of the Earth alone would cause.
- **Looks** for look-alikes on request: other signals in the same file with the same or exactly the opposite drift, as ground equipment often makes them.
- **Ranks** candidates from 0 to 100 and shows how each score came about.
- **Records** your review and exports a dossier as JSON or PDF, or the candidate list as CSV.
- **Shows** everything stored on one page: a sky map, the frequencies covered, signal strength against drift, and what still needs a review.

![The evidence for one candidate: a spectrogram with a drifting line, its measured frequency, drift rate and strength](docs/images/analysis.webp)

_The evidence for one candidate, here from the simulated demo._

## The pages

| Page            | What you do there                                                          |
| --------------- | -------------------------------------------------------------------------- |
| **Overview**    | See all observations and candidates at a glance, and what needs a decision |
| **Discover**    | Upload a file, search the Breakthrough Listen archive or load a demo       |
| **Observe**     | Look through one observation and search it for signals                     |
| **Candidates**  | Sort, filter and compare what was found                                    |
| **Analysis**    | Check the evidence for one candidate and record your decision              |
| **ON/OFF test** | Compare pointings at the target with pointings away from it                |
| **Archive**     | Find a stored observation again                                            |

![The Overview page with a sky map, the review progress and the recent runs](docs/images/overview.webp)

Method, Case: blc1 and About explain how it works. Press <kbd>Ctrl</kbd> <kbd>K</kbd> to jump to any page, observation or candidate.

The blc1 page shows why the ON/OFF test alone is not enough, using simulated data modelled on the published case of [blc1](https://arxiv.org/abs/2111.06350).

## Get started

To look around first, open the [live demo](https://aethon-eight-chi.vercel.app). It is shared and has no accounts: anyone can see, change or delete what is stored there, so do not upload anything private. After a quiet time the server sleeps: the first visit then takes about a minute, and what was stored is gone.

To run AETHON yourself, you need Node.js 22 or newer and Python 3.11 or newer.

```bash
git clone https://github.com/pritesh-4/Project_Aethon.git
cd Project_Aethon
```

Start the backend:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS / Linux: source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --port 8000
```

Start the frontend in a second terminal, from the project folder:

```bash
npm install
npm run dev
```

Open http://localhost:5173. The API documentation is at http://localhost:8000/docs. The default settings work without any `.env` file.

### Try it without a file of your own

Open **Discover** and load one of the three demos. None of them needs an internet connection.

| Demo                      | What it is                                                   | What to expect                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Simulated ON/OFF set      | Six simulated files, alternately on and off a made-up target | A guide in five steps follows three signals: one passes every check, one fails the ON/OFF test, and one passes it but has look-alikes, as blc1 did |
| Green Bank, HIP 35136     | A small crop of a real recording                             | No candidates                                                                                                                                      |
| Synthetic drifting beacon | A simulated signal that drifts far faster than a real one    | One candidate in the High band                                                                                                                     |

Start with the ON/OFF set. All its signals are made up, so the one that passes every check is no detection either.

![Step 2 of the guide: the ON/OFF test shows one signal only on target and one that also appears off target](docs/images/guide.webp)

_Step 2 of the guide. The second signal also appears when the telescope points away, so its score falls._

## How well it works

`backend/scripts/run_benchmark_evaluation.py` tests the detectors on 25 small simulated files: 15 contain a total of 17 signals, and 10 contain only noise.

| Detector                     | Signals found | Noise-only files with a flagged area |
| ---------------------------- | ------------- | ------------------------------------ |
| Robust z-score               | 17 of 17      | 2 of 10                              |
| Isolation Forest             | 14 of 17      | 3 of 10                              |
| Drift integration            | 17 of 17      | 0 of 10                              |
| All three together (default) | 17 of 17      | 3 of 10                              |

A flagged area alone does not become a candidate. In 40 larger files of pure noise with 64 time samples each, the full scan reported no signal on a flat band and none on a band whose sensitivity triples from one side to the other. It also reported none on a band that loses 95% of its sensitivity towards its edges; before a fix, 32 of those 40 files had false signals. The fix works from 64 time samples up: with 16 samples, 15 of 20 such files still had false signals. This covers one edge shape in simulated noise, not real recordings.

The drift rate was right for all 14 signals that have one, to within one channel over the length of the signal. The median error is 0.04 Hz/s and the mean 1.5 Hz/s, with channels 1000 Hz wide. The other 3 signals are bursts or broadband and are left out. Earlier versions of this page said 13 of 17: they counted those 3 and used a fixed limit of 0.5 Hz/s. The definition changed; the measurement did not get better.

Run the script to get the full results.

These are simulated signals in simulated noise. The numbers do not show how AETHON performs on real recordings, where interference is harder to tell apart.

## Limits

- `.fil` files with 1-, 2- or 4-bit samples cannot be read.
- Uploads are limited to 100 MB and archive imports to 80 MiB.
- The ON/OFF test reads at most the first 512 time samples of each pointing.
- The search for related signals at other frequencies, the step that explained blc1, covers one file at a time and only signals with the same or exactly the opposite drift. A look-alike that moves only two or three channels during the file can be missed, and unrelated signals can match by chance. The search does not change the score.
- Drift rates are as seen from the telescope. They are not corrected for the motion of the Earth. The Analysis page shows the drift that this motion alone would cause, if the file names the telescope, the sky position and the time.
- A short burst gets no drift rate, and a faint signal that is on for only part of the time may get none either.
- The shape of the receiver band can still produce false signals. In files with fewer than 64 time samples, steep band edges do so often. In longer files of simulated noise, 7 or 8 of 20 with a very sharp drop at the edges had some. So did all 20 files with a narrow bump in the sensitivity, and all 20 long files with ripples in it.
- In files with 64 time samples or more, short bursts at steep band edges are found less often when they are fainter than about 4 sigma. The rule that removes the false signals there causes this. Of 100 simulated bursts, 38 instead of 45 were found at 3 sigma and 1 instead of 6 at 2 sigma. At 4 sigma none were lost.
- The score weights are a judgement, not a calibration.
- The optional neural network found none of the benchmark signals, so it is off by default.
- There are no user accounts. Do not put the backend on the open internet without access control in front of it.

## Development

```bash
npm run check                     # format, lint, types, unit tests, build
npm run test:integration          # API and browser tests; needs the backend on port 8000 and Microsoft Edge

cd backend
pytest -n auto
ruff check . ; ruff format --check . ; mypy app
```

| Folder     | Contents                                                                                 |
| ---------- | ---------------------------------------------------------------------------------------- |
| `src/`     | Frontend: React, TypeScript, Vite, Tailwind CSS                                          |
| `backend/` | Backend: FastAPI, SQLite, NumPy, SciPy, scikit-learn ([details](backend/README.md))      |
| `tests/`   | Frontend, API and browser tests                                                          |
| `docs/`    | [Goals](docs/goals.md), [decisions](docs/decisions.md), [deployment](docs/deployment.md) |

## Credits

AETHON is an independent project. It builds on open data and software from [Breakthrough Listen](https://breakthroughinitiatives.org/initiative/1), [blimpy](https://github.com/UCBerkeleySETI/blimpy), [setigen](https://github.com/bbrzycki/setigen) and [Astropy](https://www.astropy.org/). The Green Bank demo is a crop of a Breakthrough Listen recording, and the waves on the landing page trace the same recording.

The landing page uses three public domain prints, cut into layers and recoloured:

- Katsushika Hokusai, [Under the Wave off Kanagawa](https://www.metmuseum.org/art/collection/search/45434), The Metropolitan Museum of Art
- Katsushika Hokusai, [South Wind, Clear Sky](https://clevelandart.org/art/1930.189), The Cleveland Museum of Art
- Utagawa Hiroshige, [Eight Views of Kanazawa at Night](https://clevelandart.org/art/1921.410), The Cleveland Museum of Art

## License

[MIT](LICENSE)
