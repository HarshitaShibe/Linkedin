-- =============================================================================
-- "Last edited" means edited: opening a post, reordering it or clearing it from
-- the inbox is bookkeeping and no longer moves saved_posts.updated_at.
-- Generated search columns are excluded because they are computed after
-- BEFORE triggers run.
-- =============================================================================

create or replace function public._saved_posts_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['updated_at', 'last_opened_at', 'position', 'in_inbox', 'search_text', 'search_tsv'])
     = (to_jsonb(old) - array['updated_at', 'last_opened_at', 'position', 'in_inbox', 'search_text', 'search_tsv']) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger saved_posts_set_updated_at on public.saved_posts;
create trigger saved_posts_set_updated_at
  before update on public.saved_posts
  for each row execute function public._saved_posts_updated_at();

-- "Recently updated" sort in the library.
create index saved_posts_user_updated_idx on public.saved_posts (user_id, updated_at desc);
