-- =============================================================================
-- Pinned collections: a personal shortcut, shown first on the Overview and in
-- the sidebar. Pins belong to the person, not the collection, so pinning a
-- team workspace's collection doesn't change anyone else's view.
--
-- You can pin only collections you can see (checked under your own RLS), and
-- at most 50 in total.
-- =============================================================================

create table public.collection_pins (
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  pinned_at     timestamptz not null default now(),
  primary key (user_id, collection_id)
);
create index collection_pins_collection_idx on public.collection_pins (collection_id);

alter table public.collection_pins enable row level security;

create policy "pins_own_select" on public.collection_pins
  for select to authenticated using (user_id = (select auth.uid()));
create policy "pins_own_insert" on public.collection_pins
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.collections c where c.id = collection_id) -- visible to me under RLS
  );
create policy "pins_own_delete" on public.collection_pins
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.collection_pins to authenticated;

create or replace function public._pin_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.collection_pins where user_id = new.user_id) >= 50 then
    raise exception 'pin limit reached' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger collection_pins_limit
  before insert on public.collection_pins
  for each row execute function public._pin_limit();
