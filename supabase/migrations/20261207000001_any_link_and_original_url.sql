-- =============================================================================
-- Save links from any website, and keep the original short link.
--
-- * url: any http(s) URL (was linkedin.com only). Still: no whitespace,
--   no user:password@ part, at most 2048 characters.
-- * original_url: the short/redirect link the user started from (bit.ly,
--   lnkd.in, t.co, …), when it was resolved to `url` on the server. NULL otherwise.
-- * search_text now includes the URL, so searching "github" finds GitHub links.
-- * api_save_post gains p_original_url (default NULL; old callers keep working).
-- =============================================================================

alter table public.saved_posts drop constraint saved_posts_url_check;
alter table public.saved_posts add constraint saved_posts_url_check check (
  char_length(url) between 1 and 2048
  and url ~* '^https?://[^/?#@\s]+([/?#]|$)'
  and url !~ '\s'
);

alter table public.saved_posts add column original_url text check (
  original_url is null or (
    char_length(original_url) between 1 and 2048
    and original_url ~* '^https?://[^/?#@\s]+([/?#]|$)'
    and original_url !~ '\s'
  )
);

-- Generated columns can't be altered in place: drop (its index goes with it) and re-add.
alter table public.saved_posts drop column search_text;
alter table public.saved_posts add column search_text text generated always as (
  lower(coalesce(title, '') || ' ' || coalesce(description, '') || ' ' ||
        coalesce(notes, '') || ' ' || coalesce(author_name, '') || ' ' || url)
) stored;
create index saved_posts_search_trgm_idx on public.saved_posts using gin (search_text extensions.gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- api_save_post with the original (short) URL.
-- -----------------------------------------------------------------------------
drop function public.api_save_post(text, text, text, text, text, uuid, text[]);

create function public.api_save_post(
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

  select id into v_post_id from public.saved_posts where user_id = v_uid and canonical_key = p_canonical_key;
  if v_post_id is not null then
    return jsonb_build_object('id', v_post_id, 'duplicate', true);
  end if;

  -- Composite FK (collection_id, user_id) rejects another user's collection.
  insert into public.saved_posts (user_id, url, original_url, canonical_key, title, notes, collection_id, position)
  values (v_uid, p_url, nullif(p_original_url, p_url), p_canonical_key, btrim(p_title),
          nullif(btrim(coalesce(p_notes, '')), ''), p_collection_id, -extract(epoch from now()))
  returning id into v_post_id;

  foreach v_name in array coalesce(p_tag_names, '{}') loop
    v_name := btrim(regexp_replace(coalesce(v_name, ''), '^#+', ''));
    continue when v_name = '';
    select id into v_tag_id from public.tags where user_id = v_uid and lower(btrim(name)) = lower(v_name);
    if v_tag_id is null then
      insert into public.tags (user_id, name) values (v_uid, left(v_name, 40)) returning id into v_tag_id;
    end if;
    insert into public.post_tags (post_id, tag_id, user_id) values (v_post_id, v_tag_id, v_uid) on conflict do nothing;
  end loop;

  return jsonb_build_object('id', v_post_id, 'duplicate', false);
end;
$$;

revoke execute on function public.api_save_post(text, text, text, text, text, uuid, text[], text) from public;
grant execute on function public.api_save_post(text, text, text, text, text, uuid, text[], text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Rate limit for token callers of expensive server work (link resolution).
-- Only touches the token owner's own bucket.
-- -----------------------------------------------------------------------------
create or replace function public.api_consume_rate_limit(p_token text, p_action text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_action !~ '^api\.[a-z.]{1,40}$' or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit' using errcode = '22023';
  end if;
  return public._consume_rate_limit(public._api_user(p_token), p_action, p_limit, p_window_seconds);
end;
$$;
revoke execute on function public.api_consume_rate_limit(text, text, integer, integer) from public;
grant execute on function public.api_consume_rate_limit(text, text, integer, integer) to anon, authenticated;
