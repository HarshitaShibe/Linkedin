-- =============================================================================
-- Rate limiting (fixed window, stored in Postgres so it works across
-- serverless instances without extra infrastructure).
--
-- Callers can only consume buckets for their own user id: the key is always
-- prefixed with auth.uid() inside the function, so one user cannot exhaust
-- another user's quota.
-- =============================================================================

create table public.rate_limits (
  bucket       text primary key,
  window_start timestamptz not null,
  count        integer not null
);

alter table public.rate_limits enable row level security;
-- No policies: the table is only reachable through the security-definer function below.
revoke all on public.rate_limits from anon, authenticated;

create or replace function public.consume_rate_limit(p_action text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_bucket text;
  v_now    timestamptz := now();
  v_count  integer;
begin
  if v_uid is null then
    return false;
  end if;
  if p_limit < 1 or p_window_seconds < 1 or char_length(p_action) > 64 then
    raise exception 'invalid rate limit arguments';
  end if;

  v_bucket := v_uid::text || ':' || p_action;

  insert into public.rate_limits as r (bucket, window_start, count)
  values (v_bucket, v_now, 1)
  on conflict (bucket) do update
    set count = case
                  when r.window_start <= v_now - make_interval(secs => p_window_seconds) then 1
                  else r.count + 1
                end,
        window_start = case
                  when r.window_start <= v_now - make_interval(secs => p_window_seconds) then v_now
                  else r.window_start
                end
  returning count into v_count;

  return v_count <= p_limit;
end;
$$;

revoke execute on function public.consume_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.consume_rate_limit(text, integer, integer) to authenticated;
