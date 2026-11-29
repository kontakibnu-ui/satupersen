-- Tujuan (PRD.md GOAL), approved by the user on 2026-11-29: a big idea with up
-- to 10 steps. Its percent is worked out in code from the steps
-- (src/lib/goals/progress.ts, GOAL-4); the daily analysis only proposes
-- progress, which waits until the user marks it (GOAL-5, GOAL-6).
--
-- The user may only read these tables. Every write goes through the server
-- (the service role) after it has checked the input and the owner, the same
-- as money_analyses and books (PRD.md §7 "Klien tidak dipercaya"). The plan
-- limit is still enforced by a trigger, so it holds for every writer.

-- goals ----------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  why text check (why is null or char_length(why) between 1 and 300),
  -- A month, stored as its first day.
  target_month date check (target_month is null or date_trunc('month', target_month)::date = target_month),
  -- Set by a trigger when every step is done, cleared when one is reopened.
  achieved_at timestamptz,
  -- Archived, never deleted: steps and trail stay (GOAL-7).
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Lets steps, days, and habits point at a goal of the same user only.
  unique (id, user_id)
);

create index goals_user_active on public.goals (user_id) where archived_at is null;

-- goal_steps -----------------------------------------------------------------
create table public.goal_steps (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 1 to 10, once each per goal: this is also the 10 step limit.
  position smallint not null check (position between 1 and 10),
  title text not null check (char_length(title) between 1 and 120),
  -- Null for a step that is checked; 2 to 999 for a step counted up.
  target_count smallint check (target_count is null or target_count between 2 and 999),
  current_count smallint not null default 0 check (current_count >= 0),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade,
  check (target_count is null or current_count <= target_count),
  -- Deferred, so saving a goal can renumber its steps in any order.
  constraint goal_steps_goal_position unique (goal_id, position) deferrable initially deferred
);

-- goal_days ------------------------------------------------------------------
-- One row per goal per local day the analysis saw it move; the number of rows is
-- the goal's "hari bergerak" (GOAL-5). `suggestions` holds what the server kept
-- of the model's proposals: [{ step_id, to_count, applied_at }].
create table public.goal_days (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  evidence text not null check (char_length(evidence) between 1 and 120),
  suggestions jsonb not null default '[]'::jsonb check (
    jsonb_typeof(suggestions) = 'array' and jsonb_array_length(suggestions) <= 10
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete cascade,
  unique (goal_id, date)
);

create index goal_days_user_date on public.goal_days (user_id, date);

-- habits.goal_id (GOAL-8) -----------------------------------------------------
-- A habit backs at most one goal of the same user. Only the link is cleared if
-- the goal ever goes; the habit stays.
alter table public.habits add column goal_id uuid;
alter table public.habits
  add constraint habits_goal_fk
  foreign key (goal_id, user_id) references public.goals (id, user_id) on delete set null (goal_id);

grant update (goal_id) on public.habits to authenticated;

-- Privileges and policies ------------------------------------------------------
alter table public.goals enable row level security;
alter table public.goal_steps enable row level security;
alter table public.goal_days enable row level security;

revoke all on public.goals, public.goal_steps, public.goal_days from anon, authenticated;
grant select on public.goals, public.goal_steps, public.goal_days to authenticated;
grant select, insert, update, delete on public.goals, public.goal_steps, public.goal_days to service_role;

create policy goals_owner_select on public.goals
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy goal_steps_owner_select on public.goal_steps
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy goal_days_owner_select on public.goal_days
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Plan limit (GOAL-9): free 1, premium 5 active goals; src/config/plans.ts holds
-- the same numbers and plans.test.ts checks that they agree.
create function public.enforce_goal_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_plan text;
  active_count integer;
  plan_limit integer := 1;
begin
  if new.archived_at is not null then
    return new;
  end if;

  -- Two requests at once must not both see room for the last slot.
  perform pg_advisory_xact_lock(hashtextextended('goals:' || new.user_id::text, 0));

  select plan into owner_plan from public.profiles where id = new.user_id;

  if owner_plan = 'premium' then
    plan_limit := 5;
  end if;

  select count(*) into active_count
  from public.goals
  where user_id = new.user_id
    and archived_at is null
    and id <> new.id;

  if active_count >= plan_limit then
    raise exception 'goal_limit_reached';
  end if;

  return new;
end;
$$;

-- `update of archived_at` checks a goal brought back from the archive and stays
-- out of the way of an edit. Goals kept from a premium that ended stay (SUB-3).
create trigger goals_enforce_limit
  before insert or update of archived_at on public.goals
  for each row execute function public.enforce_goal_limit();

-- A counted step is done exactly when its count is reached; a checked step keeps
-- a count of 0. `done_at` keeps the first moment it was reached.
create function public.normalise_goal_step()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  reached_at timestamptz;
begin
  if tg_op = 'UPDATE' then
    reached_at := old.done_at;
  end if;

  if new.target_count is null then
    new.current_count := 0;
  elsif new.current_count >= new.target_count then
    new.done_at := coalesce(reached_at, now());
  else
    new.done_at := null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger goal_steps_normalise
  before insert or update on public.goal_steps
  for each row execute function public.normalise_goal_step();

-- GOAL-4: "Tercapai {tanggal}" once every step is done, gone again if one reopens.
--
-- Not on delete: a step is only deleted by save_goal, which then updates every
-- step that is left (so this runs anyway), or by a cascade from a deleted goal
-- or account. Found 2026-11-29: on account deletion the cascade ran this as
-- supabase_auth_admin, which may not read goal_steps, and the deletion failed.
-- Security definer for the same reason: any role whose write reaches goal_steps
-- can run it.
create function public.refresh_goal_achieved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := new.goal_id;
  all_done boolean;
begin
  select count(*) > 0 and count(*) filter (where s.done_at is null) = 0
  into all_done
  from public.goal_steps s
  where s.goal_id = target;

  if all_done then
    update public.goals set achieved_at = coalesce(achieved_at, now()) where id = target;
  else
    update public.goals set achieved_at = null where id = target and achieved_at is not null;
  end if;

  return null;
end;
$$;

create trigger goal_steps_refresh_achieved
  after insert or update on public.goal_steps
  for each row execute function public.refresh_goal_achieved();

-- Writes that touch several rows, each in one transaction. Callable only with
-- the service role; the server has validated the values (GOAL-2, GOAL-5).

-- Creates (p_goal null) or edits a goal with its steps, in order.
-- p_steps: [{ id (null for a new step), title, target_count }]. A step left out
-- is deleted; a count below what is already reached is refused (GOAL-2).
create function public.save_goal(
  p_user uuid,
  p_goal uuid,
  p_title text,
  p_why text,
  p_target_month date,
  p_steps jsonb
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  goal uuid := p_goal;
  step_count integer := coalesce(jsonb_array_length(p_steps), 0);
begin
  if step_count < 1 or step_count > 10 then
    raise exception 'goal_steps_invalid';
  end if;

  if goal is null then
    insert into public.goals (user_id, title, why, target_month)
    values (p_user, p_title, p_why, p_target_month)
    returning id into goal;
  else
    update public.goals
    set title = p_title, why = p_why, target_month = p_target_month, updated_at = now()
    where id = goal and user_id = p_user and archived_at is null;

    if not found then
      raise exception 'goal_missing';
    end if;
  end if;

  -- Every step id sent must already be a step of this goal.
  if exists (
    select 1
    from jsonb_to_recordset(p_steps) as s(id uuid, title text, target_count smallint)
    where s.id is not null
      and not exists (
        select 1 from public.goal_steps gs where gs.id = s.id and gs.goal_id = goal and gs.user_id = p_user
      )
  ) then
    raise exception 'goal_step_missing';
  end if;

  delete from public.goal_steps gs
  where gs.goal_id = goal
    and gs.id not in (
      select s.id
      from jsonb_to_recordset(p_steps) as s(id uuid, title text, target_count smallint)
      where s.id is not null
    );

  if exists (
    select 1
    from jsonb_to_recordset(p_steps) as s(id uuid, title text, target_count smallint)
    join public.goal_steps gs on gs.id = s.id
    where s.target_count is not null and gs.current_count > s.target_count
  ) then
    raise exception 'goal_step_below_progress';
  end if;

  update public.goal_steps gs
  set title = s.title, target_count = s.target_count, position = s.ord
  from rows from (jsonb_to_recordset(p_steps) as (id uuid, title text, target_count smallint)) with ordinality as s(id, title, target_count, ord)
  where gs.id = s.id;

  insert into public.goal_steps (goal_id, user_id, position, title, target_count)
  select goal, p_user, s.ord, s.title, s.target_count
  from rows from (jsonb_to_recordset(p_steps) as (id uuid, title text, target_count smallint)) with ordinality as s(id, title, target_count, ord)
  where s.id is null;

  return goal;
end;
$$;

revoke all on function public.save_goal(uuid, uuid, text, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.save_goal(uuid, uuid, text, text, date, jsonb) to service_role;

-- The goals one analysis saw move on one day (GOAL-5). p_days: [{ goal_id,
-- evidence, suggestions: [{ step_id, to_count }] }]. A new analysis of the same
-- day replaces the day, but a suggestion the user already marked is kept, and so
-- is the day of a goal that has one, so the trail never loses marked progress.
create function public.store_goal_days(p_user uuid, p_date date, p_days jsonb)
returns void
language plpgsql
set search_path = ''
as $$
begin
  delete from public.goal_days d
  where d.user_id = p_user
    and d.date = p_date
    and not exists (
      select 1 from jsonb_array_elements(d.suggestions) e where e->>'applied_at' is not null
    )
    and d.goal_id not in (
      select (x->>'goal_id')::uuid from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) x
    );

  insert into public.goal_days as d (goal_id, user_id, date, evidence, suggestions)
  select
    (x->>'goal_id')::uuid,
    p_user,
    p_date,
    x->>'evidence',
    coalesce(x->'suggestions', '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) x
  join public.goals g on g.id = (x->>'goal_id')::uuid and g.user_id = p_user and g.archived_at is null
  on conflict (goal_id, date) do update
  set evidence = excluded.evidence,
      updated_at = now(),
      suggestions = (
        select coalesce(jsonb_agg(item), '[]'::jsonb)
        from (
          select e as item
          from jsonb_array_elements(d.suggestions) e
          where e->>'applied_at' is not null
          union all
          select n
          from jsonb_array_elements(excluded.suggestions) n
          where not exists (
            select 1
            from jsonb_array_elements(d.suggestions) e
            where e->>'applied_at' is not null and e->>'step_id' = n->>'step_id'
          )
        ) kept
      );
end;
$$;

revoke all on function public.store_goal_days(uuid, date, jsonb) from public, anon, authenticated;
grant execute on function public.store_goal_days(uuid, date, jsonb) to service_role;

-- "Tandai" (GOAL-6): moves one step to the suggested count and marks the
-- suggestion, together. p_expected is the count the server saw; if the step
-- moved since, nothing changes and the caller reads the day again.
create function public.mark_goal_suggestion(
  p_user uuid,
  p_day uuid,
  p_step uuid,
  p_to smallint,
  p_expected smallint
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  day_goal uuid;
  day_suggestions jsonb;
  step_target smallint;
begin
  select goal_id, suggestions into day_goal, day_suggestions
  from public.goal_days
  where id = p_day and user_id = p_user
  for update;

  if day_goal is null then
    raise exception 'goal_day_missing';
  end if;

  if not exists (
    select 1
    from jsonb_array_elements(day_suggestions) e
    where e->>'step_id' = p_step::text
      and (e->>'to_count')::smallint = p_to
      and e->>'applied_at' is null
  ) then
    raise exception 'goal_suggestion_missing';
  end if;

  select target_count into step_target
  from public.goal_steps
  where id = p_step
    and goal_id = day_goal
    and user_id = p_user
    and current_count = p_expected
    and done_at is null
  for update;

  if not found then
    raise exception 'goal_suggestion_stale';
  end if;

  if step_target is null then
    if p_to <> 1 then
      raise exception 'goal_suggestion_stale';
    end if;

    update public.goal_steps set done_at = now() where id = p_step;
  else
    if p_to <= p_expected or p_to > step_target then
      raise exception 'goal_suggestion_stale';
    end if;

    -- normalise_goal_step stamps done_at when the count is reached.
    update public.goal_steps set current_count = p_to where id = p_step;
  end if;

  update public.goal_days
  set suggestions = (
        select jsonb_agg(
          e || coalesce(
            (
              select jsonb_build_object('applied_at', now())
              where e->>'step_id' = p_step::text and e->>'applied_at' is null
            ),
            '{}'::jsonb
          )
          order by ord
        )
        from jsonb_array_elements(day_suggestions) with ordinality as x(e, ord)
      ),
      updated_at = now()
  where id = p_day;
end;
$$;

revoke all on function public.mark_goal_suggestion(uuid, uuid, uuid, smallint, smallint) from public, anon, authenticated;
grant execute on function public.mark_goal_suggestion(uuid, uuid, uuid, smallint, smallint) to service_role;

-- "Bantu susun langkahnya" (GOAL-3) is metered like every other AI call.
alter table public.ai_usage drop constraint ai_usage_feature_check;
alter table public.ai_usage
  add constraint ai_usage_feature_check
  check (feature in ('daily', 'chat', 'report', 'study', 'receipt', 'statement', 'money', 'goal'));
