import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/dates";
import { goalPercent } from "@/lib/goals/progress";
import { toGoalStep } from "@/lib/goals/data";
import { PLAN_SOURCES, type PlanForOffers, type PlanSource, type SummaryForOffers } from "@/lib/plans";

/**
 * Reading Rencana hari ini for the screen and the daily analysis (PRD.md PLAN).
 * Every query filters by `userId` itself, so the caller may hold the user's
 * session (row level security applies too) or the service role.
 */

/** A plan as the screen shows it. */
export type PlanView = PlanForOffers & {
  /** The goal step it points to (PLAN-4), or null. */
  goalStepId: string | null;
  /** "Tujuan · Langkah" for the line under the title, or null without a pointer. */
  goalLabel: string | null;
};

/** One open goal the "Atur" sheet can point a plan at (DESIGN.md §19.5). */
export type PlanGoalChoice = {
  goalId: string;
  title: string;
  percent: number;
  steps: { id: string; title: string }[];
};

type PlanRow = {
  id: string;
  position: number;
  title: string;
  done_at: string | null;
  goal_step_id: string | null;
  source: string;
  carried_from: string | null;
};

const PLAN_COLUMNS = "id, position, title, done_at, goal_step_id, source, carried_from";

function toSource(value: string): PlanSource {
  return (PLAN_SOURCES as readonly string[]).includes(value) ? (value as PlanSource) : "manual";
}

/** "Lulus tepat waktu · Bab 3 selesai" for each step id given. */
async function goalLabels(reader: SupabaseClient, userId: string, stepIds: string[]): Promise<Map<string, string>> {
  const labels = new Map<string, string>();

  if (stepIds.length === 0) {
    return labels;
  }

  const { data, error } = await reader
    .from("goal_steps")
    .select("id, title, goals(title)")
    .eq("user_id", userId)
    .in("id", stepIds);

  if (error) {
    throw new Error("Tujuan dari rencana tidak bisa dibaca");
  }

  for (const row of (data ?? []) as unknown as { id: string; title: string; goals: { title: string } | { title: string }[] | null }[]) {
    const goal = Array.isArray(row.goals) ? row.goals[0] : row.goals;
    labels.set(row.id, goal ? `${goal.title} · ${row.title}` : row.title);
  }

  return labels;
}

/** The plans of one local day, in the order they were written. */
export async function loadPlansOfDay(reader: SupabaseClient, userId: string, date: string): Promise<PlanView[]> {
  const { data, error } = await reader
    .from("daily_plans")
    .select(PLAN_COLUMNS)
    .eq("user_id", userId)
    .eq("date", date)
    .order("created_at", { ascending: true })
    .order("position", { ascending: true });

  if (error) {
    throw new Error("Rencana hari ini tidak bisa dibaca");
  }

  const rows = (data ?? []) as PlanRow[];
  const labels = await goalLabels(
    reader,
    userId,
    rows.map((row) => row.goal_step_id).filter((id): id is string => id !== null),
  );

  return rows.map((row) => ({
    id: row.id,
    position: row.position,
    title: row.title,
    doneAt: row.done_at,
    source: toSource(row.source),
    carriedFrom: row.carried_from,
    goalStepId: row.goal_step_id,
    goalLabel: row.goal_step_id ? (labels.get(row.goal_step_id) ?? null) : null,
  }));
}

/** What "Dari kemarin" is made from (PLAN-3): yesterday's plans and yesterday's analysis. */
export async function loadOfferSources(
  reader: SupabaseClient,
  userId: string,
  date: string,
): Promise<{ yesterday: PlanForOffers[]; summary: SummaryForOffers | null }> {
  const previous = addDays(date, -1);

  const [{ data: plans, error: plansError }, { data: summary, error: summaryError }] = await Promise.all([
    reader
      .from("daily_plans")
      .select(PLAN_COLUMNS)
      .eq("user_id", userId)
      .eq("date", previous)
      .order("created_at", { ascending: true }),
    reader
      .from("daily_summaries")
      .select("status, risk_flag, tomorrow_tip")
      .eq("user_id", userId)
      .eq("date", previous)
      .maybeSingle(),
  ]);

  if (plansError) {
    throw new Error("Rencana kemarin tidak bisa dibaca");
  }

  if (summaryError) {
    throw new Error("Analisa kemarin tidak bisa dibaca");
  }

  return {
    yesterday: ((plans ?? []) as PlanRow[]).map((row) => ({
      id: row.id,
      position: row.position,
      title: row.title,
      doneAt: row.done_at,
      source: toSource(row.source),
      carriedFrom: row.carried_from,
    })),
    summary: summary
      ? {
          status: summary.status as SummaryForOffers["status"],
          riskFlag: summary.risk_flag === true,
          tomorrowTip: (summary.tomorrow_tip as string | null) ?? null,
        }
      : null,
  };
}

/**
 * The goals a plan can be pointed at (PLAN-4): active goals with their steps that
 * are not done yet. `keepStepIds` are steps a plan already points at, kept in the
 * list even if done since, so opening "Atur" does not silently drop the pointer.
 */
export async function loadPlanGoalChoices(
  reader: SupabaseClient,
  userId: string,
  keepStepIds: readonly string[] = [],
): Promise<PlanGoalChoice[]> {
  const { data, error } = await reader
    .from("goals")
    .select("id, title")
    .eq("user_id", userId)
    .is("archived_at", null)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error("Tujuan tidak bisa dibaca");
  }

  const goals = (data ?? []) as { id: string; title: string }[];

  if (goals.length === 0) {
    return [];
  }

  const { data: stepRows, error: stepsError } = await reader
    .from("goal_steps")
    .select("id, goal_id, title, target_count, current_count, done_at")
    .eq("user_id", userId)
    .in(
      "goal_id",
      goals.map((goal) => goal.id),
    )
    .order("position", { ascending: true });

  if (stepsError) {
    throw new Error("Langkah tujuan tidak bisa dibaca");
  }

  type Row = Parameters<typeof toGoalStep>[0];
  const rows = (stepRows ?? []) as Row[];

  return goals
    .map((goal) => {
      const own = rows.filter((row) => row.goal_id === goal.id);
      const steps = own.map(toGoalStep);

      return {
        goalId: goal.id,
        title: goal.title,
        percent: goalPercent(steps),
        steps: own
          .filter((row) => row.done_at === null || keepStepIds.includes(row.id))
          .map((row) => ({ id: row.id, title: row.title })),
      };
    })
    .filter((goal) => goal.steps.length > 0);
}
