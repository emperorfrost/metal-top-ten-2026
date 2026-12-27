-- Metal top ten 2026: ballots. Tables are closed to the public; the page only calls the four functions below.
create table public.aoty_ballots (
  id bigint generated always as identity primary key,
  token_hash text not null unique,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index aoty_ballots_name on public.aoty_ballots (lower(name));
create table public.aoty_picks (
  ballot_id bigint not null references public.aoty_ballots(id) on delete cascade,
  rank int not null check (rank between 1 and 10),
  key text not null, artist text not null, album text not null, tags text[] not null,
  primary key (ballot_id, rank), unique (ballot_id, key)
);
create table public.aoty_settings (one boolean primary key default true check (one), voting_open boolean not null default true);
insert into public.aoty_settings default values;
alter table public.aoty_ballots enable row level security;
alter table public.aoty_picks enable row level security;
alter table public.aoty_settings enable row level security;
revoke all on public.aoty_ballots, public.aoty_picks, public.aoty_settings from public, anon, authenticated;

create function public.aoty_status() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ballots', (select count(*) from public.aoty_ballots), 'open', (select voting_open from public.aoty_settings));
$$;

create function public.aoty_submit(p_token uuid, p_name text, p_picks jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h text := encode(sha256(p_token::text::bytea), 'hex'); v_name text := regexp_replace(trim(coalesce(p_name,'')), '\s+', ' ', 'g'); v_id bigint; r record; a text; b text; t text[];
begin
  if not (select voting_open from public.aoty_settings) then raise exception 'closed'; end if;
  if p_token is null then raise exception 'bad_token'; end if;
  if length(v_name) not between 2 and 40 then raise exception 'bad_name'; end if;
  if p_picks is null or jsonb_typeof(p_picks) <> 'array' or jsonb_array_length(p_picks) not between 1 and 10 then raise exception 'bad_picks'; end if;
  if exists (select 1 from public.aoty_ballots where lower(name) = lower(v_name) and token_hash <> h) then raise exception 'name_taken'; end if;
  insert into public.aoty_ballots (token_hash, name) values (h, v_name)
    on conflict (token_hash) do update set name = excluded.name, updated_at = now() returning id into v_id;
  delete from public.aoty_picks where ballot_id = v_id;
  for r in select value, ordinality from jsonb_array_elements(p_picks) with ordinality loop
    a := trim(coalesce(r.value->>'a','')); b := trim(coalesce(r.value->>'b',''));
    if length(a) not between 1 and 120 or length(b) not between 1 and 160 or jsonb_typeof(r.value->'t') is distinct from 'array' then raise exception 'bad_picks'; end if;
    select array_agg(x) into t from (select x from jsonb_array_elements_text(r.value->'t') x where x ~ '^[a-z0-9]{1,12}$' limit 4) q;
    if t is null then raise exception 'bad_picks'; end if;
    insert into public.aoty_picks values (v_id, r.ordinality, regexp_replace(lower(a), '[^[:alnum:]]', '', 'g') || '|' || regexp_replace(lower(b), '[^[:alnum:]]', '', 'g'), a, b, t);
  end loop;
  return jsonb_build_object('ok', true);
exception when unique_violation then
  if sqlerrm like '%aoty_ballots_name%' then raise exception 'name_taken'; else raise exception 'duplicate_pick'; end if;
end $$;

create function public.aoty_mine(p_token uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', b.name, 'picks', (select jsonb_agg(jsonb_build_object('a',artist,'b',album,'t',to_jsonb(tags)) order by rank) from public.aoty_picks where ballot_id = b.id))
  from public.aoty_ballots b where token_hash = encode(sha256(p_token::text::bytea), 'hex');
$$;

-- Rankings are returned only to someone who has submitted a ballot. 1st = 10 points ... 10th = 1.
create function public.aoty_results(p_token uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.aoty_ballots where token_hash = encode(sha256(p_token::text::bytea), 'hex')) then raise exception 'vote_first'; end if;
  return jsonb_build_object('ballots', (select count(*) from public.aoty_ballots), 'rows', (
    select coalesce(jsonb_agg(to_jsonb(q) order by q.points desc, q.votes desc, q.firsts desc, q.a), '[]') from (
      select min(artist) a, min(album) b, (array_agg(to_jsonb(tags) order by ballot_id))[1] t, sum(11 - rank)::int points, count(*)::int votes, (count(*) filter (where rank = 1))::int firsts
      from public.aoty_picks group by key) q));
end $$;

revoke execute on function public.aoty_status(), public.aoty_submit(uuid,text,jsonb), public.aoty_mine(uuid), public.aoty_results(uuid) from public;
grant execute on function public.aoty_status(), public.aoty_submit(uuid,text,jsonb), public.aoty_mine(uuid), public.aoty_results(uuid) to anon, authenticated;
