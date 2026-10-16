-- Safe to re-run. Does not delete rows and does not abort on old scores.
-- received_at is server time. A client value is overwritten on insert and frozen on update.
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
      where e.received_at >= now() - interval '7 days' and e.received_at <= now()
    )::integer,
    count(distinct e.received_at::date) filter (
      where e.received_at >= now() - interval '7 days' and e.received_at <= now()
    )::integer,
    max(e.score) filter (where e.drill_id = 'warmup-juggling')
  from public.profiles p
  left join public.entries e on e.user_id = p.id
  where p.team_id = (select team_id from public.profiles where id = auth.uid())
  group by p.username
  order by 2 desc, 3 desc, p.username asc;
$$;

revoke update (username) on public.profiles from authenticated, anon;

alter table storage.objects enable row level security;
