-- =============================================================================
-- Workspaces: shared libraries with roles.
--
-- Your personal library is unchanged: rows with workspace_id IS NULL, owned by
-- user_id, visible only to that user (same RLS as before, now also requiring
-- workspace_id IS NULL).
--
-- A workspace (research, project, team…) has members with a role:
--   owner  – everything, incl. deleting the workspace and making admins
--   admin  – edit content, rename the workspace, invite/remove editors and viewers
--   editor – add, edit and delete posts, collections and tags
--   viewer – read only
--
-- Workspace rows (collections, saved_posts, tags, post_tags) carry workspace_id.
-- Their user_id is always the workspace OWNER (set by a trigger), so the existing
-- composite foreign keys (collection_id, user_id) etc. keep every reference
-- inside one owner; the trigger also rejects references across spaces (a
-- workspace post in a personal collection, a personal tag on a workspace post).
-- created_by records who added the row.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  kind        text not null default 'team' check (kind in ('research', 'project', 'team')),
  description text check (char_length(description) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index workspaces_owner_idx on public.workspaces (owner_id);
create trigger workspaces_set_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  email        text not null check (char_length(email) <= 254),
  role         text not null check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at   timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);
create unique index workspace_members_one_owner on public.workspace_members (workspace_id) where role = 'owner';

create table public.workspace_invites (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email        text not null check (email = lower(email) and char_length(email) between 3 and 254),
  role         text not null check (role in ('admin', 'editor', 'viewer')),
  invited_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (workspace_id, email)
);
create index workspace_invites_email_idx on public.workspace_invites (email);

-- -----------------------------------------------------------------------------
-- Access helpers (SECURITY DEFINER so policies don't recurse through RLS)
-- -----------------------------------------------------------------------------
create or replace function public.workspace_role(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.workspace_members m
  where m.workspace_id = p_workspace_id and m.user_id = auth.uid();
$$;
revoke execute on function public.workspace_role(uuid) from public, anon;
grant execute on function public.workspace_role(uuid) to authenticated;

-- Workspaces where I have at least p_min_role.
create or replace function public._my_workspaces(p_min_role text)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.workspace_id from public.workspace_members m
  where m.user_id = auth.uid()
    and case p_min_role
          when 'viewer' then true
          when 'editor' then m.role in ('owner', 'admin', 'editor')
          when 'admin'  then m.role in ('owner', 'admin')
          when 'owner'  then m.role = 'owner'
          else false
        end;
$$;
revoke execute on function public._my_workspaces(text) from public, anon;
grant execute on function public._my_workspaces(text) to authenticated; -- used inside RLS policies

-- -----------------------------------------------------------------------------
-- Content tables get workspace_id + created_by
-- -----------------------------------------------------------------------------
alter table public.collections add column workspace_id uuid references public.workspaces (id) on delete cascade,
                               add column created_by uuid references auth.users (id) on delete set null;
alter table public.saved_posts add column workspace_id uuid references public.workspaces (id) on delete cascade,
                               add column created_by uuid references auth.users (id) on delete set null;
alter table public.tags        add column workspace_id uuid references public.workspaces (id) on delete cascade,
                               add column created_by uuid references auth.users (id) on delete set null;
alter table public.post_tags   add column workspace_id uuid references public.workspaces (id) on delete cascade;

create index collections_workspace_idx on public.collections (workspace_id, position) where workspace_id is not null;
create index saved_posts_workspace_idx on public.saved_posts (workspace_id, created_at desc) where workspace_id is not null;
create index tags_workspace_idx on public.tags (workspace_id) where workspace_id is not null;
create index post_tags_workspace_idx on public.post_tags (workspace_id) where workspace_id is not null;

-- Uniqueness is now per space (personal library, or one workspace).
alter table public.saved_posts drop constraint saved_posts_user_id_canonical_key_key;
create unique index saved_posts_space_canonical_key on public.saved_posts (user_id, workspace_id, canonical_key) nulls not distinct;
drop index public.collections_user_name_key;
create unique index collections_space_name_key on public.collections (user_id, workspace_id, lower(btrim(name))) nulls not distinct;
drop index public.tags_user_name_key;
create unique index tags_space_name_key on public.tags (user_id, workspace_id, lower(btrim(name))) nulls not distinct;

-- -----------------------------------------------------------------------------
-- Integrity trigger: workspace rows are owned by the workspace owner, never
-- move between spaces, and only reference rows in the same space.
-- -----------------------------------------------------------------------------
create or replace function public._space_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other uuid;
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id is distinct from old.workspace_id or new.user_id is distinct from old.user_id then
      raise exception 'rows cannot move between libraries' using errcode = '42501';
    end if;
  end if;

  if tg_table_name = 'post_tags' then
    -- A tag link takes its space from the post.
    select p.workspace_id, p.user_id into new.workspace_id, new.user_id
      from public.saved_posts p where p.id = new.post_id;
    if not exists (select 1 from public.tags t where t.id = new.tag_id and t.workspace_id is not distinct from new.workspace_id) then
      raise exception 'tag belongs to another library' using errcode = '23503';
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.workspace_id is not null then
      select w.owner_id into v_other from public.workspaces w where w.id = new.workspace_id;
      if v_other is null then
        raise exception 'workspace not found' using errcode = '23503';
      end if;
      new.user_id := v_other;
    end if;
    new.created_by := coalesce(auth.uid(), new.created_by, new.user_id);
  end if;

  -- (Nested: PL/pgSQL doesn't short-circuit, and only saved_posts has collection_id.)
  if tg_table_name = 'saved_posts' then
    if new.collection_id is not null then
      if tg_op = 'INSERT' or new.collection_id is distinct from old.collection_id then
        if not exists (select 1 from public.collections c where c.id = new.collection_id and c.workspace_id is not distinct from new.workspace_id) then
          raise exception 'collection belongs to another library' using errcode = '23503';
        end if;
      end if;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public._space_guard() from public, anon, authenticated;

create trigger collections_space_guard before insert or update on public.collections for each row execute function public._space_guard();
create trigger saved_posts_space_guard before insert or update on public.saved_posts for each row execute function public._space_guard();
create trigger tags_space_guard        before insert or update on public.tags        for each row execute function public._space_guard();
create trigger post_tags_space_guard   before insert or update on public.post_tags   for each row execute function public._space_guard();

-- -----------------------------------------------------------------------------
-- RLS: personal policies now cover personal rows only; workspace policies by role.
-- -----------------------------------------------------------------------------
drop policy "collections_owner_all" on public.collections;
drop policy "saved_posts_owner_all" on public.saved_posts;
drop policy "tags_owner_all" on public.tags;
drop policy "post_tags_owner_all" on public.post_tags;

do $$
declare
  t text;
begin
  foreach t in array array['collections', 'saved_posts', 'tags', 'post_tags'] loop
    execute format($p$
      create policy %1$I on public.%2$I for all to authenticated
        using (workspace_id is null and user_id = (select auth.uid()))
        with check (workspace_id is null and user_id = (select auth.uid()))
    $p$, t || '_personal_all', t);
    execute format($p$
      create policy %1$I on public.%2$I for select to authenticated
        using (workspace_id in (select public._my_workspaces('viewer')))
    $p$, t || '_workspace_read', t);
    execute format($p$
      create policy %1$I on public.%2$I for insert to authenticated
        with check (workspace_id in (select public._my_workspaces('editor')))
    $p$, t || '_workspace_insert', t);
    execute format($p$
      create policy %1$I on public.%2$I for update to authenticated
        using (workspace_id in (select public._my_workspaces('editor')))
        with check (workspace_id in (select public._my_workspaces('editor')))
    $p$, t || '_workspace_update', t);
    execute format($p$
      create policy %1$I on public.%2$I for delete to authenticated
        using (workspace_id in (select public._my_workspaces('editor')))
    $p$, t || '_workspace_delete', t);
  end loop;
end;
$$;

alter table public.workspaces        enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;

create policy "workspaces_member_select" on public.workspaces
  for select to authenticated using (id in (select public._my_workspaces('viewer')));
create policy "workspaces_admin_update" on public.workspaces
  for update to authenticated
  using (id in (select public._my_workspaces('admin')))
  with check (id in (select public._my_workspaces('admin')));
create policy "workspaces_owner_delete" on public.workspaces
  for delete to authenticated using (owner_id = (select auth.uid()));

-- Members see who else is in the workspace; changes go through functions.
create policy "members_select" on public.workspace_members
  for select to authenticated using (workspace_id in (select public._my_workspaces('viewer')));
create policy "invites_admin_select" on public.workspace_invites
  for select to authenticated using (workspace_id in (select public._my_workspaces('admin')));
create policy "invites_admin_delete" on public.workspace_invites
  for delete to authenticated using (workspace_id in (select public._my_workspaces('admin')));

revoke all on public.workspaces, public.workspace_members, public.workspace_invites from anon, authenticated;
grant select, delete on public.workspaces to authenticated;
grant update (name, kind, description) on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select, delete on public.workspace_invites to authenticated;

-- -----------------------------------------------------------------------------
-- Workspace management
-- -----------------------------------------------------------------------------
create or replace function public.create_workspace(p_name text, p_kind text default 'team', p_description text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if (select count(*) from public.workspaces where owner_id = v_uid) >= 20 then
    raise exception 'workspace limit reached' using errcode = 'P0001';
  end if;
  if not public._consume_rate_limit(v_uid, 'workspace.create', 10, 3600) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  insert into public.workspaces (owner_id, name, kind, description)
  values (v_uid, btrim(p_name), coalesce(p_kind, 'team'), nullif(btrim(coalesce(p_description, '')), ''))
  returning id into v_id;
  insert into public.workspace_members (workspace_id, user_id, email, role)
  values (v_id, v_uid, (select coalesce(lower(u.email), '') from auth.users u where u.id = v_uid), 'owner');
  return v_id;
end;
$$;
revoke execute on function public.create_workspace(text, text, text) from public, anon;
grant execute on function public.create_workspace(text, text, text) to authenticated;

create or replace function public.invite_to_workspace(p_workspace_id uuid, p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_role  text := public.workspace_role(p_workspace_id);
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_role is null or v_role not in ('owner', 'admin') then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;
  if p_role not in ('admin', 'editor', 'viewer') then
    raise exception 'invalid role' using errcode = '22023';
  end if;
  if p_role = 'admin' and v_role <> 'owner' then
    raise exception 'only the owner can add admins' using errcode = '42501';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if not public._consume_rate_limit(v_uid, 'workspace.invite', 60, 3600) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.workspace_members m where m.workspace_id = p_workspace_id and lower(m.email) = v_email) then
    raise exception 'already a member' using errcode = '23505';
  end if;
  if (select count(*) from public.workspace_members m where m.workspace_id = p_workspace_id)
     + (select count(*) from public.workspace_invites i where i.workspace_id = p_workspace_id) >= 100 then
    raise exception 'member limit reached' using errcode = 'P0001';
  end if;
  insert into public.workspace_invites (workspace_id, email, role, invited_by)
  values (p_workspace_id, v_email, p_role, v_uid)
  on conflict (workspace_id, email) do update set role = excluded.role, invited_by = excluded.invited_by;
end;
$$;
revoke execute on function public.invite_to_workspace(uuid, text, text) from public, anon;
grant execute on function public.invite_to_workspace(uuid, text, text) to authenticated;

create or replace function public.my_workspace_invites()
returns table (id uuid, workspace_id uuid, workspace_name text, kind text, role text, invited_by_name text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, w.id, w.name, w.kind, i.role,
         coalesce(nullif(btrim(pr.display_name), ''), 'A Postshelf user'), i.created_at
  from public.workspace_invites i
  join public.workspaces w on w.id = i.workspace_id
  left join public.profiles pr on pr.id = i.invited_by
  where i.email = public._my_confirmed_email()
    and not exists (select 1 from public.workspace_members m where m.workspace_id = i.workspace_id and m.user_id = auth.uid())
  order by i.created_at desc;
$$;
revoke execute on function public.my_workspace_invites() from public, anon;
grant execute on function public.my_workspace_invites() to authenticated;

create or replace function public.respond_workspace_invite(p_invite_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_email  text := public._my_confirmed_email();
  v_invite public.workspace_invites%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_invite from public.workspace_invites i where i.id = p_invite_id and i.email = v_email;
  if not found then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  delete from public.workspace_invites where id = v_invite.id;
  if p_accept then
    insert into public.workspace_members (workspace_id, user_id, email, role)
    values (v_invite.workspace_id, v_uid, v_email, v_invite.role)
    on conflict (workspace_id, user_id) do nothing;
    return v_invite.workspace_id;
  end if;
  return null;
end;
$$;
revoke execute on function public.respond_workspace_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_workspace_invite(uuid, boolean) to authenticated;

-- Change a member's role. Owner: any non-owner to admin/editor/viewer.
-- Admin: editors and viewers, to editor or viewer.
create or replace function public.set_workspace_member_role(p_workspace_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mine   text := public.workspace_role(p_workspace_id);
  v_theirs text;
begin
  if v_mine is null or v_mine not in ('owner', 'admin') then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;
  if p_role not in ('admin', 'editor', 'viewer') then
    raise exception 'invalid role' using errcode = '22023';
  end if;
  select role into v_theirs from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
  if v_theirs is null then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  if v_theirs = 'owner' or (v_mine = 'admin' and (v_theirs = 'admin' or p_role = 'admin')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.workspace_members set role = p_role where workspace_id = p_workspace_id and user_id = p_user_id;
end;
$$;
revoke execute on function public.set_workspace_member_role(uuid, uuid, text) from public, anon;
grant execute on function public.set_workspace_member_role(uuid, uuid, text) to authenticated;

-- Remove a member, or leave (p_user_id = me). The owner can't leave or be removed.
create or replace function public.remove_workspace_member(p_workspace_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mine   text := public.workspace_role(p_workspace_id);
  v_theirs text;
begin
  if v_mine is null then
    raise exception 'workspace not found' using errcode = 'P0002';
  end if;
  select role into v_theirs from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
  if v_theirs is null then
    raise exception 'member not found' using errcode = 'P0002';
  end if;
  if v_theirs = 'owner' then
    raise exception 'the owner can''t leave; delete the workspace instead' using errcode = '42501';
  end if;
  if p_user_id <> auth.uid()
     and not (v_mine = 'owner' or (v_mine = 'admin' and v_theirs in ('editor', 'viewer'))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
end;
$$;
revoke execute on function public.remove_workspace_member(uuid, uuid) from public, anon;
grant execute on function public.remove_workspace_member(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Existing functions, scoped to a space
-- -----------------------------------------------------------------------------
drop function public.dashboard_stats();
create function public.dashboard_stats(p_workspace_id uuid default null)
returns table (total_posts bigint, favorite_posts bigint, archived_posts bigint, total_collections bigint, total_tags bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    (select count(*) from public.saved_posts where workspace_id is not distinct from p_workspace_id and not is_archived),
    (select count(*) from public.saved_posts where workspace_id is not distinct from p_workspace_id and is_favorite and not is_archived),
    (select count(*) from public.saved_posts where workspace_id is not distinct from p_workspace_id and is_archived),
    (select count(*) from public.collections where workspace_id is not distinct from p_workspace_id),
    (select count(*) from public.tags where workspace_id is not distinct from p_workspace_id);
$$;
revoke execute on function public.dashboard_stats(uuid) from public, anon;
grant execute on function public.dashboard_stats(uuid) to authenticated;

-- Collection sharing (D-025) stays for personal collections; workspaces share by membership.
create or replace function public._owns_collection(p_collection_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.collections c
                 where c.id = p_collection_id and c.user_id = auth.uid() and c.workspace_id is null);
$$;

-- The extension API works on the personal library.
create or replace function public.api_library(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public._api_user(p_token);
begin
  return jsonb_build_object(
    'user', (select jsonb_build_object('email', u.email, 'name', p.display_name)
               from auth.users u left join public.profiles p on p.id = u.id where u.id = v_uid),
    'collections', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color, 'icon', icon) order by position, name)
                               from public.collections where user_id = v_uid and workspace_id is null), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color) order by name)
                        from public.tags where user_id = v_uid and workspace_id is null), '[]'::jsonb)
  );
end;
$$;

create or replace function public.api_find_post(p_token text, p_canonical_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public._api_user(p_token);
begin
  return (select jsonb_build_object('id', id, 'title', title)
            from public.saved_posts where user_id = v_uid and workspace_id is null and canonical_key = p_canonical_key);
end;
$$;

create or replace function public.api_save_post(
  p_token text,
  p_url text,
  p_canonical_key text,
  p_title text,
  p_notes text default null,
  p_collection_id uuid default null,
  p_tag_names text[] default '{}',
  p_original_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := public._api_user(p_token);
  v_post_id uuid;
  v_name    text;
  v_tag_id  uuid;
begin
  if not public._consume_rate_limit(v_uid, 'api.save', 60, 60) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  if coalesce(array_length(p_tag_names, 1), 0) > 20 then
    raise exception 'too many tags' using errcode = '22023';
  end if;

  select id into v_post_id from public.saved_posts where user_id = v_uid and workspace_id is null and canonical_key = p_canonical_key;
  if v_post_id is not null then
    return jsonb_build_object('id', v_post_id, 'duplicate', true);
  end if;

  -- Composite FK (collection_id, user_id) rejects another user's collection;
  -- the space guard rejects one of the user's workspace collections.
  insert into public.saved_posts (user_id, url, original_url, canonical_key, title, notes, collection_id, position)
  values (v_uid, p_url, nullif(p_original_url, p_url), p_canonical_key, btrim(p_title),
          nullif(btrim(coalesce(p_notes, '')), ''), p_collection_id, -extract(epoch from now()))
  returning id into v_post_id;

  foreach v_name in array coalesce(p_tag_names, '{}') loop
    v_name := btrim(regexp_replace(coalesce(v_name, ''), '^#+', ''));
    continue when v_name = '';
    select id into v_tag_id from public.tags where user_id = v_uid and workspace_id is null and lower(btrim(name)) = lower(v_name);
    if v_tag_id is null then
      insert into public.tags (user_id, name) values (v_uid, left(v_name, 40)) returning id into v_tag_id;
    end if;
    insert into public.post_tags (post_id, tag_id, user_id) values (v_post_id, v_tag_id, v_uid) on conflict do nothing;
  end loop;

  return jsonb_build_object('id', v_post_id, 'duplicate', false);
end;
$$;
