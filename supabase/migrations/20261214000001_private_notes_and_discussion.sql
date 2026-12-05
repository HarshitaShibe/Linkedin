-- =============================================================================
-- Personal notes + collaboration (workspaces).
--
-- In a workspace, a post's `notes` are team notes: everyone in it can read
-- them. Two additions:
--   post_private_notes: your own notes on a workspace post, visible only to you.
--   post_comments:      a discussion on a workspace post. Every member reads it;
--                       editors and above write; you edit your own comments;
--                       you or an admin/owner delete them.
-- Personal-library posts have neither (their notes are already private and
-- there is nobody to discuss with).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Private notes
-- -----------------------------------------------------------------------------
create table public.post_private_notes (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  post_id    uuid not null references public.saved_posts (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 10000),
  updated_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index post_private_notes_post_idx on public.post_private_notes (post_id);

alter table public.post_private_notes enable row level security;

-- Only your own notes, only on workspace posts you can see.
create policy "private_notes_own_select" on public.post_private_notes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "private_notes_own_insert" on public.post_private_notes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.saved_posts sp where sp.id = post_id and sp.workspace_id is not null)
  );
create policy "private_notes_own_update" on public.post_private_notes
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.saved_posts sp where sp.id = post_id));
create policy "private_notes_own_delete" on public.post_private_notes
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.post_private_notes from anon, authenticated;
grant select, insert, delete on public.post_private_notes to authenticated;
grant update (body) on public.post_private_notes to authenticated;

create trigger post_private_notes_set_updated_at
  before update on public.post_private_notes
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Discussion
-- -----------------------------------------------------------------------------
create table public.post_comments (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.saved_posts (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  author_id    uuid references auth.users (id) on delete set null, -- kept as "Former member" if the account goes
  body         text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at   timestamptz not null default now(),
  edited_at    timestamptz
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);
create index post_comments_workspace_idx on public.post_comments (workspace_id);

-- The database decides who wrote it and where it belongs; only the text can change afterwards.
create or replace function public._comment_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  if tg_op = 'INSERT' then
    select sp.workspace_id into v_ws from public.saved_posts sp where sp.id = new.post_id;
    if v_ws is null then
      raise exception 'comments are only available on workspace posts' using errcode = '23514';
    end if;
    new.workspace_id := v_ws;
    new.author_id := auth.uid();
    new.created_at := now();
    new.edited_at := null;
  else
    new.id := old.id;
    new.post_id := old.post_id;
    new.workspace_id := old.workspace_id;
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    if new.body is distinct from old.body then
      new.edited_at := now();
    else
      new.edited_at := old.edited_at;
    end if;
  end if;
  return new;
end;
$$;

create trigger post_comments_guard
  before insert or update on public.post_comments
  for each row execute function public._comment_guard();

alter table public.post_comments enable row level security;

create policy "comments_member_select" on public.post_comments
  for select to authenticated using (workspace_id in (select public._my_workspaces('viewer')));
create policy "comments_editor_insert" on public.post_comments
  for insert to authenticated
  with check (author_id = (select auth.uid()) and workspace_id in (select public._my_workspaces('editor')));
create policy "comments_author_update" on public.post_comments
  for update to authenticated
  using (author_id = (select auth.uid()) and workspace_id in (select public._my_workspaces('editor')))
  with check (author_id = (select auth.uid()));
create policy "comments_author_or_admin_delete" on public.post_comments
  for delete to authenticated
  using (
    (author_id = (select auth.uid()) and workspace_id in (select public._my_workspaces('viewer')))
    or workspace_id in (select public._my_workspaces('admin'))
  );

revoke all on public.post_comments from anon, authenticated;
grant select, insert, delete on public.post_comments to authenticated;
grant update (body) on public.post_comments to authenticated;

-- -----------------------------------------------------------------------------
-- Leaving or being removed from a workspace removes your private notes there.
-- (Comments stay with the discussion, like any team record.)
-- -----------------------------------------------------------------------------
create or replace function public._member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.post_private_notes n
   using public.saved_posts sp
   where n.post_id = sp.id
     and sp.workspace_id = old.workspace_id
     and n.user_id = old.user_id;
  return old;
end;
$$;
revoke execute on function public._member_left() from public, anon, authenticated;

create trigger workspace_members_left
  after delete on public.workspace_members
  for each row execute function public._member_left();

-- Pins (20261213000001) granted on top of Supabase's default table privileges;
-- tighten them to exactly what the policies use.
revoke all on public.collection_pins from anon, authenticated;
grant select, insert, delete on public.collection_pins to authenticated;
