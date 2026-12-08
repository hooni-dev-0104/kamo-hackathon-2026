-- Run this entire file once in the Supabase SQL Editor.
begin;
create table if not exists public.courses (
 id uuid primary key default gen_random_uuid(),
 user_id uuid null references auth.users(id) on delete cascade,
 place jsonb not null,
 course jsonb not null,
 photo_path text null,
 is_public boolean not null default true,
 created_at timestamptz not null default now(),
 constraint course_photo_owner check (photo_path is null or (user_id is not null and split_part(photo_path, '/', 1) = user_id::text))
);
create index if not exists courses_user_created_idx on public.courses(user_id, created_at desc);
alter table public.courses enable row level security;
grant select, insert on public.courses to anon, authenticated;
grant update, delete on public.courses to authenticated;
drop policy if exists courses_read on public.courses;
create policy courses_read on public.courses for select to anon, authenticated using (is_public = true or user_id = (select auth.uid()));
drop policy if exists courses_insert on public.courses;
create policy courses_insert on public.courses for insert to anon, authenticated with check (user_id is null or user_id = (select auth.uid()));
drop policy if exists courses_update on public.courses;
create policy courses_update on public.courses for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists courses_delete on public.courses;
create policy courses_delete on public.courses for delete to authenticated using (user_id = (select auth.uid()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('photos','photos',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists photos_read on storage.objects;
create policy photos_read on storage.objects for select to authenticated using (bucket_id='photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists photos_insert on storage.objects;
create policy photos_insert on storage.objects for insert to authenticated with check (bucket_id='photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists photos_update on storage.objects;
create policy photos_update on storage.objects for update to authenticated using (bucket_id='photos' and (storage.foldername(name))[1]=(select auth.uid())::text) with check (bucket_id='photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists photos_delete on storage.objects;
create policy photos_delete on storage.objects for delete to authenticated using (bucket_id='photos' and (storage.foldername(name))[1]=(select auth.uid())::text);
commit;
