"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { crisisLanguageOf, detectCrisis } from "@/config/crisis";
import { PLAN_LIMITS, tokenStanding } from "@/config/plans";
import { AiConfigError, draftGoalSteps, type TokenUsage } from "@/lib/ai/openrouter";
import type { GoalStepDraft } from "@/lib/ai/schemas";
import { recordUsage, tokensUsedThisMonth } from "@/lib/ai/usage";
import { todayKey } from "@/lib/dates";
import { countActiveGoals, loadSteps, type StoredSuggestion } from "@/lib/goals/data";
import { applySuggestion, type GoalStep, suggestionStillApplies } from "@/lib/goals/progress";
import { resolutionTargetMonth, resolutionYearFor } from "@/lib/goals/resolution";
import {
  GOAL_TITLE_MAX,
  GOAL_WHY_MAX,
  goalInputSchema,
  type GoalInput,
  isPastMonth,
  withoutEmptySteps,
} from "@/lib/goals/rules";
import { rateLimitMessage, takeAiRateLimit } from "@/lib/rate-limit";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Tujuan (PRD.md GOAL). Every action reads the user and the plan on the server,
 * checks the input, and only then writes with the service role, because users
 * may only read these tables (supabase/migrations/20261129000000_goals.sql).
 * The database functions check the owner again and refuse a partial write.
 */

export type GoalActionResult = { ok: true } | { ok: false; message: string };

const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";
const GENERIC_FAILURE = "Belum berhasil disimpan. Coba lagi sebentar lagi.";

function limitMessage(plan: "free" | "premium"): string {
  const limit = PLAN_LIMITS[plan].activeGoals;

  return plan === "premium"
    ? `Premium memuat ${limit} tujuan aktif. Arsipkan satu dulu untuk menambah yang baru.`
    : `Paket gratis memuat ${limit} tujuan aktif. Tujuan lebih banyak ada di Premium.`;
}

/** The message for an error raised by the goal functions, or null for an unexpected one. */
function knownFailure(error: { message?: string }, plan: "free" | "premium"): string | null {
  const text = error.message ?? "";

  if (text.includes("goal_limit_reached")) {
    return limitMessage(plan);
  }

  if (text.includes("goal_step_below_progress")) {
    return "Hitungan langkah tidak boleh di bawah angka yang sudah tercapai.";
  }

  if (text.includes("goal_missing") || text.includes("goal_step_missing")) {
    return "Tujuan ini sudah berubah atau diarsipkan. Muat ulang halaman ini dulu.";
  }

  return null;
}

function refresh(goalId?: string): void {
  revalidatePath("/habits");
  revalidatePath("/today");

  if (goalId) {
    revalidatePath(`/habits/goals/${goalId}`);
  }
}

const goalIdSchema = z.uuid();

/** GOAL-2: creates a goal (no `id`) or saves an edited one with its steps, in order. */
export async function saveGoal(
  input: GoalInput & { id?: string | null },
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const parsedId = input.id ? goalIdSchema.safeParse(input.id) : null;
  const parsed = goalInputSchema.safeParse({ ...input, steps: withoutEmptySteps(input.steps ?? []) });

  if (parsedId && !parsedId.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { title, why, targetMonth, resolution, steps } = parsed.data;
  const today = todayKey(context.timeZone);

  // GOAL-12: a resolution's year comes from the user's local day, never from the
  // client, and its target is December of that year. The database keeps the
  // year a goal already has while it stays a resolution.
  const resolutionYear = resolution ? resolutionYearFor(today) : null;

  if (!resolution && targetMonth && isPastMonth(targetMonth, today)) {
    return { ok: false, message: "Bulan target sudah lewat. Pilih bulan ini atau sesudahnya." };
  }

  const goalId = parsedId?.data ?? null;

  // A quick answer before the write; the trigger is what actually holds the line.
  if (!goalId) {
    try {
      if ((await countActiveGoals(context.supabase, context.userId)) >= PLAN_LIMITS[context.plan].activeGoals) {
        return { ok: false, message: limitMessage(context.plan) };
      }
    } catch {
      return { ok: false, message: GENERIC_FAILURE };
    }
  }

  const { data, error } = await createSupabaseAdminClient().rpc("save_goal", {
    p_user: context.userId,
    p_goal: goalId,
    p_title: title,
    p_why: why,
    p_target_month: resolutionYear ? resolutionTargetMonth(resolutionYear) : targetMonth ? `${targetMonth}-01` : null,
    p_steps: steps.map((step) => ({ id: step.id ?? null, title: step.title, target_count: step.targetCount })),
    p_resolution_year: resolutionYear,
  });

  if (error || typeof data !== "string") {
    const known = error ? knownFailure(error, context.plan) : null;

    if (!known) {
      console.error("saving a goal failed", { userId: context.userId, goalId });
    }

    return { ok: false, message: known ?? GENERIC_FAILURE };
  }

  refresh(data);
  return { ok: true, id: data };
}

const draftInput = z.object({
  title: z.string().trim().min(1, "Tulis tujuanmu dulu.").max(GOAL_TITLE_MAX, `Tujuan maksimal ${GOAL_TITLE_MAX} karakter.`),
  why: z.string().trim().max(GOAL_WHY_MAX, `Alasan maksimal ${GOAL_WHY_MAX} karakter.`),
});

export type DraftStepsResult =
  | { ok: true; steps: GoalStepDraft[] }
  | { ok: false; message: string }
  /** The goal or its reason carries crisis signs: the fixed text is shown, the model is not called. */
  | { ok: false; crisis: "id" | "en" };

/**
 * GOAL-3: "Bantu susun langkahnya". Nothing is saved here; the steps go back to
 * the form, where the user changes them and saves with the goal. In order: the
 * crisis filter (no model call when it matches), the rate limit (RATE-1), the
 * monthly token cap (PRD.md §8), then the model. Neither the goal nor the steps
 * are logged; only the token counts are recorded.
 */
export async function draftSteps(input: { title: string; why: string }): Promise<DraftStepsResult> {
  const parsed = draftInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { title, why } = parsed.data;
  const written = `${title}\n${why}`;

  if (detectCrisis(written)) {
    return { ok: false, crisis: crisisLanguageOf(written) };
  }

  const wait = await takeAiRateLimit(context.userId);

  if (wait > 0) {
    return { ok: false, message: rateLimitMessage(wait) };
  }

  // An unreadable total lets the draft through: the cap is soft (PRD.md §8).
  const used = await tokensUsedThisMonth(context.supabase, context.userId, context.timeZone);

  if (used !== null && tokenStanding(context.plan, used).overCap) {
    return {
      ok: false,
      message: "Kuota AI bulan ini sudah habis. Langkahnya bisa kamu tulis sendiri, dan kuotanya terisi lagi tanggal 1.",
    };
  }

  const usages: TokenUsage[] = [];

  try {
    const { steps } = await draftGoalSteps({ title, why: why === "" ? null : why }, (usage) => usages.push(usage));
    return { ok: true, steps };
  } catch (error) {
    if (error instanceof AiConfigError) {
      return { ok: false, message: "Fitur AI belum dikonfigurasi. Untuk sekarang, tulis langkahnya sendiri." };
    }

    console.error("drafting goal steps failed", {
      userId: context.userId,
      kind: error instanceof Error ? error.name : "unknown",
    });
    return { ok: false, message: "Langkahnya belum bisa disusun. Coba lagi, atau tulis sendiri." };
  } finally {
    await recordUsage(context.userId, "goal", usages);
  }
}

const markInput = z.object({ dayId: z.uuid(), stepId: z.uuid() });

export type MarkResult = { ok: true; step: GoalStep } | { ok: false; message: string };

const STALE = "Langkah ini sudah berubah. Muat ulang halaman ini dulu.";

/**
 * GOAL-6: "Tandai". The suggestion must be on a day of this user, not marked
 * yet, and still move its step forward; the database checks all of it again
 * and moves the step and stamps the suggestion together. Returns the step as
 * it now stands, so the screen redraws the percent from it.
 */
export async function markSuggestion(input: { dayId: string; stepId: string }): Promise<MarkResult> {
  const parsed = markInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { dayId, stepId } = parsed.data;
  const { data: day, error: dayError } = await context.supabase
    .from("goal_days")
    .select("goal_id, suggestions")
    .eq("id", dayId)
    .eq("user_id", context.userId)
    .maybeSingle();

  if (dayError) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const suggestion = (Array.isArray(day?.suggestions) ? (day.suggestions as StoredSuggestion[]) : []).find(
    (item) => item.step_id === stepId && !item.applied_at,
  );

  if (!day || !suggestion) {
    return { ok: false, message: STALE };
  }

  let step: GoalStep | undefined;

  try {
    step = (await loadSteps(context.supabase, context.userId, [day.goal_id as string])).get(day.goal_id as string)?.find(
      (candidate) => candidate.id === stepId,
    );
  } catch {
    return { ok: false, message: GENERIC_FAILURE };
  }

  if (!step || !suggestionStillApplies(step, suggestion.to_count)) {
    return { ok: false, message: STALE };
  }

  const { error } = await createSupabaseAdminClient().rpc("mark_goal_suggestion", {
    p_user: context.userId,
    p_day: dayId,
    p_step: stepId,
    p_to: suggestion.to_count,
    p_expected: step.currentCount,
  });

  if (error) {
    const stale = /goal_suggestion_(stale|missing)|goal_day_missing/.test(error.message ?? "");

    if (!stale) {
      console.error("marking a goal suggestion failed", { userId: context.userId, dayId });
    }

    return { ok: false, message: stale ? STALE : GENERIC_FAILURE };
  }

  refresh(day.goal_id as string);
  return { ok: true, step: applySuggestion(step, suggestion.to_count, new Date().toISOString()) ?? step };
}

const stepProgressInput = z.object({
  stepId: z.uuid(),
  /** A checked step: done or not. */
  done: z.boolean().optional(),
  /** A counted step: the count reached, 0 up to its target. */
  count: z.number().int().min(0).max(999).optional(),
});

/** Looks up an open step of an active goal of the user; null when it is not theirs or the goal is archived. */
async function ownStep(
  supabase: NonNullable<Awaited<ReturnType<typeof getActionContext>>>["supabase"],
  userId: string,
  stepId: string,
): Promise<{ step: GoalStep; goalId: string } | null> {
  const { data, error } = await supabase
    .from("goal_steps")
    .select("goal_id, goals!inner(archived_at)")
    .eq("id", stepId)
    .eq("user_id", userId)
    .is("goals.archived_at", null)
    .maybeSingle();

  if (error) {
    throw new Error("Langkah tidak bisa dibaca");
  }

  if (!data) {
    return null;
  }

  const goalId = data.goal_id as string;
  const step = (await loadSteps(supabase, userId, [goalId])).get(goalId)?.find((candidate) => candidate.id === stepId);

  return step ? { step, goalId } : null;
}

/**
 * GOAL-7: the user checks a step or sets its count by hand. A checked step takes
 * `done`, a counted one `count`; the database marks a counted step done when its
 * count is reached and keeps the goal's "Tercapai" in step.
 */
export async function setStepProgress(input: { stepId: string; done?: boolean; count?: number }): Promise<MarkResult> {
  const parsed = stepProgressInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  let found: Awaited<ReturnType<typeof ownStep>>;

  try {
    found = await ownStep(context.supabase, context.userId, parsed.data.stepId);
  } catch {
    return { ok: false, message: GENERIC_FAILURE };
  }

  if (!found) {
    return { ok: false, message: STALE };
  }

  const { step, goalId } = found;
  const now = new Date().toISOString();
  let change: { done_at: string | null } | { current_count: number };
  let next: GoalStep;

  if (step.targetCount === null) {
    if (parsed.data.done === undefined) {
      return { ok: false, message: GENERIC_FAILURE };
    }

    change = { done_at: parsed.data.done ? (step.doneAt ?? now) : null };
    next = { ...step, doneAt: change.done_at };
  } else {
    const count = parsed.data.count;

    if (count === undefined || count > step.targetCount) {
      return { ok: false, message: `Angkanya 0 sampai ${step.targetCount}.` };
    }

    change = { current_count: count };
    next = { ...step, currentCount: count, doneAt: count >= step.targetCount ? (step.doneAt ?? now) : null };
  }

  const { error } = await createSupabaseAdminClient()
    .from("goal_steps")
    .update(change)
    .eq("id", step.id)
    .eq("user_id", context.userId);

  if (error) {
    console.error("updating a goal step failed", { userId: context.userId });
    return { ok: false, message: GENERIC_FAILURE };
  }

  refresh(goalId);
  return { ok: true, step: next };
}

/** GOAL-7: archived, not deleted; the steps and the trail stay, and the goal leaves the daily analysis. */
export async function archiveGoal(goalId: string): Promise<GoalActionResult> {
  const parsedId = goalIdSchema.safeParse(goalId);

  if (!parsedId.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("goals")
    .update({ archived_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", parsedId.data)
    .eq("user_id", context.userId)
    .is("archived_at", null)
    .select("id");

  if (error || !data || data.length === 0) {
    return { ok: false, message: error ? GENERIC_FAILURE : STALE };
  }

  refresh(parsedId.data);
  return { ok: true };
}

const linkInput = z.object({ goalId: z.uuid(), habitIds: z.array(z.uuid()).max(100) });

/**
 * GOAL-8: the habits that back a goal. Only a link, shown on the goal's page;
 * it changes neither the percent nor the daily score. Habits are the user's own
 * rows, so the user's session writes them, and the database only lets a habit
 * point at a goal of the same user.
 */
export async function linkHabits(input: { goalId: string; habitIds: string[] }): Promise<GoalActionResult> {
  const parsed = linkInput.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { goalId, habitIds } = parsed.data;
  const { data: goal, error: goalError } = await context.supabase
    .from("goals")
    .select("id")
    .eq("id", goalId)
    .eq("user_id", context.userId)
    .is("archived_at", null)
    .maybeSingle();

  if (goalError || !goal) {
    return { ok: false, message: goalError ? GENERIC_FAILURE : STALE };
  }

  const unlink = context.supabase
    .from("habits")
    .update({ goal_id: null })
    .eq("user_id", context.userId)
    .eq("goal_id", goalId);
  const { error: unlinkError } = await (habitIds.length > 0
    ? unlink.not("id", "in", `(${habitIds.join(",")})`)
    : unlink);

  if (unlinkError) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  if (habitIds.length > 0) {
    const { error } = await context.supabase
      .from("habits")
      .update({ goal_id: goalId })
      .eq("user_id", context.userId)
      .is("archived_at", null)
      .in("id", habitIds);

    if (error) {
      return { ok: false, message: GENERIC_FAILURE };
    }
  }

  refresh(goalId);
  return { ok: true };
}
