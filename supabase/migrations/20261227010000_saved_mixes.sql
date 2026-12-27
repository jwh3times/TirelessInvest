-- A backtest keeps its own snapshot. No backtest refers to this table.
create table public.mixes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60 and name = btrim(name)),
  holdings jsonb not null check (jsonb_array_length(holdings) between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index mixes_user_name_idx on public.mixes (user_id, lower(name));
alter table public.mixes enable row level security;
revoke all on public.mixes from public, anon, authenticated;
