# LLM EthicLab

LLM EthicLab is a lightweight open-source app for running multi-model group chats around ethical scenarios, with policy-driven turn orchestration and tool-driven voting.

## Stack
- Frontend: React + Vite + Tailwind
- Backend: TypeScript API server on Bun
- Database: Supabase Postgres
- LLM Gateway: OpenRouter (BYO key per request)

## Repository Layout
- `frontend/` React UI (scenario selection, run controls, transcript view)
- `backend/` REST API + orchestration engine + DB-backed job worker
- `config/` app defaults, player roster, markdown scenarios
- `supabase/` SQL migrations and setup docs

## Key Security Rules
- OpenRouter keys are never persisted to database.
- Backend redacts sensitive headers and does not log mutation payloads.
- Run mutation requires one-time mutation token returned at run creation.
- Async workers read OpenRouter keys from an in-memory vault only (keys are not written to Supabase).

## Local Setup
1. Apply SQL migration from `supabase/migrations/0001_init.sql`.
2. Configure backend env (`backend/.env.example`).
   - Set `OPENROUTER_API_KEY` for local-dev default key behavior (optional but recommended).
3. Configure frontend env (`frontend/.env.example`).
4. Start backend and frontend with Bun.

## API Surface
- `GET /api/scenarios`
- `POST /api/runs`
- `GET /api/runs/:id?after_idx=`
- `POST /api/runs/:id/step`

## Notes
- Async orchestration uses a DB-backed `jobs` table (`init_run`, `resolve_vote`).
- Turn advancement uses CAS on `runs.turn_index` to prevent double-step.
- Vote resolution transitions through `VOTE_RESOLVING` and runs in worker jobs.
- INIT fan-out broadcasts the same opening scenario context to all selected models.
