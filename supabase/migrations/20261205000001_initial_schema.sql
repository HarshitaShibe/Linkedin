-- =============================================================================
-- LinkedIn Post Organizer — initial schema
--
-- Stores ONLY post URLs and user-created metadata. No LinkedIn content is
-- stored, fetched, or scraped.
--
-- Every user-owned row carries user_id. Cross-table references use composite
-- foreign keys (id, user_id) so a row can never point at another user's data,
-- even if application code has a bug. Row Level Security enforces isolation
-- for every API request.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- Shared helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles: 1:1 with auth.users
-- -----------------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  avatar_url   text check (char_length(avatar_url) <= 2048),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile automatically when a user signs up (email or OAuth).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 80),
    left(new.raw_user_meta_data ->> 'avatar_url', 2048)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- collections
-- -----------------------------------------------------------------------------
create table public.collections (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 60),
  description      text check (char_length(description) <= 500),
  color            text not null default 'slate'
                     check (color in ('slate','red','orange','amber','green','teal','blue','indigo','violet','pink')),
  icon             text check (char_length(icon) <= 8),
  position         double precision not null default 0,
  last_accessed_at timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, user_id)
);

create unique index collections_user_name_key on public.collections (user_id, lower(btrim(name)));
create index collections_user_position_idx on public.collections (user_id, position);
create index collections_user_accessed_idx on public.collections (user_id, last_accessed_at desc nulls last);

create trigger collections_set_updated_at
  before update on public.collections
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- saved_posts
--   canonical_key: stable identity of a LinkedIn post (e.g. "urn:li:activity:123")
--   or the normalized URL when no id can be derived. Drives duplicate detection.
-- -----------------------------------------------------------------------------
create table public.saved_posts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection_id  uuid,
  url            text not null check (char_length(url) between 1 and 2048 and url ~ '^https://(www\.)?linkedin\.com/'),
  canonical_key  text not null check (char_length(canonical_key) between 1 and 2048),
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  description    text check (char_length(description) <= 2000),
  notes          text check (char_length(notes) <= 10000),
  author_name    text check (char_length(author_name) <= 120),
  is_favorite    boolean not null default false,
  is_archived    boolean not null default false,
  position       double precision not null default 0,
  last_opened_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  search_text    text generated always as (
                   lower(coalesce(title, '') || ' ' || coalesce(description, '') || ' ' ||
                         coalesce(notes, '') || ' ' || coalesce(author_name, ''))
                 ) stored,
  unique (id, user_id),
  unique (user_id, canonical_key),
  -- Composite FK: a post may only reference a collection owned by the same user.
  -- ON DELETE SET NULL (collection_id) keeps user_id intact (PostgreSQL 15+).
  foreign key (collection_id, user_id)
    references public.collections (id, user_id)
    on delete set null (collection_id)
);

create index saved_posts_user_created_idx on public.saved_posts (user_id, created_at desc);
create index saved_posts_user_collection_idx on public.saved_posts (user_id, collection_id);
create index saved_posts_user_favorite_idx on public.saved_posts (user_id) where is_favorite;
create index saved_posts_user_archived_idx on public.saved_posts (user_id, is_archived);
create index saved_posts_user_position_idx on public.saved_posts (user_id, position);
create index saved_posts_search_trgm_idx on public.saved_posts using gin (search_text extensions.gin_trgm_ops);

create trigger saved_posts_set_updated_at
  before update on public.saved_posts
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- tags + post_tags (many-to-many)
-- -----------------------------------------------------------------------------
create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  color      text not null default 'slate'
               check (color in ('slate','red','orange','amber','green','teal','blue','indigo','violet','pink')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create unique index tags_user_name_key on public.tags (user_id, lower(btrim(name)));

create trigger tags_set_updated_at
  before update on public.tags
  for each row execute function public.set_updated_at();

create table public.post_tags (
  post_id    uuid not null,
  tag_id     uuid not null,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, tag_id),
  foreign key (post_id, user_id) references public.saved_posts (id, user_id) on delete cascade,
  foreign key (tag_id, user_id) references public.tags (id, user_id) on delete cascade
);

create index post_tags_tag_idx on public.post_tags (tag_id);
create index post_tags_user_idx on public.post_tags (user_id);

-- -----------------------------------------------------------------------------
-- Row Level Security
-- (select auth.uid()) is evaluated once per statement instead of once per row.
-- -----------------------------------------------------------------------------
alter table public.profiles    enable row level security;
alter table public.collections enable row level security;
alter table public.saved_posts enable row level security;
alter table public.tags        enable row level security;
alter table public.post_tags   enable row level security;

-- profiles: read/update own row only. Inserts happen via the auth trigger.
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Owner-only CRUD for every user-owned table.
create policy "collections_owner_all" on public.collections
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "saved_posts_owner_all" on public.saved_posts
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "tags_owner_all" on public.tags
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "post_tags_owner_all" on public.post_tags
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Anonymous users get nothing. Revoke default grants explicitly for clarity.
revoke all on public.profiles, public.collections, public.saved_posts, public.tags, public.post_tags from anon;

-- -----------------------------------------------------------------------------
-- set_post_tags: atomically replace a post's tags (runs as the caller → RLS applies).
-- -----------------------------------------------------------------------------
create or replace function public.set_post_tags(p_post_id uuid, p_tag_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not exists (select 1 from public.saved_posts where id = p_post_id) then
    raise exception 'post not found' using errcode = 'P0002';
  end if;

  delete from public.post_tags
   where post_id = p_post_id
     and not (tag_id = any (coalesce(p_tag_ids, '{}')));

  insert into public.post_tags (post_id, tag_id)
  select p_post_id, t
    from unnest(coalesce(p_tag_ids, '{}')) as t
  on conflict do nothing;
end;
$$;

revoke execute on function public.set_post_tags(uuid, uuid[]) from public, anon;
grant execute on function public.set_post_tags(uuid, uuid[]) to authenticated;

-- -----------------------------------------------------------------------------
-- dashboard_stats: single round-trip counters for the dashboard.
-- -----------------------------------------------------------------------------
create or replace function public.dashboard_stats()
returns table (total_posts bigint, favorite_posts bigint, archived_posts bigint, total_collections bigint, total_tags bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (select count(*) from public.saved_posts where not is_archived),
    (select count(*) from public.saved_posts where is_favorite and not is_archived),
    (select count(*) from public.saved_posts where is_archived),
    (select count(*) from public.collections),
    (select count(*) from public.tags);
$$;

revoke execute on function public.dashboard_stats() from public, anon;
grant execute on function public.dashboard_stats() to authenticated;
