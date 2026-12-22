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

| Variable                              | Value                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `CORS_ORIGINS`                        | Address of the frontend, for example `https://aethon.example.com`. Separate several with commas. |
| `DATA_DIR`                            | A folder on the persistent disk                                                                  |
| `OBSERVATIONS_DIR`, `TEMP_UPLOAD_DIR` | Folders on the same disk                                                                         |
| `DB_PATH`                             | Database file on the same disk                                                                   |
| `ENVIRONMENT`, `DEBUG`                | `production`, `false`                                                                            |

Set all four storage variables. Each one has its own default and does not follow `DATA_DIR`.

## Frontend

Set this variable in the hosting provider before you build:

| Variable            | Value                                                             |
| ------------------- | ----------------------------------------------------------------- |
| `VITE_API_BASE_URL` | Address of the backend, for example `https://api.example.com/api` |

Vite writes the value into the build, so change it and then deploy again. If the path `/api` is missing, the client adds it. Without the variable, a production build calls `/api` on its own address. That only works if a proxy forwards those requests to the backend.

`vercel.json` sends every path except `/api/` to `index.html`, so that links such as `/candidates` work after a reload.

## Check the result

```bash
python backend/scripts/smoke_test_deployment.py \
  --api-url "https://api.example.com/api" \
  --frontend-origin "https://aethon.example.com"
```

The script checks the health endpoint, CORS, the archive status, the demo list and the observation list. All five checks must pass.
