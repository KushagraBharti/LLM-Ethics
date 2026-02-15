create extension if not exists pgcrypto;

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  scenario_id text not null,
  policy text not null check (policy in ('mentions', 'moderator', 'heuristic')),
  turn_index int not null default 0,
  created_at timestamptz not null default now(),
  state jsonb not null
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs(id) on delete cascade,
  idx int not null,
  speaker_handle text null,
  content text not null,
  created_at timestamptz not null default now(),
  unique (run_id, idx)
);

create index if not exists messages_run_idx_idx on public.messages (run_id, idx);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('init_run', 'resolve_vote')),
  run_id uuid not null references public.runs(id) on delete cascade,
  status text not null check (status in ('pending', 'running', 'done', 'failed')),
  attempts int not null default 0,
  available_at timestamptz not null default now(),
  locked_at timestamptz null,
  lock_id text null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists jobs_status_available_idx on public.jobs (status, available_at);
create index if not exists jobs_run_idx on public.jobs (run_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at
before update on public.jobs
for each row
execute function public.set_updated_at();

create or replace function public.claim_jobs(p_worker_id text, p_max_jobs int default 5)
returns setof public.jobs
language plpgsql
as $$
begin
  return query
  with candidates as (
    select j.id
    from public.jobs j
    where j.status = 'pending'
      and j.available_at <= now()
    order by j.available_at asc, j.created_at asc
    for update skip locked
    limit p_max_jobs
  )
  update public.jobs j
  set
    status = 'running',
    attempts = j.attempts + 1,
    lock_id = p_worker_id,
    locked_at = now(),
    updated_at = now()
  from candidates
  where j.id = candidates.id
  returning j.*;
end;
$$;

comment on function public.claim_jobs(text, int) is 'Atomically claim pending jobs for a worker loop.';
