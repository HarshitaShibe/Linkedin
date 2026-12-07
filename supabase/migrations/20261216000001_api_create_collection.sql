-- =============================================================================
-- Create a collection from the browser extension (POST /api/v1/collections).
-- Same model as api_save_post: the token identifies the user, the extension
-- works on the personal library, and writes are rate-limited per user.
-- A collection with the same name (case and spaces ignored) is returned
-- instead of failing, so a retried request never creates two.
-- =============================================================================

create or replace function public.api_create_collection(p_token text, p_name text, p_color text default 'slate')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := public._api_user(p_token);
  v_name text := btrim(coalesce(p_name, ''));
  v_row  public.collections;
begin
  if v_name = '' or char_length(v_name) > 60 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  if not public._consume_rate_limit(v_uid, 'api.collection', 20, 60) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;

  select * into v_row from public.collections
   where user_id = v_uid and workspace_id is null and lower(btrim(name)) = lower(v_name);
  if found then
    return jsonb_build_object('id', v_row.id, 'name', v_row.name, 'color', v_row.color, 'icon', v_row.icon, 'existing', true);
  end if;

  insert into public.collections (user_id, name, color, position)
  values (v_uid, v_name, coalesce(p_color, 'slate'),
          coalesce((select max(position) from public.collections where user_id = v_uid and workspace_id is null), 0) + 1)
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'name', v_row.name, 'color', v_row.color, 'icon', v_row.icon, 'existing', false);
end;
$$;

revoke execute on function public.api_create_collection(text, text, text) from public;
grant execute on function public.api_create_collection(text, text, text) to anon, authenticated;
