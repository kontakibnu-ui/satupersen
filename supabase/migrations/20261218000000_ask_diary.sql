-- "Tanya diary-mu" (PRD.md ASK), decided by the user on 2026-12-18: full-text
-- search in Postgres, no embeddings and no new provider. Three things here:
--   1. entries.search, a column the database derives from `content` itself, so
--      it can never lag behind the text (ASK-8). It is the user's own data under
--      the same row level security as the entry, and no app code selects it.
--   2. ask_usage and its two functions: the daily question quota (ASK-10), taken
--      under a per user lock like reserve_study_check.
--   3. search_entries, which runs with the caller's rights (never the service
--      role) and still filters `user_id = auth.uid()` itself (PRD.md §7).
-- Also: ai_usage.feature learns 'ask', and reports.type learns 'yearly'
-- (REPORT-5), so one migration covers both features of 2026-12-18.

-- 1. The search column ----------------------------------------------------
alter table public.entries
  add column search tsvector
  generated always as (to_tsvector('indonesian'::regconfig, content)) stored;

create index entries_search_idx on public.entries using gin (search);

-- 2. The daily quota ------------------------------------------------------
create table public.ask_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  count smallint not null check (count >= 0),
  primary key (user_id, date)
);

alter table public.ask_usage enable row level security;

revoke all on public.ask_usage from anon, authenticated;
grant select on public.ask_usage to authenticated;
grant select, insert, update, delete on public.ask_usage to service_role;

create policy ask_usage_owner_select on public.ask_usage
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Takes one question from the day's quota, or answers null when the day is full.
-- Two questions at once cannot both take the last one: the lock is per user.
create function public.reserve_ask(p_user uuid, p_date date, p_limit integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  used integer;
begin
  if p_limit < 1 then
    raise exception 'invalid ask limit';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ask:' || p_user::text, 0));

  select count into used
  from public.ask_usage
  where user_id = p_user and date = p_date;

  if coalesce(used, 0) >= p_limit then
    return null;
  end if;

  insert into public.ask_usage as usage (user_id, date, count)
  values (p_user, p_date, 1)
  on conflict (user_id, date) do update set count = usage.count + 1
  returning usage.count into used;

  return used;
end;
$$;

-- Gives a question back when the model call failed: a failed answer is not a
-- question asked (ASK-10).
create function public.release_ask(p_user uuid, p_date date)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ask:' || p_user::text, 0));

  update public.ask_usage
  set count = greatest(0, count - 1)
  where user_id = p_user and date = p_date;
end;
$$;

revoke all on function public.reserve_ask(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.release_ask(uuid, date) from public, anon, authenticated;
grant execute on function public.reserve_ask(uuid, date, integer) to service_role;
grant execute on function public.release_ask(uuid, date) to service_role;

-- 3. The search -----------------------------------------------------------
-- `p_terms` are the key words the server took from the question. They are
-- turned into the same stems the entries were indexed with (the `indonesian`
-- configuration has no stop word list, so the server drops the common words
-- before calling). An entry qualifies when it holds at least half of the
-- distinct stems; the most matching come first, newer first on ties. The
-- snippet is the text around the matches, not the whole entry (ASK-9).
-- Runs as the caller: row level security applies, and the explicit user filter
-- keeps the isolation even if a policy is ever loosened by mistake.
create function public.search_entries(p_terms text[], p_since date, p_limit integer default 8)
returns table (entry_date date, snippet text, matched integer)
language sql
stable
set search_path = ''
as $$
  with stems as (
    select coalesce(array_agg(distinct stem), '{}'::text[]) as list
    from unnest(
      tsvector_to_array(to_tsvector('indonesian'::regconfig, array_to_string(p_terms, ' ')))
    ) as stem
  ),
  wanted as (
    select
      list,
      cardinality(list) as total,
      case
        when cardinality(list) = 0 then null::tsquery
        else (
          select string_agg(plainto_tsquery('simple'::regconfig, item)::text, ' | ')::tsquery
          from unnest(list) as item
        )
      end as either
    from stems
  ),
  scored as (
    select
      e.date as entry_date,
      e.content,
      wanted.either,
      (
        select count(*)::integer
        from unnest(wanted.list) as item
        where e.search @@ plainto_tsquery('simple'::regconfig, item)
      ) as matched
    from public.entries e
    cross join wanted
    where wanted.total > 0
      and e.user_id = (select auth.uid())
      and e.content <> ''
      and (p_since is null or e.date >= p_since)
      and e.search @@ wanted.either
  )
  select
    scored.entry_date,
    -- ts_headline needs marks around the matches; they are removed again so the
    -- snippet is plain text (an empty StartSel is read as a comma).
    replace(
      ts_headline(
        'indonesian'::regconfig,
        scored.content,
        scored.either,
        'StartSel=§§, StopSel=§§, MaxFragments=2, MaxWords=60, MinWords=20, ShortWord=2, FragmentDelimiter= ... '
      ),
      '§§',
      ''
    ) as snippet,
    scored.matched
  from scored, wanted
  where scored.matched >= greatest(1, ceil(wanted.total / 2.0)::integer)
  order by scored.matched desc, scored.entry_date desc
  limit least(greatest(p_limit, 1), 8);
$$;

revoke all on function public.search_entries(text[], date, integer) from public, anon;
grant execute on function public.search_entries(text[], date, integer) to authenticated;

-- 4. Features the two new things report under ------------------------------
alter table public.ai_usage drop constraint ai_usage_feature_check;

alter table public.ai_usage
  add constraint ai_usage_feature_check
  check (feature in ('daily', 'chat', 'report', 'study', 'receipt', 'statement', 'money', 'goal', 'ask'));

alter table public.reports drop constraint reports_type_check;

alter table public.reports
  add constraint reports_type_check check (type in ('weekly', 'monthly', 'yearly'));
