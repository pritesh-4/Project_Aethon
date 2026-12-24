# Deployment

AETHON has two parts that you host separately:

- **Frontend:** static files. `vercel.json` is set up for Vercel.
- **Backend:** a Python service with files and a SQLite database on disk.

There are no user accounts: anyone who can reach the backend can upload, review and delete. Put access control in front of it before you make it public.

## Backend

The host must provide:

- **A persistent disk.** Observations and the databases are lost if the disk is reset with each deployment.
- **One process.** Analysis runs are executed by a worker thread inside the service, so do not start several workers or instances.
- **A service that keeps running.** A host that stops the process when no request comes in also stops the analysis. The run starts again when the service returns.

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

| Variable                              | Value                                                                                  |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| `CORS_ORIGINS`                        | Address of the frontend as a JSON array, for example `["https://aethon.example.com"]`. |
| `DATA_DIR`                            | A folder on the persistent disk                                                        |
| `OBSERVATIONS_DIR`, `TEMP_UPLOAD_DIR` | Folders on the same disk                                                               |
| `DB_PATH`                             | Database file on the same disk                                                         |
| `ENVIRONMENT`, `DEBUG`                | `production`, `false`                                                                  |

Set all four storage variables. Each one has its own default and does not follow `DATA_DIR`.

## Frontend

Set this variable in the hosting provider before you build:

| Variable            | Value                                                             |
| ------------------- | ----------------------------------------------------------------- |
| `VITE_API_BASE_URL` | Address of the backend, for example `https://api.example.com/api` |

Vite writes the value into the build, so change it and then deploy again. If the path `/api` is missing, the client adds it. Without the variable, a production build calls `/api` on its own address. That only works if a proxy forwards those requests to the backend.

`vercel.json` sends every path except `/api/` to `index.html`, so that links such as `/candidates` work after a reload.

## The live demo

The [live demo](https://aethon-eight-chi.vercel.app) runs its frontend on Vercel and its backend on the free plan of Render. That plan is enough to try the app, but it does not meet the requirements above:

- The service sleeps after a quiet time. The first request then takes about a minute.
- There is no persistent disk. Each deployment and restart clears all observations and candidates.
- Memory is limited to 537 MB (512 MiB). The service uses about 250 to 300 MB when idle. The highest reading while the simulated ON/OFF set was loaded and searched was 414 MB.

Settings on Render: root directory `backend/`, start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`, one instance. A push to `main` deploys both parts. Render waits for the GitHub checks first.

Before a presentation, open the site a few minutes early and load the ON/OFF set. The first search of its three files takes about a minute there.

## Check the result

```bash
python backend/scripts/smoke_test_deployment.py \
  --api-url "https://api.example.com/api" \
  --frontend-origin "https://aethon.example.com"
```

The script checks the health endpoint, CORS, the archive status, the demo list and the observation list. All five checks must pass.
