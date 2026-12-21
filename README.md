# MyGPT — Full-Stack Workspace (Express, Django DRF, & FastAPI + SQLite3)

This project supports **three interchangeable backends** matching the same `/api/*` REST contract with CORS configured cleanly for local and cross-origin requests (explicit non-wildcard origins + `credentials: true` + `Authorization`, `Content-Type`, `X-CSRFToken`, `X-Requested-With`):

1. **Node.js / Express + Vite (`server.ts` + `src/`)** — Default live preview running on `http://localhost:3000` (uses `data/mygpt-db.json`).
2. **Django + Django REST Framework (`backend/` + `api/` + `manage.py`)** — Full Python REST API connected to **SQLite3 (`db.sqlite3`)** on `http://127.0.0.1:8000`. Supports both trailing-slash (`/api/health/`) and non-trailing-slash (`/api/health`) URLs so browser preflights never break on redirects.
3. **FastAPI (`fastapi_app/`)** — High-speed Python API connected to the **exact same `db.sqlite3` database** on `http://127.0.0.1:8001` with interactive Swagger docs at `http://127.0.0.1:8001/docs` and Django-compatible `pbkdf2_sha256` passwords so accounts work interchangeably between Django and FastAPI.

## 1. Run with Express + Vite (Default — port 3000)

```bash
npm install
npm run dev
```

## 2. Switch to Django + DRF + SQLite3 (port 8000)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

python manage.py makemigrations api
python manage.py migrate
python manage.py seed_mygpt
python manage.py runserver 127.0.0.1:8000
```

Then start the frontend pointing at Django (in a second terminal):

```bash
VITE_BACKEND=django npx vite --port 5173
```

## 3. Switch to FastAPI + SQLite3 (port 8001)

Using the same Python virtual environment and `db.sqlite3`:

```bash
uvicorn fastapi_app.main:app --host 127.0.0.1 --port 8001 --reload
```

Interactive OpenAPI docs: `http://127.0.0.1:8001/docs`

Start the frontend pointing at FastAPI:

```bash
VITE_BACKEND=fastapi npx vite --port 5173
```

Alternatively, point directly without Vite's proxy using `VITE_API_URL=http://127.0.0.1:8000` (Django) or `VITE_API_URL=http://127.0.0.1:8001` (FastAPI).

## LLM Provider Priority

All keys are read strictly from server-side environment variables:

1. `GEMINI_API_KEY` (`GEMINI_MODEL=gemini-helium`, fallback `gemini-3.5-flash-lite`)
2. `OPENAI_API_KEY` (`OPENAI_MODEL=gpt-4o-mini`)
3. `GROQ_API_KEY` (`GROQ_MODEL=llama-3.3-70b-versatile`)
4. `OPENROUTER_API_KEY` (`OPENROUTER_MODEL=meta-llama/llama-3.3-70b-instruct:free`)
5. `FREE_LLM_BASE_URL` (`https://flm.stonech.at/v1`, `FREE_LLM_API_KEY=flm_anonymous`, `FREE_LLM_MODEL=auto`)
