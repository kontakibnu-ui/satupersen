-- Rencana hari ini (PRD.md PLAN), approved by the user on 2026-12-11: at most 3
-- plans per local day, free for every plan.
--
-- The user may only read this table. Every write goes through the server (the
-- service role) after it has checked the input, the owner, and that the date is
-- the user's today (PLAN-2), the same as goals and money_analyses. The limit of 3
-- is held by the database itself: a plan takes one of the slots 1 to 3 of its
-- day, and a slot can only be taken once (PLAN-1).

-- A goal step can be pointed at by a plan of the same user only (PLAN-4).
alter table public.goal_steps
  add constraint goal_steps_id_user unique (id, user_id);

create table public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  -- The slot, 1 to 3, once per day: this is also the limit of 3. It is not the
  -- order on screen, which follows created_at.
  position smallint not null check (position between 1 and 3),
  title text not null check (char_length(title) between 1 and 120),
  done_at timestamptz,
  -- A pointer only. Checking a plan never moves the step (PLAN-4); a deleted
  -- step only clears the pointer.
  goal_step_id uuid,
  -- Where the plan came from: typed, copied from yesterday, or yesterday's tip (PLAN-3).
  source text not null default 'manual' check (source in ('manual', 'carried', 'tip')),
  -- The plan of an earlier day it was copied from, so it is not offered twice.
  carried_from uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date, position),
  unique (id, user_id),
  foreign key (goal_step_id, user_id) references public.goal_steps (id, user_id) on delete set null (goal_step_id),
  foreign key (carried_from, user_id) references public.daily_plans (id, user_id) on delete set null (carried_from)
);

create index daily_plans_user_date on public.daily_plans (user_id, date);

alter table public.daily_plans enable row level security;

revoke all on public.daily_plans from anon, authenticated;
grant select on public.daily_plans to authenticated;
grant select, insert, update, delete on public.daily_plans to service_role;

create policy daily_plans_owner_select on public.daily_plans
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Adds a plan in the lowest free slot of the day. Two requests at once must not
-- both see the same free slot, so the day is locked while one chooses. Raises
-- plan_limit_reached when all 3 are taken. The server has validated the values.
create function public.add_daily_plan(
  p_user uuid,
  p_date date,
  p_title text,
  p_goal_step uuid,
  p_source text,
  p_carried_from uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  slot smallint;
  created uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('plans:' || p_user::text || ':' || p_date::text, 0));

  select s.n into slot
  from generate_series(1, 3) as s(n)
  where not exists (
    select 1 from public.daily_plans p where p.user_id = p_user and p.date = p_date and p.position = s.n
  )
  order by s.n
  limit 1;

  if slot is null then
    raise exception 'plan_limit_reached';
  end if;

  insert into public.daily_plans (user_id, date, position, title, goal_step_id, source, carried_from)
  values (p_user, p_date, slot, p_title, p_goal_step, p_source, p_carried_from)
  returning id into created;

  return created;
end;
$$;

revoke all on function public.add_daily_plan(uuid, date, text, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.add_daily_plan(uuid, date, text, uuid, text, uuid) to service_role;
