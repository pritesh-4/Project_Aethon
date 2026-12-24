# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

AETHON is a research prototype that finds and triages anomalous radio signals: a React 19 + Vite SPA (repo root) over a FastAPI + SQLite scientific backend (`backend/`). Users ingest `.fil` / `.fits` / `.h5` observations, screen them for anomalies, measure Doppler drift, and review the resulting candidates.

## Commands

Frontend (repo root):

```bash
npm run dev            # Vite on :5173, proxies /api to 127.0.0.1:8000
npm run check          # format:check + lint + typecheck + test:unit + build (same steps as ci.yml)
npm run test:unit      # offline tests, no backend needed
npm run test:e2e       # Playwright; starts backend and Vite itself if they aren't running; needs Microsoft Edge
npm run test:integration   # connectivity + e2e; run with a backend on :8000

# Single file / single test (Node's built-in runner, not Vitest or Jest)
node --experimental-strip-types --test tests/api_client.test.ts
node --experimental-strip-types --test --test-name-pattern="Demo mode" tests/api_client.test.ts
```

New frontend test files must be added by name to `test:unit:offline` or `test:integration` in `package.json`; there is no glob. Integration tests **skip** when the backend is unreachable unless `REQUIRE_BACKEND=true` is set.

Backend (from `backend/`, venv at `backend/.venv`, Python 3.11+; CI uses 3.11):

```bash
pip install -e ".[dev]"        # add ".[cnn]" for the PyTorch detectors
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload    # docs at /docs
ruff check . ; ruff format --check . ; mypy app
pytest -n auto                 # parallel; plain pytest also works
pytest tests/test_api_slice.py -k filterbank
```

Verification scripts in `backend/scripts/`: `run_overall_verification.py` (runs every gate), `run_benchmark_evaluation.py`, `verify_scientific_pipeline.py`. They write JSON reports to `reports/` or `backend/reports/`; both are gitignored.

## Backend architecture

`app/main.py:create_app(custom_settings)` builds the app, creates both SQLite schemas at startup, and maps each domain's exception base class (`IngestionError`, `RepresentationError`, `DetectionError`, `AnalysisError`, `CandidateError`) to the `ApiErrorResponse` shape the frontend expects. Raise a domain exception from services instead of `HTTPException`. `ProcessingError` has no handler of its own.

Each pipeline stage is a package with a service that can be called without HTTP:

```
ingestion → storage → representation → processing (RFI/quality) → detection → analysis (drift) → candidates
```

- `representation/` defines the contract everything downstream relies on: `values[time_index][frequency_index]`, frequency strictly **ascending in Hz** (descending source files are reversed), time in seconds from observation start, half-open index ranges. Reads are memory-mapped and bounded by `MAX_SLICE_CELLS`.
- `pipeline/` runs the whole analysis on the server. `runner.py:RunManager` executes runs one at a time on a worker thread, keeps their state in SQLite, and re-queues unfinished runs after a restart. `run.py` goes from file to scored candidates; `scan.py` covers the whole file in overlapping tiles. The browser only starts a run and polls it (`/api/observations/{id}/runs`); `/api/runs` lists the runs of all observations.
- `pipeline/cadence.py` compares ON and OFF pointings (`POST /api/cadences`); `pipeline/blc1.py` builds the simulated blc1 walkthrough (`GET /api/case-studies/blc1`).
- `pipeline/earth_motion.py` compares a candidate's drift with the one the Earth's motion causes, and `pipeline/look_alikes.py` searches its file for the same or the opposite drift. Both only inform the reviewer and never change the score.
- `datasets/on_off_set.py` generates the simulated ON/OFF demo. `tests/test_on_off_set.py` fixes what each of its signals teaches: if a detector change breaks it, explain the change instead of adjusting the data. `src/lib/guide.ts` finds the files by their names, so change both together.
- `detection/` combines a MAD z-score baseline, an Isolation Forest (fits in situ, skipped below 10 windows) and drift integration (`processing/dedoppler.py`), whose SNR is in sigma, not dB. Dim, constant windows are no hit, but only from 64 rows up (`MIN_ROWS_FOR_CONSTANCY`), because shorter files would lose faint signals. The PyTorch autoencoder is opt-in through config and needs a local checkpoint. The CNN classifier is used only by its training script and tests.
- `candidates/` groups overlapping regions, scores the evidence, and enforces the review transitions in `review.py:VALID_TRANSITIONS`. Assessments are versioned. Scoring caps a candidate in the Low band when it lacks both drift coherence and temporal persistence.
- `POST /api/candidates` takes a region picked by hand; the server measures its evidence from the file, so clients never send evidence.
- `synthetic/` generates benchmarks with ground truth. Detectors must never see that ground truth; only the `evaluation.py` modules import it.

### Data directories

Relative storage settings such as `DB_PATH` resolve against `backend/`, whatever the launch folder, so the default is always `backend/data/`.

`tests/conftest.py` gives every test its own temporary storage and fake DNS. `tests/helpers.py` generates valid `.fil` and FITS files.

## Frontend architecture

- `src/lib/api.ts` is the only HTTP layer. It normalises every failure to `ApiErrorPayload` and rejects HTML responses as `HTML_ROUTING_FALLTHROUGH`.
- `src/types/schemas.ts` mirrors the backend Pydantic models by hand, so change both together. `api.ts` checks replies against these Zod schemas and rejects a mismatch as `INVALID_RESPONSE`.
- `tests/` import `src/lib/api.ts` and `schemas.ts` directly in Node, which cannot resolve the `@/` alias. In those two files, use `@/` only for `import type`, and read env vars through `getEnvVar`. Imports elsewhere include the `.ts` / `.tsx` extension.
- Pages live in `src/pages/<Name>/` with their own `components/` and `types.ts`, lazy-loaded from `src/app/router.tsx`.
- The landing page is one ink picture on a 2D canvas that moves from night to dawn with the scroll. In `src/pages/Landing/ink/`, `player.ts` turns the scroll into a story position (0 to 1) and fades the texts by their `data-window`; `scene.ts` joins `night.ts`, `sea.ts` and `dawn.ts`; `timeline.ts` holds pacing, still frames and labels. `/?p=0.5` freezes one frame for inspection. Reduced motion shows six stills, and without a canvas the text plays over a gradient. The sea is a real recording and the boat's wake must meet the signal in `public/landing/ink/app.webp`: after replacing that screenshot, update `PLOT` in `scene.ts` and `SIGNAL` in `sea.ts`. Simulated scenes keep their label in `noteAt`, and new art needs an entry in the Credits dialog.
- `/analysis/:signalId` accepts a candidate ID or an observation ID: it tries the candidate first, then the observation.
- `src/lib/records.ts` is the one shared store of observations, candidates and runs. Pages, the top bar and the Ctrl+K palette read it through `useRecords` / `useFreshRecords`; after a change, update it with `putCandidate`, `putObservation` or `refreshRecords` instead of keeping a copy.
- View state (filters, sorting, the open record, the section) lives in the address through `src/lib/useUrlState.ts`, so every view can be linked.
- Build pages from `src/components/ui/` (`Button`, `controls`, `DataTable`, `SidePanel`, `Section`, `states`) and `PageHeader`. Method, blc1 and About are lists of sections shown by `Reader.tsx`. Charts are hand-written SVG in `src/components/charts/`; there is no chart library.
- `src/lib/{api,candidates,cadence,earthMotion,guide,keys,lookAlikes,records,runs,sky,sort,spectrogram,observations}.ts` are imported by Node tests too, so they need relative runtime imports.
- `src/components/Guide.tsx` is the five-step guide through the ON/OFF demo, shown while `?guide=1..5` is in the address; `src/lib/guide.ts` holds its logic.
- Design tokens are in the `@theme` block of `src/index.css`: a warm paper workspace with dark "instrument" viewports for signal data. IBM Plex Sans is the only text face; `font-mono` is for IDs and measured values.

## Scientific integrity rules

From `backend/README.md` and `docs/decisions.md`; several are covered by tests:

- Missing measurements stay `null` through the API and UI. Never substitute zeros or invented values.
- Raw observation files and arrays are immutable; transformations return new arrays and are logged.
- Scores are triage heuristics. Never present them as probabilities or as evidence of extraterrestrial origin, and never let neural network output alone decide a candidate's disposition.
- Synthetic data must be labelled as synthetic, and the UI must show an action as done only after the backend confirms it.

## Deployment

The frontend deploys to Vercel. `vercel.json` rewrites everything except `/api/` to `index.html`, so hosted builds need `VITE_API_BASE_URL` pointing at the separately hosted backend, whose `CORS_ORIGINS` must include the frontend origin. See `docs/deployment.md`.

## Project conventions and docs

- Commits use `type(scope): description`. Goals and scope are in `docs/goals.md`, design decisions in `docs/decisions.md`.
- `docs/goals.md` lists aims, not finished features. The About page (`src/pages/About/data/dossierData.ts`) and the READMEs state what works and quote benchmark results; update them when the detectors or scoring change.
