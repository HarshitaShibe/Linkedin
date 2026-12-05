-- =============================================================================
-- Personal API tokens for the browser extension.
--
-- Tokens are random 192-bit secrets shown to the user once; only their SHA-256
-- hash is stored. Token-authenticated functions below are SECURITY DEFINER:
-- each one resolves the token to exactly one user id and only ever touches
-- rows with that user id, so no service-role key is needed anywhere.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create table public.api_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  token_hash   text not null unique,
  token_prefix text not null,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

create index api_tokens_user_idx on public.api_tokens (user_id);

alter table public.api_tokens enable row level security;
-- Owners can list and revoke (delete) their tokens. Creation only via create_api_token().
create policy "api_tokens_select_own" on public.api_tokens
  for select to authenticated using (user_id = (select auth.uid()));
create policy "api_tokens_delete_own" on public.api_tokens
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.api_tokens from anon;
revoke insert, update on public.api_tokens from authenticated;
-- token_hash is never readable by clients.
revoke select on public.api_tokens from authenticated;
grant select (id, name, token_prefix, created_at, last_used_at) on public.api_tokens to authenticated;

-- -----------------------------------------------------------------------------
-- Shared rate-limit core (used by the session-based and token-based paths).
-- -----------------------------------------------------------------------------
create or replace function public._consume_rate_limit(p_uid uuid, p_action text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket text := p_uid::text || ':' || p_action;
  v_now    timestamptz := now();
  v_count  integer;
begin
  insert into public.rate_limits as r (bucket, window_start, count)
  values (v_bucket, v_now, 1)
  on conflict (bucket) do update
    set count = case when r.window_start <= v_now - make_interval(secs => p_window_seconds) then 1 else r.count + 1 end,
        window_start = case when r.window_start <= v_now - make_interval(secs => p_window_seconds) then v_now else r.window_start end
  returning count into v_count;
  return v_count <= p_limit;
end;
$$;
revoke execute on function public._consume_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Token management (session-authenticated).
-- -----------------------------------------------------------------------------
create or replace function public.create_api_token(p_name text)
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
  if (select count(*) from public.api_tokens where user_id = v_uid) >= 10 then
    raise exception 'token limit reached' using errcode = 'P0001', hint = 'Revoke an existing token first.';
  end if;
  if not public._consume_rate_limit(v_uid, 'token.create', 10, 3600) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  v_token := 'psk_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.api_tokens (user_id, name, token_hash, token_prefix)
  values (v_uid, left(btrim(coalesce(nullif(btrim(p_name), ''), 'Token')), 60),
          encode(extensions.digest(v_token, 'sha256'), 'hex'), left(v_token, 12));
  return v_token;
end;
$$;
revoke execute on function public.create_api_token(text) from public, anon;
grant execute on function public.create_api_token(text) to authenticated;

-- -----------------------------------------------------------------------------
-- Token resolution (internal).
-- -----------------------------------------------------------------------------
create or replace function public._api_user(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  if p_token is null or p_token !~ '^psk_[0-9a-f]{48}$' then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  update public.api_tokens
     set last_used_at = now()
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  returning user_id into v_uid;
  if v_uid is null then
    raise exception 'invalid token' using errcode = '28000';
  end if;
  return v_uid;
end;
$$;
revoke execute on function public._api_user(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Token-authenticated API (called by the Next.js /api/v1 routes).
-- -----------------------------------------------------------------------------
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
                               from public.collections where user_id = v_uid), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'color', color) order by name)
                        from public.tags where user_id = v_uid), '[]'::jsonb)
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
            from public.saved_posts where user_id = v_uid and canonical_key = p_canonical_key);
end;
$$;

create or replace function public.api_save_post(
  p_token text,
  p_url text,
  p_canonical_key text,
  p_title text,
  p_notes text default null,
  p_collection_id uuid default null,
  p_tag_names text[] default '{}'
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
  insert into public.saved_posts (user_id, url, canonical_key, title, notes, collection_id, position)
  values (v_uid, p_url, p_canonical_key, btrim(p_title), nullif(btrim(coalesce(p_notes, '')), ''), p_collection_id,
          -extract(epoch from now()))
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

revoke execute on function public.api_library(text) from public;
revoke execute on function public.api_find_post(text, text) from public;
revoke execute on function public.api_save_post(text, text, text, text, text, uuid, text[]) from public;
grant execute on function public.api_library(text) to anon, authenticated;
grant execute on function public.api_find_post(text, text) to anon, authenticated;
grant execute on function public.api_save_post(text, text, text, text, text, uuid, text[]) to anon, authenticated;
