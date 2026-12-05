-- =============================================================================
-- Smart Inbox: newly saved posts that haven't been filed yet.
--
-- in_inbox is maintained by the database, so every way of saving (web app,
-- extension/API, any library) behaves the same:
--   * a new post enters the inbox unless it was saved straight into a collection;
--   * it leaves when it's put into a collection, archived, or marked done
--     (in_inbox = false, set by the app);
--   * it can be put back (in_inbox = true) to undo.
-- =============================================================================

alter table public.saved_posts add column in_inbox boolean not null default false;

create index saved_posts_inbox_idx on public.saved_posts (user_id, workspace_id, created_at desc) where in_inbox;

create or replace function public._inbox_state()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.in_inbox := new.collection_id is null and not new.is_archived;
  else
    if new.collection_id is not null and new.collection_id is distinct from old.collection_id then
      new.in_inbox := false;
    end if;
    if new.is_archived then
      new.in_inbox := false;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public._inbox_state() from public, anon, authenticated;

create trigger saved_posts_inbox_state
  before insert or update on public.saved_posts
  for each row execute function public._inbox_state();

-- Start the inbox with posts that were never organised: no collection, no tags,
-- not archived. (updated_at is left alone: this isn't an edit by the user.)
alter table public.saved_posts disable trigger saved_posts_set_updated_at;
update public.saved_posts sp
   set in_inbox = true
 where sp.collection_id is null
   and not sp.is_archived
   and not exists (select 1 from public.post_tags pt where pt.post_id = sp.id);
alter table public.saved_posts enable trigger saved_posts_set_updated_at;
