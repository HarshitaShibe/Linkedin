-- =============================================================================
-- Self-service account deletion.
-- Deletes the caller's auth user; every user-owned table cascades from
-- auth.users, so all data goes with it. Only ever touches auth.uid().
-- =============================================================================

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.rate_limits where bucket like v_uid::text || ':%';
  delete from auth.users where id = v_uid;
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
