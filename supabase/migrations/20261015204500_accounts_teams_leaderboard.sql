create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  team_id uuid,
  created_at timestamptz not null default now(),
  constraint profiles_username_format check (username = lower(username) and username ~ '^[a-z0-9_]{3,20}$')
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

alter table public.profiles
  add constraint profiles_team_id_fkey foreign key (team_id) references public.teams (id);

create index profiles_team_id_idx on public.profiles (team_id);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  client_id text not null,
  drill_id text not null,
  drill_name text not null,
  day text not null,
  day_label text not null,
  section text not null,
  emoji text not null,
  entry_type text not null check (entry_type in ('speed', 'count')),
  score numeric not null,
  value_label text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null,
  unique (user_id, client_id)
);

create index entries_user_created_idx on public.entries (user_id, created_at);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, lower(new.raw_user_meta_data ->> 'username'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Policies on profiles cannot query profiles directly without recursing, so they read the caller's team through this.
create function public.my_team_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select team_id from public.profiles where id = auth.uid();
$$;

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.entries enable row level security;

create policy "read own profile" on public.profiles
  for select to authenticated using (id = auth.uid());

create policy "read teammate profiles" on public.profiles
  for select to authenticated using (team_id is not null and team_id = public.my_team_id());

create policy "update own profile" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;

create policy "read own team" on public.teams
  for select to authenticated using (id = public.my_team_id());

revoke insert, update, delete on public.teams from anon, authenticated;
grant select on public.teams to authenticated;

create policy "read own entries" on public.entries
  for select to authenticated using (user_id = auth.uid());

create policy "insert own entries" on public.entries
  for insert to authenticated with check (user_id = auth.uid());

create policy "delete own entries" on public.entries
  for delete to authenticated using (user_id = auth.uid());

revoke update on public.entries from anon, authenticated;
grant select, insert, delete on public.entries to authenticated;

revoke all on public.profiles, public.teams, public.entries from anon;

create function public.create_team(team_name text)
returns public.teams
language plpgsql
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  clean_name text := btrim(team_name);
  code text;
  team public.teams;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if clean_name is null or length(clean_name) not between 1 and 40 then
    raise exception 'Team name must be 1 to 40 characters';
  end if;

  update public.profiles set team_id = null where id = auth.uid();

  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.teams where join_code = code);
  end loop;

  insert into public.teams (name, join_code, created_by)
  values (clean_name, code, auth.uid())
  returning * into team;

  update public.profiles set team_id = team.id where id = auth.uid();
  return team;
end;
$$;

create function public.join_team(code text)
returns public.teams
language plpgsql
security definer
set search_path = ''
as $$
declare
  team public.teams;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;

  select * into team from public.teams where join_code = upper(btrim(code));
  if not found then
    raise exception 'No team has that code';
  end if;

  update public.profiles set team_id = team.id where id = auth.uid();
  return team;
end;
$$;

create function public.leave_team()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set team_id = null where id = auth.uid();
$$;

create function public.team_leaderboard()
returns table (username text, saves_7d integer, practice_days_7d integer, best_juggling numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.username,
    count(e.id) filter (where e.created_at >= now() - interval '7 days')::integer,
    count(distinct e.created_at::date) filter (where e.created_at >= now() - interval '7 days')::integer,
    max(e.score) filter (where e.drill_id = 'warmup-juggling')
  from public.profiles p
  left join public.entries e on e.user_id = p.id
  where p.team_id = (select team_id from public.profiles where id = auth.uid())
  group by p.username
  order by 2 desc, 3 desc, p.username asc;
$$;

revoke execute on function
  public.handle_new_user(),
  public.my_team_id(),
  public.create_team(text),
  public.join_team(text),
  public.leave_team(),
  public.team_leaderboard()
from public, anon, authenticated;

grant execute on function
  public.my_team_id(),
  public.create_team(text),
  public.join_team(text),
  public.leave_team(),
  public.team_leaderboard()
to authenticated;
