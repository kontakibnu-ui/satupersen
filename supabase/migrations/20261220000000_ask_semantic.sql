-- "Tanya diary-mu" learns to search by meaning (PRD.md ASK-11 to ASK-14), decided
-- by the user on 2026-12-20. The word search from 20261218000000_ask_diary.sql
-- stays; this adds a second way to find an entry, next to it. Four things:
--   1. The pgvector extension.
--   2. entries.content_hash, a column the database derives from `content`, so a
--      vector can be proven to come from the text as it is now.
--   3. entry_chunks: one row per piece of an entry, with the piece's place in the
--      entry (not a copy of its text) and its vector. Derived data, as sensitive
--      as the entry itself: row level security, written only by the server,
--      removed with the entry or the account, never exported.
--   4. Three functions: the search (runs with the caller's rights and still
--      filters `user_id = auth.uid()` itself), and the two the server uses to
--      find entries without a fresh vector and to store the vectors it made.
--
-- There is no vector index on purpose. Every search reads one user's rows only
-- (a few thousand pieces at the very most), which an exact scan answers in
-- milliseconds; an approximate index across all users would only add the
-- "filter after the index" trap and a build cost for nothing.

-- 1. The extension ----------------------------------------------------------
create extension if not exists vector with schema extensions;

-- 2. The freshness mark -----------------------------------------------------
alter table public.entries
  add column content_hash text
  generated always as (md5(content)) stored;

-- 3. The vectors ------------------------------------------------------------
create table public.entry_chunks (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.entries (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chunk_index smallint not null check (chunk_index >= 0),
  -- Where the piece sits in `entries.content`, counted in characters (code
  -- points) like Postgres counts them, so `substr` cuts the same piece.
  start_char integer not null check (start_char >= 0),
  end_char integer not null,
  -- The `content_hash` of the entry when the piece was cut. A vector whose hash
  -- is not the entry's hash any more is never used.
  content_hash text not null,
  model text not null check (char_length(model) between 1 and 200),
  embedding extensions.vector(1024) not null,
  created_at timestamptz not null default now(),
  unique (entry_id, chunk_index),
  check (end_char > start_char)
);

create index entry_chunks_user_idx on public.entry_chunks (user_id);

alter table public.entry_chunks enable row level security;

revoke all on public.entry_chunks from anon, authenticated;
grant select on public.entry_chunks to authenticated;
grant select, insert, update, delete on public.entry_chunks to service_role;

create policy entry_chunks_owner_select on public.entry_chunks
  for select to authenticated
  using (user_id = (select auth.uid()));

-- 4a. The search ------------------------------------------------------------
-- `p_embedding` is the question's vector as text ('[0.1,0.2,...]'), which is how
-- PostgREST hands a vector over. Only pieces made by `p_model` from the entry's
-- current text qualify. Rows come ordered nearest first; `similarity` is the
-- cosine similarity (1 = same direction), and the caller decides where "close
-- enough" begins, so that line can move without a migration.
create function public.search_entry_chunks(p_embedding text, p_model text, p_since date, p_limit integer default 8)
returns table (entry_date date, snippet text, similarity real)
language sql
stable
set search_path = ''
as $$
  with question as (
    select p_embedding::extensions.vector(1024) as v
  )
  select
    e.date as entry_date,
    substr(e.content, c.start_char + 1, c.end_char - c.start_char) as snippet,
    (1 - (c.embedding operator(extensions.<=>) question.v))::real as similarity
  from question
  cross join public.entry_chunks c
  join public.entries e on e.id = c.entry_id
  where c.user_id = (select auth.uid())
    and e.user_id = (select auth.uid())
    and c.model = p_model
    and c.content_hash = e.content_hash
    and btrim(e.content) <> ''
    and (p_since is null or e.date >= p_since)
  order by c.embedding operator(extensions.<=>) question.v
  limit least(greatest(p_limit, 1), 12);
$$;

revoke all on function public.search_entry_chunks(text, text, date, integer) from public, anon;
grant execute on function public.search_entry_chunks(text, text, date, integer) to authenticated;

-- 4b. What still needs a vector ---------------------------------------------
-- Newest entries first: what a person asks about is mostly recent. An entry with
-- no text is never listed, so it cannot be "pending" forever.
create function public.entries_needing_embedding(p_user uuid, p_model text, p_since date, p_limit integer)
returns table (entry_id uuid, entry_date date, entry_content text, entry_hash text)
language sql
stable
set search_path = ''
as $$
  select e.id, e.date, e.content, e.content_hash
  from public.entries e
  where e.user_id = p_user
    and btrim(e.content) <> ''
    and (p_since is null or e.date >= p_since)
    and not exists (
      select 1
      from public.entry_chunks c
      where c.entry_id = e.id
        and c.model = p_model
        and c.content_hash = e.content_hash
    )
  order by e.date desc
  limit least(greatest(p_limit, 1), 100);
$$;

revoke all on function public.entries_needing_embedding(uuid, text, date, integer) from public, anon, authenticated;
grant execute on function public.entries_needing_embedding(uuid, text, date, integer) to service_role;

-- 4c. Storing them ----------------------------------------------------------
-- Swaps the vectors of one entry in a single step. Answers false, and writes
-- nothing, when the entry changed (or went away) while the vectors were being
-- made: they would describe text that is no longer there. `p_chunks` is a JSON
-- array of {index, start, end, embedding}.
create function public.replace_entry_chunks(
  p_entry uuid,
  p_user uuid,
  p_hash text,
  p_model text,
  p_chunks jsonb
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  current_hash text;
  current_length integer;
begin
  select e.content_hash, char_length(e.content)
  into current_hash, current_length
  from public.entries e
  where e.id = p_entry and e.user_id = p_user
  for share;

  if current_hash is null or current_hash <> p_hash then
    return false;
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_chunks) as item
    where (item ->> 'end')::integer > current_length
  ) then
    raise exception 'a piece reaches past the end of the entry';
  end if;

  delete from public.entry_chunks where entry_id = p_entry;

  insert into public.entry_chunks (entry_id, user_id, chunk_index, start_char, end_char, content_hash, model, embedding)
  select
    p_entry,
    p_user,
    (item ->> 'index')::smallint,
    (item ->> 'start')::integer,
    (item ->> 'end')::integer,
    p_hash,
    p_model,
    (item ->> 'embedding')::extensions.vector(1024)
  from jsonb_array_elements(p_chunks) as item;

  return true;
end;
$$;

revoke all on function public.replace_entry_chunks(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_entry_chunks(uuid, uuid, text, text, jsonb) to service_role;
