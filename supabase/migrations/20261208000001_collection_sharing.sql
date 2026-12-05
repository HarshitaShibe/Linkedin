-- =============================================================================
-- Sharing collections (read-only).
--
-- Two ways to share a collection the caller owns:
--   1. A secret link (collection_share_links): anyone with the link can view it,
--      signed in or not. The token is 192 random bits; the owner can reset it
--      (old link stops working) or turn it off.
--   2. An invitation by email (collection_invites → collection_members): the
--      invitee must sign in with that (confirmed) email and accept. Members get
--      read-only access.
--
-- What is shared: the collection's name/description and its non-archived posts
-- (link, title, description, author, date, tag names). Never private notes,
-- never archived posts, never anything outside the collection.
--
-- The base tables' RLS is NOT widened: other users never read collections or
-- saved_posts directly. Shared reads go through the SECURITY DEFINER functions
-- below, which check access first and return only the shared fields.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.collection_share_links (
  collection_id uuid primary key,
  user_id       uuid not null,
  token         text not null unique check (token ~ '^[A-Za-z0-9_-]{32}$'),
  created_at    timestamptz not null default now(),
  foreign key (collection_id, user_id) references public.collections (id, user_id) on delete cascade
);

create table public.collection_invites (
  id            uuid primary key default gen_random_uuid(),
  collection_id uuid not null,
  owner_id      uuid not null,
  email         text not null check (email = lower(email) and char_length(email) between 3 and 254),
  created_at    timestamptz not null default now(),
  unique (collection_id, email),
  foreign key (collection_id, owner_id) references public.collections (id, user_id) on delete cascade
);
create index collection_invites_email_idx on public.collection_invites (email);

create table public.collection_members (
  collection_id uuid not null,
  owner_id      uuid not null,
  user_id       uuid not null references auth.users (id) on delete cascade,
  email         text not null check (char_length(email) <= 254),
  role          text not null default 'viewer' check (role = 'viewer'),
  created_at    timestamptz not null default now(),
  primary key (collection_id, user_id),
  check (user_id <> owner_id),
  foreign key (collection_id, owner_id) references public.collections (id, user_id) on delete cascade
);
create index collection_members_user_idx on public.collection_members (user_id);

alter table public.collection_share_links enable row level security;
alter table public.collection_invites     enable row level security;
alter table public.collection_members     enable row level security;

-- Owners see their links and invites; owners and the member see a membership.
-- Writes go through the functions below only (no insert/update grants), except
-- deletes: an owner can remove a member or cancel an invite, a member can leave.
create policy "share_links_owner_select" on public.collection_share_links
  for select to authenticated using (user_id = (select auth.uid()));

create policy "invites_owner_select" on public.collection_invites
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "invites_owner_delete" on public.collection_invites
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "members_owner_or_self_select" on public.collection_members
  for select to authenticated using (owner_id = (select auth.uid()) or user_id = (select auth.uid()));
create policy "members_owner_or_self_delete" on public.collection_members
  for delete to authenticated using (owner_id = (select auth.uid()) or user_id = (select auth.uid()));

revoke all on public.collection_share_links, public.collection_invites, public.collection_members from anon, authenticated;
grant select on public.collection_share_links to authenticated;
grant select, delete on public.collection_invites, public.collection_members to authenticated;

-- -----------------------------------------------------------------------------
-- Helpers (internal)
-- -----------------------------------------------------------------------------
create or replace function public._my_confirmed_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.email) from auth.users u
  where u.id = auth.uid() and u.email_confirmed_at is not null;
$$;
revoke execute on function public._my_confirmed_email() from public, anon, authenticated;

create or replace function public._owns_collection(p_collection_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.collections c where c.id = p_collection_id and c.user_id = auth.uid());
$$;
revoke execute on function public._owns_collection(uuid) from public, anon, authenticated;

-- The shared view of a collection. Only call after checking access.
create or replace function public._shared_collection_payload(p_collection_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'collection', jsonb_build_object('id', c.id, 'name', c.name, 'description', c.description, 'color', c.color, 'icon', c.icon),
    'owner_name', coalesce(nullif(btrim(pr.display_name), ''), 'A Postshelf user'),
    'posts', coalesce((
      select jsonb_agg(p.obj order by p.created_at desc)
      from (
        select sp.created_at, jsonb_build_object(
          'id', sp.id,
          'url', sp.url,
          'title', sp.title,
          'description', sp.description,
          'author_name', sp.author_name,
          'created_at', sp.created_at,
          'tags', coalesce((
            select jsonb_agg(t.name order by lower(t.name))
            from public.post_tags pt join public.tags t on t.id = pt.tag_id and t.user_id = pt.user_id
            where pt.post_id = sp.id and pt.user_id = sp.user_id
          ), '[]'::jsonb)
        ) as obj
        from public.saved_posts sp
        where sp.collection_id = c.id and sp.user_id = c.user_id and not sp.is_archived
        order by sp.created_at desc
        limit 500
      ) p
    ), '[]'::jsonb)
  )
  from public.collections c
  left join public.profiles pr on pr.id = c.user_id
  where c.id = p_collection_id;
$$;
revoke execute on function public._shared_collection_payload(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Owner: share link
--   p_action: 'enable' (keep an existing link), 'reset' (new token), 'disable'.
--   Returns the token, or null when disabled.
-- -----------------------------------------------------------------------------
create or replace function public.set_collection_share_link(p_collection_id uuid, p_action text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_token text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_action not in ('enable', 'reset', 'disable') then
    raise exception 'invalid action' using errcode = '22023';
  end if;
  if not public._owns_collection(p_collection_id) then
    raise exception 'collection not found' using errcode = 'P0002';
  end if;
  if p_action = 'disable' then
    delete from public.collection_share_links where collection_id = p_collection_id;
    return null;
  end if;
  if not public._consume_rate_limit(v_uid, 'share.link', 30, 3600) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  if p_action = 'enable' then
    select token into v_token from public.collection_share_links where collection_id = p_collection_id;
    if v_token is not null then
      return v_token;
    end if;
  end if;
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  insert into public.collection_share_links (collection_id, user_id, token)
  values (p_collection_id, v_uid, v_token)
  on conflict (collection_id) do update set token = excluded.token, created_at = now();
  return v_token;
end;
$$;
revoke execute on function public.set_collection_share_link(uuid, text) from public, anon;
grant execute on function public.set_collection_share_link(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Owner: invite by email. Same result whether or not the address has an
-- account, so this can't be used to discover who uses Postshelf.
-- -----------------------------------------------------------------------------
create or replace function public.invite_to_collection(p_collection_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if not public._owns_collection(p_collection_id) then
    raise exception 'collection not found' using errcode = 'P0002';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if v_email = (select lower(u.email) from auth.users u where u.id = v_uid) then
    raise exception 'cannot invite yourself' using errcode = '22023';
  end if;
  if not public._consume_rate_limit(v_uid, 'share.invite', 30, 3600) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  -- Already a member: nothing to do.
  if exists (select 1 from public.collection_members m where m.collection_id = p_collection_id and lower(m.email) = v_email) then
    return;
  end if;
  if (select count(*) from public.collection_invites i where i.collection_id = p_collection_id)
     + (select count(*) from public.collection_members m where m.collection_id = p_collection_id) >= 50 then
    raise exception 'share limit reached' using errcode = 'P0001';
  end if;
  insert into public.collection_invites (collection_id, owner_id, email)
  values (p_collection_id, v_uid, v_email)
  on conflict (collection_id, email) do nothing;
end;
$$;
revoke execute on function public.invite_to_collection(uuid, text) from public, anon;
grant execute on function public.invite_to_collection(uuid, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Invitee: pending invitations for my confirmed email, and answering one.
-- -----------------------------------------------------------------------------
create or replace function public.my_collection_invites()
returns table (id uuid, collection_id uuid, collection_name text, owner_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, c.id, c.name, coalesce(nullif(btrim(pr.display_name), ''), 'A Postshelf user'), i.created_at
  from public.collection_invites i
  join public.collections c on c.id = i.collection_id and c.user_id = i.owner_id
  left join public.profiles pr on pr.id = i.owner_id
  where i.email = public._my_confirmed_email()
    and i.owner_id <> auth.uid()
  order by i.created_at desc;
$$;
revoke execute on function public.my_collection_invites() from public, anon;
grant execute on function public.my_collection_invites() to authenticated;

create or replace function public.respond_collection_invite(p_invite_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_email  text := public._my_confirmed_email();
  v_invite public.collection_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_invite from public.collection_invites i where i.id = p_invite_id and i.email = v_email;
  if not found then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  delete from public.collection_invites where id = v_invite.id;
  if p_accept and v_invite.owner_id <> v_uid then
    insert into public.collection_members (collection_id, owner_id, user_id, email)
    values (v_invite.collection_id, v_invite.owner_id, v_uid, v_email)
    on conflict (collection_id, user_id) do nothing;
    return v_invite.collection_id;
  end if;
  return null;
end;
$$;
revoke execute on function public.respond_collection_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_collection_invite(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- Reading shared collections
-- -----------------------------------------------------------------------------
create or replace function public.list_shared_with_me()
returns table (collection_id uuid, name text, description text, color text, icon text, owner_name text, post_count bigint, joined_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.description, c.color, c.icon,
         coalesce(nullif(btrim(pr.display_name), ''), 'A Postshelf user'),
         (select count(*) from public.saved_posts sp where sp.collection_id = c.id and sp.user_id = c.user_id and not sp.is_archived),
         m.created_at
  from public.collection_members m
  join public.collections c on c.id = m.collection_id and c.user_id = m.owner_id
  left join public.profiles pr on pr.id = c.user_id
  where m.user_id = auth.uid()
  order by m.created_at desc;
$$;
revoke execute on function public.list_shared_with_me() from public, anon;
grant execute on function public.list_shared_with_me() to authenticated;

-- A collection shared with me (or my own). Null when I have no access.
create or replace function public.get_shared_collection(p_collection_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return null;
  end if;
  if not exists (select 1 from public.collection_members m where m.collection_id = p_collection_id and m.user_id = auth.uid())
     and not public._owns_collection(p_collection_id) then
    return null;
  end if;
  return public._shared_collection_payload(p_collection_id);
end;
$$;
revoke execute on function public.get_shared_collection(uuid) from public, anon;
grant execute on function public.get_shared_collection(uuid) to authenticated;

-- A collection by its secret link. Anyone with the link, signed in or not.
create or replace function public.get_public_collection(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_collection uuid;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32}$' then
    return null;
  end if;
  select l.collection_id into v_collection from public.collection_share_links l where l.token = p_token;
  if v_collection is null then
    return null;
  end if;
  return public._shared_collection_payload(v_collection);
end;
$$;
revoke execute on function public.get_public_collection(text) from public;
grant execute on function public.get_public_collection(text) to anon, authenticated;
