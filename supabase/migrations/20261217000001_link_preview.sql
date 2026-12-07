-- =============================================================================
-- Link previews (D-037): public metadata for a saved link that isn't on LinkedIn
-- (page title, description, image, site; GitHub language and stars; YouTube
-- channel and duration; paper authors and venue).
--
-- * Fetched by the web app's server from the page's own public metadata, then
--   written to the item with the saver's own access (RLS for the web app, the
--   token function below for the extension). There is no service key involved.
-- * It's display data the user's own request produced, with the same trust as
--   the title they type: the app validates it again when reading it.
-- * Refreshing it is bookkeeping, not an edit: "last edited" ignores it.
-- * LinkedIn links never get one: LinkedIn is never requested (D-002, D-018).
-- =============================================================================

alter table public.saved_posts
  add column preview jsonb,
  add column preview_fetched_at timestamptz,
  add constraint saved_posts_preview_check check (
    preview is null or (jsonb_typeof(preview) = 'object' and pg_column_size(preview) <= 16384)
  );

create or replace function public._saved_posts_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['updated_at', 'last_opened_at', 'position', 'in_inbox', 'search_text', 'search_tsv', 'source', 'preview', 'preview_fetched_at'])
     = (to_jsonb(old) - array['updated_at', 'last_opened_at', 'position', 'in_inbox', 'search_text', 'search_tsv', 'source', 'preview', 'preview_fetched_at']) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- The extension's saves are written through the token, so their preview is too.
-- Only the token owner's personal items; at most 60 a minute.
create or replace function public.api_set_post_preview(p_token text, p_post_id uuid, p_preview jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := public._api_user(p_token);
begin
  if not public._consume_rate_limit(v_uid, 'api.preview.write', 60, 60) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  update public.saved_posts
     set preview = p_preview, preview_fetched_at = now()
   where id = p_post_id and user_id = v_uid and workspace_id is null;
  return found;
end;
$$;

revoke execute on function public.api_set_post_preview(text, uuid, jsonb) from public;
grant execute on function public.api_set_post_preview(text, uuid, jsonb) to anon, authenticated;
