-- =============================================================================
-- Advanced search: ranked full-text search plus field filters.
--
-- search_tsv: weighted, stemmed (english) document: title A, author and
-- description B, notes C, link D. Words match by stem ("experiments" finds
-- "experiment"); search_text (trigram) still catches partial words and URLs.
--
-- search_posts() runs as the caller (SECURITY INVOKER), so RLS decides what can
-- be found; p_workspace_id picks the library (null = personal).
-- =============================================================================

alter table public.saved_posts add column search_tsv tsvector generated always as (
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(author_name, '')), 'B') ||
  setweight(to_tsvector('english', coalesce(description, '')), 'B') ||
  setweight(to_tsvector('english', coalesce(notes, '')), 'C') ||
  setweight(to_tsvector('simple', coalesce(url, '')), 'D')
) stored;
create index saved_posts_search_tsv_idx on public.saved_posts using gin (search_tsv);

-- Escape LIKE wildcards in user input.
create or replace function public._like(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '%' || replace(replace(replace(lower(coalesce(p, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
$$;

create or replace function public.search_posts(
  p_workspace_id   uuid    default null,
  p_words          text[]  default '{}',  -- each must match (stemmed full text, or substring)
  p_phrases        text[]  default '{}',  -- each must appear as written
  p_exclude        text[]  default '{}',  -- none may appear
  p_title          text[]  default '{}',
  p_notes          text[]  default '{}',
  p_authors        text[]  default '{}',  -- any of
  p_sites          text[]  default '{}',  -- any of (domain or subdomain)
  p_tag_names      text[]  default '{}',  -- all of
  p_tag_ids        uuid[]  default '{}',  -- any of (the filter bar)
  p_collection_ids uuid[]  default '{}',  -- any of
  p_collection_names text[] default '{}', -- any of
  p_unsorted       boolean default false,
  p_favorite       boolean default false,
  p_inbox          boolean default false,
  p_archived       text    default 'exclude', -- exclude | only | include
  p_has            text[]  default '{}',  -- notes, tags, description, author, shortlink
  p_after          date    default null,
  p_before         date    default null,
  p_sort           text    default 'relevance',
  p_limit          integer default 30,
  p_offset         integer default 0
)
returns table (id uuid, rank real, total bigint)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_query tsquery;
  t text;
begin
  if coalesce(array_length(p_words, 1), 0) + coalesce(array_length(p_phrases, 1), 0) + coalesce(array_length(p_exclude, 1), 0)
     + coalesce(array_length(p_title, 1), 0) + coalesce(array_length(p_notes, 1), 0) + coalesce(array_length(p_authors, 1), 0)
     + coalesce(array_length(p_sites, 1), 0) + coalesce(array_length(p_tag_names, 1), 0) > 60 then
    raise exception 'query too long' using errcode = '22023';
  end if;
  -- Ranking query: any of the words or phrases (OR), so partial matches still rank.
  foreach t in array p_words || p_phrases || p_title || p_notes loop
    if numnode(plainto_tsquery('english', t)) > 0 then
      v_query := case when v_query is null then plainto_tsquery('english', t) else v_query || plainto_tsquery('english', t) end;
    end if;
  end loop;

  return query
  with hits as (
    select sp.id, sp.created_at, sp.title, sp.position, sp.last_opened_at,
           (case when v_query is null then 0 else ts_rank_cd(sp.search_tsv, v_query, 1) end
            + (select count(*) from unnest(p_words || p_phrases) w where lower(sp.title) like public._like(w)) * 0.5)::real as score
    from public.saved_posts sp
    where sp.workspace_id is not distinct from p_workspace_id
      and case p_archived when 'only' then sp.is_archived when 'include' then true else not sp.is_archived end
      and (not p_favorite or sp.is_favorite)
      and (not p_inbox or sp.in_inbox)
      and (not p_unsorted or sp.collection_id is null)
      and (p_after is null or sp.created_at >= p_after::timestamptz)
      and (p_before is null or sp.created_at < (p_before + 1)::timestamptz)
      -- words: stemmed full-text OR substring (partial words, links)
      and not exists (select 1 from unnest(p_words) w
                      where not (sp.search_tsv @@ plainto_tsquery('english', w) or sp.search_text like public._like(w)))
      and not exists (select 1 from unnest(p_phrases) ph where sp.search_text not like public._like(ph))
      and not exists (select 1 from unnest(p_exclude) x where sp.search_text like public._like(x))
      and not exists (select 1 from unnest(p_title) w where lower(sp.title) not like public._like(w))
      and not exists (select 1 from unnest(p_notes) w where lower(coalesce(sp.notes, '')) not like public._like(w))
      and (cardinality(p_authors) = 0 or exists (select 1 from unnest(p_authors) a where lower(coalesce(sp.author_name, '')) like public._like(a)))
      and (cardinality(p_sites) = 0 or exists (
            select 1 from unnest(p_sites) s,
                   lateral (select lower(split_part(split_part(split_part(sp.url, '://', 2), '/', 1), ':', 1)) as host) h
            where h.host = lower(s) or h.host like '%.' || lower(s)))
      and not exists (select 1 from unnest(p_tag_names) tn
                      where not exists (select 1 from public.post_tags pt join public.tags tg on tg.id = pt.tag_id
                                        where pt.post_id = sp.id and lower(tg.name) = lower(tn)))
      and (cardinality(p_tag_ids) = 0 or exists (select 1 from public.post_tags pt where pt.post_id = sp.id and pt.tag_id = any (p_tag_ids)))
      and (cardinality(p_collection_ids) = 0 or sp.collection_id = any (p_collection_ids))
      and (cardinality(p_collection_names) = 0 or exists (
            select 1 from public.collections c
            where c.id = sp.collection_id and exists (select 1 from unnest(p_collection_names) cn where lower(btrim(c.name)) = lower(btrim(cn)))))
      and (not 'notes' = any (p_has) or btrim(coalesce(sp.notes, '')) <> '')
      and (not 'description' = any (p_has) or btrim(coalesce(sp.description, '')) <> '')
      and (not 'author' = any (p_has) or btrim(coalesce(sp.author_name, '')) <> '')
      and (not 'shortlink' = any (p_has) or sp.original_url is not null)
      and (not 'tags' = any (p_has) or exists (select 1 from public.post_tags pt where pt.post_id = sp.id))
  )
  select h.id, h.score, count(*) over ()
  from hits h
  order by
    case when p_sort = 'relevance' then h.score end desc nulls last,
    case when p_sort = 'oldest' then h.created_at end asc,
    case when p_sort = 'title' then lower(h.title) end asc,
    case when p_sort = 'custom' then h.position end asc,
    case when p_sort = 'recently_opened' then h.last_opened_at end desc nulls last,
    h.created_at desc,
    h.id
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
end;
$$;

revoke execute on function public.search_posts(uuid, text[], text[], text[], text[], text[], text[], text[], text[], uuid[], uuid[], text[], boolean, boolean, boolean, text, text[], date, date, text, integer, integer) from public, anon;
grant execute on function public.search_posts(uuid, text[], text[], text[], text[], text[], text[], text[], text[], uuid[], uuid[], text[], boolean, boolean, boolean, text, text[], date, date, text, integer, integer) to authenticated;
