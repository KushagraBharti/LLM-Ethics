# Backend

## Environment
Copy `backend/.env.example` and set:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Optional:
- `PORT` (default `3005`)
- `FRONTEND_ORIGIN` (default `http://localhost:5173`)
- `START_WORKER` (`true` by default)
- `OPENROUTER_API_KEY` (local-dev default when request header is omitted)

## Runtime
The API server can run with worker enabled in-process (`START_WORKER=true`) or disabled with a separate worker process.

## Routes
- `GET /api/scenarios`
- `POST /api/runs`
- `GET /api/runs/:id?after_idx=`
- `POST /api/runs/:id/step`

## Jobs
- `init_run`: fan-out initial model messages
- `resolve_vote`: collect forced ballots and apply deterministic tally
- Jobs require a runtime OpenRouter key from the in-memory key vault (never persisted).

## Data Model
See `supabase/migrations/0001_init.sql`.
