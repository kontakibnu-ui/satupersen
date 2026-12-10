import type { SupabaseClient } from "@supabase/supabase-js";
import { type DateKey, toDateKey } from "@/lib/dates";
import { type GoalForPrompt, goalPercent, type GoalStep } from "./progress";

/**
 * Reading Tujuan for the screens and the daily analysis (PRD.md GOAL). Every
 * query filters by `userId` itself, so the caller may hold the user's session
 * (row level security applies too) or the service role in the background.
 */

export type GoalView = {
  id: string;
  title: string;
  why: string | null;
  /** First day of the target month, or null. */
  targetMonth: DateKey | null;
  /** The year it is a resolution for, or null for a plain goal (GOAL-12). */
  resolutionYear: number | null;
  /** The user's local day the goal was made. */
  startedOn: DateKey;
  /** The user's local day every step was done, or null while one is open. */
  achievedOn: DateKey | null;
  steps: GoalStep[];
  /** From the steps, in code (GOAL-4). */
  percent: number;
  /** Days the analysis saw this goal move (GOAL-5). */
  movedDays: number;
  /** Steps raised today by a marked suggestion. */
  raisedToday: string[];
};

export type StoredSuggestion = { step_id: string; to_count: number; applied_at?: string | null };

type GoalRow = {
  id: string;
  title: string;
  why: string | null;
  target_month: string | null;
  resolution_year: number | null;
  created_at: string;
  achieved_at: string | null;
};

type StepRow = {
  id: string;
  goal_id: string;
  title: string;
  target_count: number | null;
  current_count: number;
  done_at: string | null;
};

export function toGoalStep(row: StepRow): GoalStep {
  return {
    id: row.id,
    title: row.title,
    targetCount: row.target_count,
    currentCount: row.current_count,
    doneAt: row.done_at,
  };
}

export async function countActiveGoals(reader: SupabaseClient, userId: string): Promise<number> {
  const { count, error } = await reader
    .from("goals")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("archived_at", null);

  if (error) {
    throw new Error("Tujuan tidak bisa dihitung");
  }

  return count ?? 0;
}

/** The steps of these goals, in their order. */
export async function loadSteps(reader: SupabaseClient, userId: string, goalIds: string[]): Promise<Map<string, GoalStep[]>> {
  const byGoal = new Map<string, GoalStep[]>(goalIds.map((id) => [id, []]));

  if (goalIds.length === 0) {
    return byGoal;
  }

  const { data, error } = await reader
    .from("goal_steps")
    .select("id, goal_id, title, target_count, current_count, done_at")
    .eq("user_id", userId)
    .in("goal_id", goalIds)
    .order("position", { ascending: true });

  if (error) {
    throw new Error("Langkah tujuan tidak bisa dibaca");
  }

  for (const row of (data ?? []) as StepRow[]) {
    byGoal.get(row.goal_id)?.push(toGoalStep(row));
  }

  return byGoal;
}

async function countMovedDays(reader: SupabaseClient, userId: string, goalId: string): Promise<number> {
  const { count, error } = await reader
    .from("goal_days")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("goal_id", goalId);

  if (error) {
    throw new Error("Jejak tujuan tidak bisa dihitung");
  }

  return count ?? 0;
}

function toView(
  row: GoalRow,
  steps: GoalStep[],
  movedDays: number,
  raisedToday: string[],
  timeZone: string,
): GoalView {
  return {
    id: row.id,
    title: row.title,
    why: row.why,
    targetMonth: row.target_month,
    resolutionYear: row.resolution_year,
    startedOn: toDateKey(new Date(row.created_at), timeZone),
    achievedOn: row.achieved_at ? toDateKey(new Date(row.achieved_at), timeZone) : null,
    steps,
    percent: goalPercent(steps),
    movedDays,
    raisedToday,
  };
}

/** Step ids whose suggestion in `suggestions` was marked. */
export function markedStepIds(suggestions: unknown): string[] {
  if (!Array.isArray(suggestions)) {
    return [];
  }

  return (suggestions as StoredSuggestion[])
    .filter((item) => typeof item?.step_id === "string" && item.applied_at)
    .map((item) => item.step_id);
}

/** The user's active goals, oldest first, with their steps and trail counts. */
export async function loadActiveGoals(
  reader: SupabaseClient,
  userId: string,
  timeZone: string,
  today: DateKey,
): Promise<GoalView[]> {
  const { data, error } = await reader
    .from("goals")
    .select("id, title, why, target_month, resolution_year, created_at, achieved_at")
    .eq("user_id", userId)
    .is("archived_at", null)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error("Tujuan tidak bisa dibaca");
  }

  const rows = (data ?? []) as GoalRow[];

  if (rows.length === 0) {
    return [];
  }

  const ids = rows.map((row) => row.id);
  const steps = await loadSteps(reader, userId, ids);

  const { data: todayRows, error: todayError } = await reader
    .from("goal_days")
    .select("goal_id, suggestions")
    .eq("user_id", userId)
    .eq("date", today)
    .in("goal_id", ids);

  if (todayError) {
    throw new Error("Jejak hari ini tidak bisa dibaca");
  }

  const raisedByGoal = new Map(
    (todayRows ?? []).map((row) => [row.goal_id as string, markedStepIds(row.suggestions)]),
  );
  const moved = await Promise.all(ids.map((id) => countMovedDays(reader, userId, id)));

  return rows.map((row, index) =>
    toView(row, steps.get(row.id) ?? [], moved[index], raisedByGoal.get(row.id) ?? [], timeZone),
  );
}

/** One goal of the user, active or archived, or null when it is not theirs. */
export async function loadGoal(
  reader: SupabaseClient,
  userId: string,
  goalId: string,
  timeZone: string,
  today: DateKey,
): Promise<(GoalView & { archived: boolean }) | null> {
  const { data, error } = await reader
    .from("goals")
    .select("id, title, why, target_month, resolution_year, created_at, achieved_at, archived_at")
    .eq("user_id", userId)
    .eq("id", goalId)
    .maybeSingle();

  if (error) {
    throw new Error("Tujuan tidak bisa dibaca");
  }

  if (!data) {
    return null;
  }

  const steps = await loadSteps(reader, userId, [goalId]);
  const { data: todayRow, error: todayError } = await reader
    .from("goal_days")
    .select("suggestions")
    .eq("user_id", userId)
    .eq("goal_id", goalId)
    .eq("date", today)
    .maybeSingle();

  if (todayError) {
    throw new Error("Jejak hari ini tidak bisa dibaca");
  }

  return {
    ...toView(
      data as GoalRow,
      steps.get(goalId) ?? [],
      await countMovedDays(reader, userId, goalId),
      markedStepIds(todayRow?.suggestions),
      timeZone,
    ),
    archived: data.archived_at !== null,
  };
}

const DAYS_PAGE = 1000;

/**
 * Every local day the analysis saw these goals move, per goal (GOAL-12: the
 * days of a year's resolutions are counted once each). Read in pages, because a
 * year of several resolutions can pass the API's row cap.
 */
export async function loadMovedDates(
  reader: SupabaseClient,
  userId: string,
  goalIds: string[],
): Promise<Map<string, DateKey[]>> {
  const byGoal = new Map<string, DateKey[]>(goalIds.map((id) => [id, []]));

  if (goalIds.length === 0) {
    return byGoal;
  }

  for (let from = 0; ; from += DAYS_PAGE) {
    const { data, error } = await reader
      .from("goal_days")
      .select("goal_id, date")
      .eq("user_id", userId)
      .in("goal_id", goalIds)
      .order("id", { ascending: true })
      .range(from, from + DAYS_PAGE - 1);

    if (error) {
      throw new Error("Jejak tujuan tidak bisa dibaca");
    }

    for (const row of (data ?? []) as { goal_id: string; date: DateKey }[]) {
      byGoal.get(row.goal_id)?.push(row.date);
    }

    if (!data || data.length < DAYS_PAGE) {
      return byGoal;
    }
  }
}

/** The active goals the daily analysis may see move: open ones only, a reached goal has nothing left to move (GOAL-5). */
export async function loadGoalsForAnalysis(reader: SupabaseClient, userId: string): Promise<GoalForPrompt[]> {
  const { data, error } = await reader
    .from("goals")
    .select("id, title")
    .eq("user_id", userId)
    .is("archived_at", null)
    .is("achieved_at", null)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error("Tujuan tidak bisa dibaca");
  }

  const rows = (data ?? []) as { id: string; title: string }[];
  const steps = await loadSteps(
    reader,
    userId,
    rows.map((row) => row.id),
  );

  return rows.map((row) => ({ id: row.id, title: row.title, steps: steps.get(row.id) ?? [] }));
}

/** One goal the analysis of a day saw move, as Hari Ini shows it (GOAL-6). */
export type TodayGoal = {
  goalId: string;
  dayId: string;
  title: string;
  evidence: string;
  steps: GoalStep[];
  suggestions: { stepId: string; toCount: number; applied: boolean }[];
};

/** The goals that moved on `date`, oldest goal first; archived goals are left out. */
export async function loadDayGoals(reader: SupabaseClient, userId: string, date: DateKey): Promise<TodayGoal[]> {
  const { data: days, error } = await reader
    .from("goal_days")
    .select("id, goal_id, evidence, suggestions")
    .eq("user_id", userId)
    .eq("date", date);

  if (error) {
    throw new Error("Jejak hari ini tidak bisa dibaca");
  }

  if (!days || days.length === 0) {
    return [];
  }

  const { data: goals, error: goalsError } = await reader
    .from("goals")
    .select("id, title")
    .eq("user_id", userId)
    .is("archived_at", null)
    .in(
      "id",
      days.map((day) => day.goal_id as string),
    )
    .order("created_at", { ascending: true });

  if (goalsError) {
    throw new Error("Tujuan tidak bisa dibaca");
  }

  const goalRows = (goals ?? []) as { id: string; title: string }[];
  const steps = await loadSteps(
    reader,
    userId,
    goalRows.map((goal) => goal.id),
  );
  const dayByGoal = new Map(days.map((day) => [day.goal_id as string, day]));

  return goalRows.map((goal) => {
    const day = dayByGoal.get(goal.id) as { id: string; evidence: string; suggestions: unknown };
    const goalSteps = steps.get(goal.id) ?? [];
    const stepIds = new Set(goalSteps.map((step) => step.id));
    const suggestions = (Array.isArray(day.suggestions) ? (day.suggestions as StoredSuggestion[]) : [])
      .filter((item) => stepIds.has(item.step_id) && Number.isInteger(item.to_count))
      .map((item) => ({ stepId: item.step_id, toCount: item.to_count, applied: Boolean(item.applied_at) }));

    return { goalId: goal.id, dayId: day.id, title: goal.title, evidence: day.evidence, steps: goalSteps, suggestions };
  });
}

/** One day of a goal's trail (GOAL-7): what moved it, and what was proposed and marked. */
export type TrailDay = {
  dayId: string;
  date: DateKey;
  evidence: string;
  suggestions: { stepId: string; toCount: number; applied: boolean }[];
};

/** The goal's trail, newest first; `limit` null reads all of it. */
export async function loadTrail(
  reader: SupabaseClient,
  userId: string,
  goalId: string,
  limit: number | null,
): Promise<TrailDay[]> {
  let query = reader
    .from("goal_days")
    .select("id, date, evidence, suggestions")
    .eq("user_id", userId)
    .eq("goal_id", goalId)
    .order("date", { ascending: false });

  if (limit !== null) {
    query = query.limit(limit);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error("Jejak tujuan tidak bisa dibaca");
  }

  return (data ?? []).map((row) => ({
    dayId: row.id as string,
    date: row.date as DateKey,
    evidence: row.evidence as string,
    suggestions: (Array.isArray(row.suggestions) ? (row.suggestions as StoredSuggestion[]) : [])
      .filter((item) => typeof item?.step_id === "string" && Number.isInteger(item.to_count))
      .map((item) => ({ stepId: item.step_id, toCount: item.to_count, applied: Boolean(item.applied_at) })),
  }));
}
