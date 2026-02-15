# Supabase Setup

## 1) Create project
Create a Supabase project and collect:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY`

## 2) Run migration
Apply `supabase/migrations/0001_init.sql` using the SQL editor or Supabase CLI.

## 3) Backend env
Set backend environment variables:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY`
- `PORT` (default `3005`)
- `FRONTEND_ORIGIN` (default `http://localhost:5173`)

## 4) Security notes
- Backend uses service-role key; frontend must never receive it.
- OpenRouter keys are supplied by users via request headers and are never stored.
