drop policy if exists "update own profile" on public.profiles;

revoke update on public.profiles from anon, authenticated;
