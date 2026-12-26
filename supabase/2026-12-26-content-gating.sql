-- Muwassafa — server-side content gating, 2026-12-26
--
-- Moves course content out of the page and into Postgres, so that a lesson body is
-- only readable by an account that holds an active subscription for its track.
-- The rule lives in the database (RLS + one SECURITY DEFINER function), not in the page:
-- a signed-in account with no subscription gets nothing from the REST API, whatever
-- the client code tries to ask for.
--
-- Layout:
--   tracks           catalog: one row per track. is_free marks the beta-free track.
--   lessons          lesson metadata (titles, order, clause). Public: a curriculum
--                    outline is marketing, not paid content.
--   lesson_content   the paid body: blocks + quiz JSON. Gated by has_track_access().
--   subscriptions    who may read which track. Written by the owner, never by the client.
--   progress         per-user lesson progress (replaces the device-local state).
--
-- Deliberate limits:
--   * No insert/update/delete policy exists on tracks, lessons, lesson_content or
--     subscriptions, so RLS denies every client write. Entitlement is granted by
--     the owner (SQL / admin), never by the client.
--   * has_track_access() only ever answers for auth.uid(): it cannot be used to
--     probe another account's subscriptions.

begin;

create table if not exists public.tracks (
  slug           text primary key,
  ord            integer not null,
  code           text not null default '',
  title_ar       text not null,
  title_en       text not null,
  blurb_ar       text not null default '',
  blurb_en       text not null default '',
  is_free        boolean not null default false,
  lesson_count   integer not null default 0,
  question_count integer not null default 0,
  created_at     timestamptz not null default now()
);

comment on table public.tracks is
  'Course catalog. is_free = readable without a subscription (ISO 9001 during the beta).';

create table if not exists public.lessons (
  id          text primary key,
  track_slug  text not null references public.tracks(slug) on delete cascade,
  ord         integer not null,
  module_ar   text not null default '',
  module_en   text not null default '',
  clause      text not null default '',
  kind        text not null default 'lesson',
  title_ar    text not null,
  title_en    text not null default '',
  is_free     boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists lessons_track_ord_idx on public.lessons (track_slug, ord);

create table if not exists public.lesson_content (
  lesson_id   text primary key references public.lessons(id) on delete cascade,
  blocks      jsonb not null default '[]'::jsonb,
  blocks_en   jsonb,
  quiz        jsonb not null default '[]'::jsonb,
  updated_at  timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  track_slug  text not null,
  status      text not null default 'active' check (status in ('active','trialing','expired','canceled')),
  started_at  timestamptz not null default now(),
  expires_at  timestamptz,
  source      text not null default 'manual',
  note        text not null default '',
  created_at  timestamptz not null default now(),
  unique (user_id, track_slug)
);

create index if not exists subscriptions_user_idx on public.subscriptions (user_id);

create table if not exists public.progress (
  user_id      uuid not null references auth.users(id) on delete cascade,
  lesson_id    text not null references public.lessons(id) on delete cascade,
  done         boolean not null default false,
  score        integer,
  last_seen_at timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create or replace function public.has_track_access(p_track text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (select 1 from public.tracks t where t.slug = p_track and t.is_free)
    or exists (
      select 1 from public.subscriptions s
      where s.user_id = auth.uid()
        and s.status in ('active','trialing')
        and (s.expires_at is null or s.expires_at > now())
        and (s.track_slug = p_track or s.track_slug = '*')
    );
$$;

revoke all on function public.has_track_access(text) from public;
grant execute on function public.has_track_access(text) to anon, authenticated;

alter table public.tracks         enable row level security;
alter table public.lessons        enable row level security;
alter table public.lesson_content enable row level security;
alter table public.subscriptions  enable row level security;
alter table public.progress       enable row level security;

drop policy if exists tracks_read on public.tracks;
create policy tracks_read on public.tracks
  for select to anon, authenticated using (true);

drop policy if exists lessons_read on public.lessons;
create policy lessons_read on public.lessons
  for select to anon, authenticated using (true);

drop policy if exists lesson_content_read on public.lesson_content;
create policy lesson_content_read on public.lesson_content
  for select to anon, authenticated
  using (exists (
    select 1 from public.lessons l
    where l.id = lesson_content.lesson_id
      and (l.is_free or public.has_track_access(l.track_slug))
  ));

drop policy if exists subscriptions_read_own on public.subscriptions;
create policy subscriptions_read_own on public.subscriptions
  for select to authenticated using (user_id = auth.uid());

drop policy if exists progress_read on public.progress;
create policy progress_read on public.progress
  for select to authenticated using (user_id = auth.uid());

drop policy if exists progress_insert on public.progress;
create policy progress_insert on public.progress
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists progress_update on public.progress;
create policy progress_update on public.progress
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists progress_delete on public.progress;
create policy progress_delete on public.progress
  for delete to authenticated using (user_id = auth.uid());

grant select on public.tracks, public.lessons to anon, authenticated;
grant select on public.lesson_content to anon, authenticated;
grant select on public.subscriptions to authenticated;
grant select, insert, update, delete on public.progress to authenticated;

insert into storage.buckets (id, name, public)
values ('track-media', 'track-media', false)
on conflict (id) do nothing;

drop policy if exists track_media_read on storage.objects;
create policy track_media_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'track-media' and public.has_track_access(split_part(name, '/', 1)));

commit;
