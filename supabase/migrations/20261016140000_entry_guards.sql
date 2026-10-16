-- Safe to re-run. Does not delete rows and does not abort on old scores.
-- received_at is server time. A client value is overwritten on insert and frozen on update.
--
-- This filename is not on main. Supabase runs a version once. The first body
-- of this file added received_at with a default of now() and counted the
-- seven-day board from received_at. If schema_migrations already contains
-- 20261016140000, this text will not run again. Apply the same statements
-- under a new timestamp in that case. This file has not been applied from here.
--   select version from supabase_migrations.schema_migrations
--   where version = '20261016140000';
--
-- Preflight, optional:
--   select count(*) from public.entries where score <= 0;
--   select count(*) from public.entries where received_at is null;

alter table public.entries
  add column if not exists received_at timestamptz;

update public.entries
  set received_at = coalesce(created_at, pg_catalog.now())
  where received_at is null;

alter table public.entries
  alter column received_at set default now();

alter table public.entries
  alter column received_at set not null;

create or replace function public.set_entry_received_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.received_at := pg_catalog.now();
  else
    new.received_at := old.received_at;
  end if;
  return new;
end;
$$;

drop trigger if exists entries_set_received_at on public.entries;

create trigger entries_set_received_at
  before insert or update on public.entries
  for each row
  execute function public.set_entry_received_at();

do $$
declare
  bad_count integer;
begin
  select count(*) into bad_count from public.entries where score <= 0;
  raise notice 'entries with score <= 0: %', bad_count;
  alter table public.entries drop constraint if exists entries_score_positive;
  if bad_count = 0 then
    alter table public.entries
      add constraint entries_score_positive check (score > 0);
  else
    alter table public.entries
      add constraint entries_score_positive check (score > 0) not valid;
  end if;
end
$$;

-- created_at stays a client timestamp. Do not constrain it to the server clock.
-- The seven-day window uses least(created_at, received_at). created_at is when
-- the child practiced. received_at is when the server stored the row, which is
-- now() for a migrated guest save and for a queue retry. The earlier instant
-- keeps a season of old saves out of this week. A future created_at cannot
-- pass received_at, so it cannot land on a future day.

create or replace function public.team_leaderboard()
returns table (username text, saves_7d integer, practice_days_7d integer, best_juggling numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.username,
    count(e.id) filter (
      where least(e.created_at, e.received_at) >= now() - interval '7 days'
        and least(e.created_at, e.received_at) <= now()
    )::integer,
    count(distinct least(e.created_at, e.received_at)::date) filter (
      where least(e.created_at, e.received_at) >= now() - interval '7 days'
        and least(e.created_at, e.received_at) <= now()
    )::integer,
    max(e.score) filter (where e.drill_id = 'warmup-juggling')
  from public.profiles p
  left join public.entries e on e.user_id = p.id
  where p.team_id = (select team_id from public.profiles where id = auth.uid())
  group by p.username
  order by 2 desc, 3 desc, p.username asc;
$$;

revoke update (username) on public.profiles from authenticated, anon;

-- Hosted Supabase already enables row level security on storage.objects, and
-- the postgres role there does not own that table. A bare ALTER would abort
-- the migration. Skip it when this role cannot change the table.
do $$
begin
  alter table storage.objects enable row level security;
exception
  when insufficient_privilege or undefined_table then
    raise notice 'storage.objects row level security left unchanged: %', sqlerrm;
end
$$;
