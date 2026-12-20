-- Ruang baca keeps book files on the user's device only (PRD.md READ-2, decided
-- by the user on 2026-12-19). The server keeps the title, format, size, and
-- reading position. Books uploaded before this keep their file in Storage until
-- the user deletes them, so nothing is lost; the upload functions of
-- 20261117000000_reading_room.sql stay for the app that is still deployed.

-- A book on a device has no file in Storage. The path check and the unique
-- constraint both allow null.
alter table public.books alter column storage_path drop not null;

-- Adds a book whose file the device already saved. The device chooses the id,
-- so the file is in place before the row exists and nothing is counted for a
-- file that could not be saved. Raises book_limit_reached when the free slot
-- (one book ever) is used. The same number lives in src/config/plans.ts;
-- plans.test.ts checks both.
create function public.add_device_book(
  p_user uuid,
  p_book uuid,
  p_title text,
  p_format text,
  p_size bigint
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  owner_plan text;
  created_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('book:' || p_user::text, 0));

  select plan, books_created
    into owner_plan, created_count
  from public.profiles
  where id = p_user;

  if owner_plan is distinct from 'premium' and coalesce(created_count, 0) >= 1 then
    raise exception 'book_limit_reached';
  end if;

  insert into public.books (id, user_id, title, format, size_bytes, status, ready_at)
  values (p_book, p_user, p_title, p_format, p_size, 'ready', now());

  update public.profiles
  set books_created = books_created + 1
  where id = p_user;
end;
$$;

revoke all on function public.add_device_book(uuid, uuid, text, text, bigint) from public, anon, authenticated;
grant execute on function public.add_device_book(uuid, uuid, text, text, bigint) to service_role;
