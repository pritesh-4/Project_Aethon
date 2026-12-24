# AETHON: Architecture Decisions

---

## ADR-001: Visual Identity Refoundation (Direction H)

- **Date:** 2026-10-08
- **Context:** Previous interface felt generic, robotic, and over-stylized with neon copper/graphite accents.
- **Decision:** Adopted Direction H (_Hybrid Scientific Editorial + Observatory Instrument_). Warm Paper Research Desk (`#F4F1EA`) with deep Midnight Instrument Viewports (`#0D141A`) for high-contrast astronomical visualizations.
- **Consequences:** Restored human scientific feel, zero copper tokens, 3-tier typography (Source Sans 3, Newsreader, IBM Plex Mono).

---

## ADR-002: Python/FastAPI Backend for Scientific Computation

- **Date:** 2026-10-09
- **Context:** Real astronomical filterbanks (`.fil`) and FITS files require specialized numerical libraries (`blimpy`, `astropy`, `scipy`).
- **Decision:** Introduce a lightweight Python/FastAPI backend service for data ingestion, STFT generation, Doppler estimation, and `setigen` benchmarks.
- **Consequences:** Frontend remains completely format-agnostic, receiving normalized spectral slices and JSON metadata.

---

## ADR-003: Flagship BLC1 Case Study with Terrestrial RFI Disposition

- **Date:** 2026-10-09
- **Context:** Need a realistic astronomical demonstration that avoids sensationalism or fake "aliens found" claims.
- **Decision:** Feature the Breakthrough Listen Candidate 1 (BLC1) Proxima Centauri dataset as the flagship case study, demonstrating that AETHON properly triages it down to terrestrial interference via on/off cadence analysis.
- **Consequences:** Establishes deep scientific honesty and builds evaluator trust.

---

## ADR-004: Layered 3-Tier Candidate Scoring Architecture

- **Date:** 2026-10-09
- **Context:** Pure black-box deep learning models are uninterpretable and prone to false positives on out-of-distribution noise.
- **Decision:** Separate scoring into:
  1. Deterministic physical measurements (SNR, bandwidth, persistence, drift)
  2. Statistical anomaly score (Isolation Forest)
  3. Lightweight CNN spectrogram confidence
     Never allow neural network output alone to determine scientific disposition.
- **Consequences:** Full explainability and defensible scoring metrics during live demonstrations.

---

## ADR-005: Offline-Reliable Demo Packaging

- **Date:** 2026-10-09
- **Context:** Live technical evaluations and peer demonstrations cannot tolerate external API timeouts or slow multi-gigabyte downloads.
- **Decision:** Bundle and cache sample GBT/Parkes filterbank slices and precomputed results locally, enabling 100% offline execution of the 3-minute rehearsed presentation.
- **Consequences:** Guaranteed sub-second responsiveness and zero presentation failure risk.

---

## ADR-006: Whole-File Analysis on the Server

- **Date:** 2026-12-22
- **Context:** The browser drove the analysis stage by stage and only covered the start of a file. Two of the detectors flagged up to 30% of pure noise.
- **Decision:** The server scans the whole file in overlapping tiles as a background run. Thresholds are set on pure noise. Drift integration is added as a third detector.
- **Consequences:** Results no longer depend on an open browser tab, and false alarms are rare. The faintest signals are missed more often than before. The backend has to stay a single process.

---

## ADR-007: What the Case Study and the Neural Networks Are Used For

- **Date:** 2026-12-22
- **Context:** ADR-003 planned to use the blc1 recording, and ADR-004 planned a CNN score.
- **Decision:** The case study uses simulated data modelled on the published papers and says so. The CNN takes no part in scoring, and the autoencoder is off by default because it found none of the benchmark signals.
- **Consequences:** No large download is needed. The third tier of ADR-004 stays empty until a model beats the simple detectors on the benchmark.

---

## ADR-008: One System for the App Pages

- **Date:** 2026-12-23
- **Context:** Each page had its own header, cards, buttons and typed-in colours, and a record looked different on every page. The three typefaces of ADR-001 competed.
- **Decision:** The palette of ADR-001 stays. IBM Plex Sans replaces Source Sans 3 and Newsreader; IBM Plex Mono is only for IDs and measured values. All pages share one header, table, side panel and set of controls. An Overview page draws the stored records, and the filters and the open record are kept in the address.
- **Consequences:** Charts are plain SVG, so Recharts is gone. The Overview needs `GET /api/runs`, so the backend has to be deployed together with the frontend.

---

## ADR-009: The Landing Page Is a 2D Ink Story

- **Date:** 2026-12-23
- **Context:** The landing page was a three.js film. It needed a graphics card, showed a plain still image without one, and did not look like the rest of the app.
- **Decision:** One 2D canvas draws a continuous ink picture in the app's colours, built from three public-domain Japanese prints and drawn layers. A gold light, the signal, links every scene. The waves trace a real recording, and the last night scene shrinks into a real screenshot of the app.
- **Consequences:** three.js is gone, and the picture no longer needs a graphics card. The screenshot has to be retaken when the Analysis page changes visibly.

---

## ADR-010: The Earth's Motion Is Shown, Not Scored

- **Date:** 2026-12-24
- **Context:** A drift rate alone says little. A distant transmitter of constant frequency still drifts for us, because the telescope moves with the Earth.
- **Decision:** The server computes this drift from the telescope, the sky position and the time in the file. The Analysis page shows it next to the measured one and says whether they agree within the uncertainty. If something is missing, it says what. The result does not change the score.
- **Consequences:** Agreement is not evidence of origin, because a transmitter can have a drift of its own. Files without a known telescope or position get no comparison.

---

## ADR-011: Look-Alikes Are Searched on Request, in One File

- **Date:** 2026-12-24
- **Context:** blc1 passed the ON/OFF test. It was explained by related signals at other frequencies, some with the opposite drift.
- **Decision:** A person can search the file of a candidate for signals with the same or exactly the opposite drift. The result is a list for that person and does not change the score. The allowance for rounding is wide, because a wrong "none found" makes a signal look cleaner than it is.
- **Consequences:** Unrelated signals match by chance more often: 730 instead of 546 of 5,760 simulated ones. Missed pairs fell from 3.3% to 0.7%. Relatives outside the file are not found.

---

## ADR-012: The Main Demo Is a Simulated ON/OFF Set with a Guide

- **Date:** 2026-12-24
- **Context:** The beacon demo drifts by about 30 kHz per second, far faster than any real signal, and a single file cannot show the ON/OFF test.
- **Decision:** Six simulated files have the resolution of real Breakthrough Listen files. A guide in five steps follows three signals: one passes every check, one fails the ON/OFF test, and one passes it but has look-alikes. A test fixes these outcomes on the unchanged pipeline.
- **Consequences:** The detectors must not be tuned to the demo. A change that breaks its test has to be explained, not hidden by new demo data.

---

## ADR-013: Rules That Remove Hits Need Enough Data

- **Date:** 2026-12-24
- **Context:** Steep band edges made false hits in 32 of 40 noise files with 64 time samples. A rule that drops dim, constant windows removes them. With 16 samples, the length of many Breakthrough Listen files, it also dropped most faint signals at the edges. The rule for frequency combs matched up to 11% of random sets of carriers.
- **Decision:** The band-edge rule works only from 64 time samples up. A comb needs four carriers in line and must fit better than chance allows.
- **Consequences:** Short files keep their false hits at steep edges: a person can reject a false hit, but nobody sees a signal that was dropped. A real comb of three carriers is not marked. All of this was measured on simulated data only.
