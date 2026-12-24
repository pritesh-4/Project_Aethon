# AETHON: Goals and Scope

A radio file goes in, the whole file is searched, and every candidate comes out with evidence a scientist can check.

> These are the original aims, kept as they were set. They are not a list of finished features: the [README](../README.md) says what works and how well. Plans that changed are in [decisions.md](decisions.md). The main differences today:
>
> - The blc1 case study uses simulated data, not the recording (ADR-007).
> - Neural networks take no part in the score (ADR-007).
> - The benchmark adds signals to simulated noise, not to real telescope data.
> - The offline demos are a simulated ON/OFF set, a simulated beacon and a small crop of a real Green Bank recording (ADR-012).

## 1. Vision

**AETHON** is an instrument-grade radio astronomy analysis console and neural candidate discovery system. Built for rigorous SETI (Search for Extraterrestrial Intelligence) investigation, it bridges the gap between raw gigabyte-scale telescope filterbank data and actionable scientific intelligence. AETHON ingests real observations from the Breakthrough Listen Open Data Archive (Green Bank and Parkes telescopes), isolates anomalous narrowband drifting signals, performs interactive Doppler drift-rate estimation and de-Doppler correction, mitigates Radio Frequency Interference (RFI) via explainable multi-cadence logic, scores candidates through layered physical, statistical, and neural models, and generates publication-grade scientific dossiers—all while maintaining uncompromising scientific honesty and the disciplined _Direction H_ (Paper Research Desk + Midnight Instrument) aesthetic.

---

## 2. Goals

1. **Real Radio Astronomy Ingestion & Normalization:**
   - Ingest offline Breakthrough Listen `.fil` (filterbank) and `.fits` observations from the Green Bank Telescope (GBT) and Parkes Observatory.
   - Decouple raw file formats from the UI via a normalized backend representation preserving observation ID, target coordinates (RA/Dec), telescope metadata, channel resolution, frequency bounds, and raw data provenance.

2. **Flagship Case Study (BLC1 Proxima Centauri):**
   - Provide an end-to-end case study of the Breakthrough Listen Candidate 1 (BLC1) signal detected toward Proxima Centauri.
   - Walk evaluators through initial anomaly detection, drifting tone isolation, cadence/off-target comparison, RFI characterization, and explainable disposition as terrestrial interference.

3. **Controlled Synthetic Benchmark Mode (`setigen`):**
   - Support controlled signal injection using `setigen` (custom center frequency, drift rate, SNR, chirp, and modulation) into real telescope background noise.
   - Quantifiably measure and report detection sensitivity, candidate recovery rate, drift-rate error, and SNR limits against known ground truth.

4. **Interactive Doppler & Spectral Analysis:**
   - Detect and estimate carrier drift rates ($Hz/s$) across time-frequency waterfalls.
   - Provide interactive client-side and backend de-Doppler drift correction controls, allowing researchers to adjust drift slope in real time and inspect uncorrected vs. corrected signal profiles.

5. **Explainable RFI Mitigation & Cadence Verification:**
   - Implement deterministic and probabilistic RFI mitigation distinguishing persistent local transmitters, broadband RFI, moving satellite signatures, and on/off target cadence behavior (ABACAD observing patterns).
   - Downgrade candidates with plain-language, audit-traceable scientific rationale (e.g., recurrence in off-target beam, zero drift rate, matches local terrestrial band).

6. **Layered Intelligence & Transparent Scoring:**
   - Implement a modular 3-tier scoring architecture:
     - **Tier 1:** Deterministic physics & signal-processing metrics (SNR, narrowbandness, drift consistency, temporal persistence).
     - **Tier 2:** Statistical anomaly scoring (Isolation Forest / robust outlier scoring).
     - **Tier 3:** Lightweight neural spectrogram classification (PyTorch CNN confidence).
   - Combine into a transparent, documented composite formula where neural networks never have sole authority over scientific disposition.

7. **Structured Candidate Triage & Scientific PDF Dossier:**
   - Elevate detections into structured scientific case files (Identity, Physical Properties, Observational Context, Multi-Factor Intelligence, Spectrogram Evidence, and Disposition).
   - Generate exportable, high-fidelity PDF scientific research dossiers containing raw provenance, calibration metadata, and high-resolution spectral plots.

8. **Deterministic, Offline-Reliable Technical Demo:**
   - Package a curated offline demo bundle containing real GBT/BLC1 slices and controlled synthetic benchmarks.
   - Ensure the entire 3-minute technical narrative is deterministic, fast (<1s load times), and immune to network outages.

---

## 3. Non-Goals (Scope Edges)

- **No User Auth / Accounts:** No login walls, OAuth, user registration, multi-tenancy, or team permissions.
- **No Commercial SaaS Infrastructure:** No billing, Stripe, subscription tiers, analytics trackers, or enterprise RBAC.
- **No Cloud Cluster Orchestration:** No Kubernetes, Celery clusters, AWS/GCP provisioning, or distributed object store complexity.
- **No Real-Time Telescope Hardware Control:** AETHON is a post-acquisition signal processing and analysis console, not a telescope mount or receiver controller.
- **No Unscientific Claims:** No "Aliens Detected" banners or clickbait alerts. Every finding must be described with probabilistic terms (`anomalous candidate`, `high-confidence candidate`, `likely RFI`, `unresolved`).
- **No Premature GPU/WASM Optimization:** Build a clean, profile-driven CPU Python/NumPy pipeline first. Client-side WASM or WebGPU will only be introduced if measured profiling reveals a critical bottleneck.
- **No Direct LaTeX Toolchain Dependency:** PDF dossier generation must use headless Chromium / PDFKit / ReportLab rather than requiring users to install a heavy TeX Live distribution.

---
