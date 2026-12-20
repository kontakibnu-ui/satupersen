-- Daily and monthly allowances of the AI features that had none (PRD.md §8,
-- decided by the user on 2026-12-19): reading a screenshot, reading an
-- e-statement, and the money analysis. One row per user, feature, and local
-- day; a monthly allowance adds up the days of the month. Counts only, never
-- what was read. Tanya diary-mu and Belajar keep their own counters.

create table public.feature_uses (
  user_id uuid not null references auth.users (id) on delete cascade,
  feature text not null check (feature in ('receipt', 'statement', 'money')),
  date date not null,
  count integer not null check (count >= 0),
  primary key (user_id, feature, date)
);

alter table public.feature_uses enable row level security;

-- No policy and no grant: only server code reads or writes the counts.
revoke all on public.feature_uses from anon, authenticated;
grant select, insert, update, delete on public.feature_uses to service_role;

-- Takes one use of `p_feature` if fewer than `p_limit` were taken between
-- `p_from` and `p_date`; false when the allowance is used up.
create function public.reserve_feature_use(p_user uuid, p_feature text, p_from date, p_date date, p_limit integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  used integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('feature:' || p_user::text, 0));

  select coalesce(sum(count), 0) into used
  from public.feature_uses
  where user_id = p_user and feature = p_feature and date between p_from and p_date;

  if used >= p_limit then
    return false;
  end if;

  insert into public.feature_uses as uses (user_id, feature, date, count)
  values (p_user, p_feature, p_date, 1)
  on conflict (user_id, feature, date) do update set count = uses.count + 1;

  return true;
end;
$$;

-- Gives a use back when the model gave nothing: a failed read is not a use.
create function public.release_feature_use(p_user uuid, p_feature text, p_date date)
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('feature:' || p_user::text, 0));

  update public.feature_uses
  set count = greatest(0, count - 1)
  where user_id = p_user and feature = p_feature and date = p_date;
end;
$$;

revoke all on function public.reserve_feature_use(uuid, text, date, date, integer) from public, anon, authenticated;
revoke all on function public.release_feature_use(uuid, text, date) from public, anon, authenticated;
grant execute on function public.reserve_feature_use(uuid, text, date, date, integer) to service_role;
grant execute on function public.release_feature_use(uuid, text, date) to service_role;
