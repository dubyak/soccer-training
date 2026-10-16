-- Stop and fix rows before applying if this count is not zero.
-- select count(*) from public.entries where score <= 0;

alter table public.entries
  add column received_at timestamptz not null default now();

alter table public.entries
  add constraint entries_score_positive check (score > 0);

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
