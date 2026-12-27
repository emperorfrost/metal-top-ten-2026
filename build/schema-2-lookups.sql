-- Write-in checking. aoty_catalog = albums that count; aoty_lookups = what happened to each write-in.
create table public.aoty_catalog (
  key text primary key, artist text not null, album text not null, tags text[] not null, country text not null default '',
  source text not null check (source in ('lists','community')), added_at timestamptz not null default now()
);
create table public.aoty_lookups (
  key text primary key, artist text not null, album text not null, tags text[] not null,
  status text not null check (status in ('checking','found','not_found','not_2026','not_metal','error')),
  catalog_key text references public.aoty_catalog(key), detail text, tries int not null default 1, checked_at timestamptz not null default now()
);
alter table public.aoty_catalog enable row level security;
alter table public.aoty_lookups enable row level security;
revoke all on public.aoty_catalog, public.aoty_lookups from public, anon, authenticated;

create function public.aoty_key(a text, b text) returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(trim(a)), '[^[:alnum:]]', '', 'g') || '|' || regexp_replace(lower(trim(b)), '[^[:alnum:]]', '', 'g');
$$;

-- Service only: mirror the published catalogue (docs/albums.js).
create function public.aoty_sync(p_albums jsonb) returns int language sql security definer set search_path = '' as $$
  with up as (
    insert into public.aoty_catalog (key, artist, album, tags, country, source)
    select distinct on (public.aoty_key(x->>'a', x->>'b')) public.aoty_key(x->>'a', x->>'b'), x->>'a', x->>'b', array(select jsonb_array_elements_text(x->'t')), coalesce(x->>'c',''), 'lists' from jsonb_array_elements(p_albums) x
    on conflict (key) do update set artist = excluded.artist, album = excluded.album, tags = excluded.tags, country = excluded.country, source = 'lists'
    returning 1) select count(*)::int from up;
$$;

-- Service only: hand out write-ins that need checking, each to one worker at a time.
create function public.aoty_claim(p_limit int) returns jsonb language sql security definer set search_path = '' as $$
  with todo as (
    select distinct on (p.key) p.key, p.artist, p.album, p.tags from public.aoty_picks p left join public.aoty_lookups l on l.key = p.key
    where not exists (select 1 from public.aoty_catalog c where c.key = p.key)
      and (l.key is null or (l.status = 'checking' and l.checked_at < now() - interval '3 minutes') or (l.status = 'error' and l.tries < 8 and l.checked_at < now() - interval '1 minute')
        or (l.status = 'not_found' and l.tries < 5 and l.checked_at < now() - interval '20 hours'))
    order by p.key, p.ballot_id),
  got as (
    insert into public.aoty_lookups (key, artist, album, tags, status) select key, artist, album, tags, 'checking' from todo limit p_limit
    on conflict (key) do update set status = 'checking', tries = public.aoty_lookups.tries + 1, checked_at = now()
      where public.aoty_lookups.status <> 'checking' or public.aoty_lookups.checked_at < now() - interval '3 minutes'
    returning key, artist, album, tags)
  select jsonb_build_object('items', (select coalesce(jsonb_agg(to_jsonb(got)), '[]') from got), 'left', greatest(0, (select count(*) from todo) - (select count(*) from got)));
$$;

-- Service only: record a result; a found album joins the catalogue.
create function public.aoty_resolve(p_key text, p_status text, p_detail text, p_album jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if p_status = 'found' then
    k := public.aoty_key(p_album->>'a', p_album->>'b');
    insert into public.aoty_catalog (key, artist, album, tags, country, source)
      values (k, p_album->>'a', p_album->>'b', array(select jsonb_array_elements_text(p_album->'t')), coalesce(p_album->>'c',''), 'community') on conflict (key) do nothing;
  end if;
  update public.aoty_lookups set status = p_status, detail = p_detail, catalog_key = k, checked_at = now() where key = p_key;
end $$;

-- Albums the community has added, for the browse page.
create function public.aoty_extra() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('a', artist, 'b', album, 'c', country, 't', to_jsonb(tags)) order by added_at), '[]') from public.aoty_catalog where source = 'community';
$$;

-- Only catalogue albums count. Misspellings resolve to the real album; one ballot counts an album once, at its best rank.
create or replace function public.aoty_results(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me bigint;
begin
  select id into me from public.aoty_ballots where token_hash = encode(sha256(p_token::text::bytea), 'hex');
  if me is null then raise exception 'vote_first'; end if;
  return jsonb_build_object('ballots', (select count(*) from public.aoty_ballots),
    'unlisted', (select coalesce(jsonb_agg(jsonb_build_object('a', p.artist, 'b', p.album, 's', coalesce(l.status, 'checking')) order by p.rank), '[]') from public.aoty_picks p
      left join public.aoty_lookups l on l.key = p.key where p.ballot_id = me and l.catalog_key is null and not exists (select 1 from public.aoty_catalog c where c.key = p.key)),
    'rows', (select coalesce(jsonb_agg(to_jsonb(q) order by q.points desc, q.votes desc, q.firsts desc, q.a), '[]') from (
      select c.artist a, c.album b, to_jsonb(c.tags) t, sum(11 - v.rank)::int points, count(*)::int votes, (count(*) filter (where v.rank = 1))::int firsts
      from (select p.ballot_id, coalesce(l.catalog_key, p.key) k, min(p.rank) rank from public.aoty_picks p left join public.aoty_lookups l on l.key = p.key group by 1, 2) v
      join public.aoty_catalog c on c.key = v.k group by c.key) q));
end $$;

revoke execute on function public.aoty_key(text,text), public.aoty_sync(jsonb), public.aoty_claim(int), public.aoty_resolve(text,text,text,jsonb), public.aoty_extra() from public, anon, authenticated;
grant execute on function public.aoty_sync(jsonb), public.aoty_claim(int), public.aoty_resolve(text,text,text,jsonb) to service_role;
grant execute on function public.aoty_extra() to anon, authenticated;
