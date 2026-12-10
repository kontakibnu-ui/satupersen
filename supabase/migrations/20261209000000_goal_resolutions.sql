-- Resolusi tahunan (PRD.md GOAL-12), decided by the user on 2026-12-09: a
-- resolution is a goal marked for one year, not a feature of its own. It keeps
-- every goal rule, the plan limit included, and its target is always December
-- of its year.

alter table public.goals
  add column resolution_year smallint,
  add constraint goals_resolution_year check (
    resolution_year is null
    or (resolution_year between 2026 and 2100 and target_month = make_date(resolution_year, 12, 1))
  );

-- save_goal takes the resolution year as well. The old signature is dropped so
-- the call stays unambiguous; p_resolution_year defaults to null, so a call
-- without it saves a plain goal as before.
drop function public.save_goal(uuid, uuid, text, text, date, jsonb);

-- Creates (p_goal null) or edits a goal with its steps, in order.
-- p_steps: [{ id (null for a new step), title, target_count }]. A step left out
-- is deleted; a count below what is already reached is refused (GOAL-2).
-- p_resolution_year: null for a plain goal. A goal that is already a resolution
-- keeps its stored year while it stays one; the target is then December of the
-- year, whatever p_target_month says (GOAL-12).
create function public.save_goal(
  p_user uuid,
  p_goal uuid,
  p_title text,
  p_why text,
  p_target_month date,
  p_steps jsonb,
  p_resolution_year smallint default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  goal uuid := p_goal;
  step_count integer := coalesce(jsonb_array_length(p_steps), 0);
  resolution smallint := p_resolution_year;
  stored_resolution smallint;
  target date := p_target_month;
begin
  if step_count < 1 or step_count > 10 then
    raise exception 'goal_steps_invalid';
  end if;

  if goal is not null and resolution is not null then
    select g.resolution_year into stored_resolution
    from public.goals g
    where g.id = goal and g.user_id = p_user;

    resolution := coalesce(stored_resolution, resolution);
  end if;

  if resolution is not null then
    target := make_date(resolution, 12, 1);
  end if;

  if goal is null then
    insert into public.goals (user_id, title, why, target_month, resolution_year)
    values (p_user, p_title, p_why, target, resolution)
    returning id into goal;
  else
    update public.goals
    set title = p_title, why = p_why, target_month = target, resolution_year = resolution, updated_at = now()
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

revoke all on function public.save_goal(uuid, uuid, text, text, date, jsonb, smallint) from public, anon, authenticated;
grant execute on function public.save_goal(uuid, uuid, text, text, date, jsonb, smallint) to service_role;
