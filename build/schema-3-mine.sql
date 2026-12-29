-- aoty_results also tells the caller where each of their own picks sat on their ballot (mine, null for the rest).
create or replace function public.aoty_results(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me bigint;
begin
  select id into me from public.aoty_ballots where token_hash = encode(sha256(p_token::text::bytea), 'hex');
  if me is null then raise exception 'vote_first'; end if;
  return jsonb_build_object('ballots', (select count(*) from public.aoty_ballots),
    'unlisted', (select coalesce(jsonb_agg(jsonb_build_object('a', p.artist, 'b', p.album, 's', coalesce(l.status, 'checking')) order by p.rank), '[]') from public.aoty_picks p
      left join public.aoty_lookups l on l.key = p.key where p.ballot_id = me and l.catalog_key is null and not exists (select 1 from public.aoty_catalog c where c.key = p.key)),
    'rows', (select coalesce(jsonb_agg(to_jsonb(q) order by q.points desc, q.votes desc, q.firsts desc, q.a), '[]') from (
      select c.artist a, c.album b, to_jsonb(c.tags) t, sum(11 - v.rank)::int points, count(*)::int votes, (count(*) filter (where v.rank = 1))::int firsts,
        min(v.rank) filter (where v.ballot_id = me) mine
      from (select p.ballot_id, coalesce(l.catalog_key, p.key) k, min(p.rank) rank from public.aoty_picks p left join public.aoty_lookups l on l.key = p.key group by 1, 2) v
      join public.aoty_catalog c on c.key = v.k group by c.key) q));
end $$;
