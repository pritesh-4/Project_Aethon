# AETHON backend

FastAPI service that reads radio observations, searches them for unusual signals and stores the candidates. For installation, see the [main README](../README.md#get-started).

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive API documentation: http://localhost:8000/docs

## How an analysis works

```
file → import → scan in tiles → join hits → measure drift → interference rules → score → review
```

1. **Import** (`ingestion/`) checks the file, computes its SHA-256 checksum and stores it unchanged.
2. **Slices** (`representation/`) return power as `values[time][frequency]`, with frequency ascending in Hz and time in seconds from the start.
3. **Scan** (`pipeline/scan.py`) covers the whole file in overlapping tiles and runs the detectors on each one. Hits that cross a tile edge are joined.
4. **Detectors** (`detection/`, `processing/dedoppler.py`):
   - a robust z-score over 11 features per 16 × 16 window
   - an Isolation Forest over the same features, fitted to the observation itself
   - drift integration, which sums power along straight paths

   From 64 time samples up, a window without a drift track is no hit if it is dimmer than the typical window and its channels stay at their usual level. This removes most false hits at the edges of the band, but not those at very sharp edges, bumps or ripples. Shorter files keep their false hits at steep edges, because a few samples cannot show what is usual for a channel. The rule was tested on simulated noise only.

5. **Drift** (`analysis/`) fits the frequency track of each hit and gives a rate with its uncertainty.
6. **Candidates** (`candidates/`) scores the evidence, applies the interference rules and keeps the review history.

`pipeline/runner.py` executes one run at a time on a worker thread and keeps its state in SQLite. The client starts a run and asks for its progress. Unfinished runs start again after a restart.

## API

All paths start with `/api`.

| Method      | Path                                                      | Purpose                                                            |
| ----------- | --------------------------------------------------------- | ------------------------------------------------------------------ |
| GET         | `/health`                                                 | Service status                                                     |
| GET, POST   | `/observations`                                           | List or upload observations                                        |
| GET, DELETE | `/observations/{id}`                                      | Read or delete one                                                 |
| GET         | `/observations/{id}/slice`                                | Part of the data                                                   |
| GET         | `/runs`                                                   | Runs of all observations, newest first                             |
| POST, GET   | `/observations/{id}/runs`                                 | Start an analysis or list earlier ones                             |
| GET         | `/observations/{id}/runs/{run_id}`                        | Progress and result                                                |
| POST        | `/observations/{id}/runs/{run_id}/cancel`                 | Stop a run                                                         |
| POST        | `/observations/{id}/process`, `/detect`, `/analyze-drift` | Run a single stage on a slice                                      |
| GET, POST   | `/candidates`                                             | List candidates, or add a region picked by hand                    |
| GET         | `/candidates/{id}`                                        | One candidate with its evidence                                    |
| POST        | `/candidates/{id}/assess`, `/review`                      | Score again, or record a review                                    |
| GET         | `/candidates/{id}/dossier`, `/dossier.pdf`                | Export as JSON or PDF                                              |
| GET         | `/candidates/{id}/earth-motion`                           | Compare its drift with the one the Earth's motion would cause      |
| GET         | `/candidates/{id}/look-alikes`                            | Search its file for signals with the same or the opposite drift    |
| POST        | `/cadences`                                               | Compare ON and OFF pointings                                       |
| GET         | `/case-studies/blc1`                                      | Simulated walkthrough of blc1                                      |
| GET, POST   | `/public-datasets/…`                                      | Search and import from the Breakthrough Listen archive, load demos |

Errors always have the same shape, `ApiErrorResponse`. Services raise a domain exception such as `IngestionError`, and `main.py` turns it into a reply.

## File formats

| Format          | Supported                                           | Not supported            |
| --------------- | --------------------------------------------------- | ------------------------ |
| `.fil`          | 8-, 16- and 32-bit samples                          | 1-, 2- and 4-bit samples |
| `.h5`, `.hdf5`  | Breakthrough Listen filterbank layout               | Other HDF5 files         |
| `.fits`, `.fit` | Radio images with a frequency axis, PSRFITS, SDFITS | Pictures of the sky      |

## Scoring

Policy `aethon_triage_heuristic`, version 1.1.0:

| Evidence                          | Points         |
| --------------------------------- | -------------- |
| Anomaly                           | up to 35       |
| Drift                             | up to 25       |
| Persistence                       | up to 20       |
| Data quality                      | up to 20       |
| Seen again in another observation | up to 10 extra |

A match with an interference rule, or a detection in an OFF pointing, scales the sum down. The bands start at 35 (Moderate), 60 (High) and 80 (Exceptional). A candidate with neither drift nor persistence evidence stays in the Low band.

Every assessment is stored as a new version. Missing evidence stays missing: it adds no points, and the assessment lists it.

The reviewer sets the status. The allowed changes are in `candidates/review.py`.

## Settings

Set these in the environment or in `backend/.env`. [`.env.example`](.env.example) lists them all.

| Variable                                                     | Default                                            | Meaning                                                            |
| ------------------------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------------------ |
| `CORS_ORIGINS`                                               | `localhost` and `127.0.0.1` on ports 5173 and 4173 | Allowed frontend addresses, separated by commas or as a JSON array |
| `DATA_DIR`, `OBSERVATIONS_DIR`, `TEMP_UPLOAD_DIR`, `DB_PATH` | below `data/`                                      | Storage; relative paths start at `backend/`                        |
| `MAX_UPLOAD_SIZE_BYTES`                                      | 104857600                                          | Largest upload                                                     |
| `MAX_SLICE_CELLS`                                            | 250000                                             | Largest slice in one request                                       |
| `BREAKTHROUGH_LISTEN_ARCHIVE_URL`                            | `https://seti.berkeley.edu/opendata`               | Archive to search; empty switches it off                           |
| `BREAKTHROUGH_LISTEN_MAX_IMPORT_BYTES`                       | 83886080                                           | Largest archive import                                             |

## Scripts

Run them from `backend/`.

| Script                                  | Purpose                                       |
| --------------------------------------- | --------------------------------------------- |
| `scripts/run_overall_verification.py`   | Every check, with a report                    |
| `scripts/run_benchmark_evaluation.py`   | Detectors on simulated signals and pure noise |
| `scripts/verify_scientific_pipeline.py` | Each stage against known values               |
| `scripts/run_offline_demo.py`           | One complete analysis without a server        |
| `scripts/seed_dev_data.py`              | Fills a database with example data            |
| `scripts/smoke_test_deployment.py`      | Checks a hosted backend                       |

The CNN and autoencoder scripts need `pip install -e ".[cnn]"`. Neither model is used by default.

## Rules for changes

- Never fill a missing measurement with zero or an invented value.
- Never change a stored observation file.
- Detectors must not see the ground truth of synthetic data. Only the `evaluation.py` modules import it.
- A score is a priority, not a probability. A neural network alone never decides what happens to a candidate.
