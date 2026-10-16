alter table public.profiles
  add column avatar_path text;

alter table public.profiles
  add constraint profiles_avatar_path_own
  check (avatar_path is null or avatar_path = id::text || '/avatar.jpg');

-- Username stays revoked. Players may update only this column.
create policy "update own avatar" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 204800, array['image/jpeg']);

create policy "avatars read own" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "avatars insert own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "avatars update own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');

create policy "avatars delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.jpg');
