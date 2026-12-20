"use server";

import { z } from "zod";
import { addDays, todayKey } from "@/lib/dates";
import { type PlanView, loadPlansOfDay } from "@/lib/plans-data";
import { planOffers, planTitleSchema, PLANS_PER_DAY } from "@/lib/plans";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Rencana hari ini (PRD.md PLAN). Every action reads the user on the server,
 * checks the input and that the plan is the user's own, and only then writes with
 * the service role, because users may only read this table
 * (supabase/migrations/20261211000000_daily_plans.sql). Only the user's today can
 * be written (PLAN-2): the screen sends the date it was opened for, and a tab left
 * open past midnight is refused instead of quietly writing into the new day.
 *
 * Plan titles are never logged (PLAN-7).
 */

export type PlanActionResult = { ok: true; plans: PlanView[] } | { ok: false; message: string; retryable?: boolean };

const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";
const GENERIC_FAILURE = "Rencana belum tersimpan. Coba lagi.";
const DAY_CHANGED = "Hari sudah berganti. Muat ulang halaman ini dulu.";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const idSchema = z.uuid();

type Context = NonNullable<Awaited<ReturnType<typeof getActionContext>>>;

/** The user and the check that `date` is their today, or the message to show. */
async function todayContext(
  date: string,
): Promise<{ ok: true; context: Context } | { ok: false; message: string; retryable?: boolean }> {
  const parsed = dateSchema.safeParse(date);

  if (!parsed.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  if (parsed.data !== todayKey(context.timeZone)) {
    return { ok: false, message: DAY_CHANGED, retryable: false };
  }

  return { ok: true, context };
}

async function fresh(context: Context, date: string): Promise<PlanActionResult> {
  try {
    return { ok: true, plans: await loadPlansOfDay(createSupabaseAdminClient(), context.userId, date) };
  } catch {
    console.error("reading the plans failed", { userId: context.userId });
    return { ok: false, message: GENERIC_FAILURE };
  }
}

/** True when `stepId` is a step of one of this user's active goals (PLAN-4). */
async function stepIsOpenForUser(userId: string, stepId: string): Promise<boolean> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("goal_steps")
    .select("id, goals!inner(archived_at)")
    .eq("id", stepId)
    .eq("user_id", userId)
    .is("goals.archived_at", null)
    .maybeSingle();

  return !error && data !== null;
}

/** The plans of the day the user's own, by id: null when not theirs or not of that date. */
async function ownPlan(userId: string, planId: string, date: string): Promise<{ id: string } | null> {
  const { data, error } = await createSupabaseAdminClient()
    .from("daily_plans")
    .select("id")
    .eq("id", planId)
    .eq("user_id", userId)
    .eq("date", date)
    .maybeSingle();

  return error || !data ? null : (data as { id: string });
}

const addSchema = z.object({
  date: dateSchema,
  title: planTitleSchema,
  goalStepId: idSchema.nullable().default(null),
  /** "tip" for the tip of yesterday's analysis, even after the user shortened it (PLAN-3). */
  source: z.enum(["manual", "tip"]).default("manual"),
});

/** PLAN-1, PLAN-4: adds a plan to today, in the lowest free slot of the 3. */
export async function addPlan(input: {
  date: string;
  title: string;
  goalStepId?: string | null;
  source?: "manual" | "tip";
}): Promise<PlanActionResult> {
  const parsed = addSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const checked = await todayContext(parsed.data.date);

  if (!checked.ok) {
    return checked;
  }

  const { context } = checked;

  if (parsed.data.goalStepId && !(await stepIsOpenForUser(context.userId, parsed.data.goalStepId))) {
    return { ok: false, message: "Langkah itu sudah berubah. Muat ulang halaman ini dulu.", retryable: false };
  }

  return insertPlan(context, {
    date: parsed.data.date,
    title: parsed.data.title,
    goalStepId: parsed.data.goalStepId,
    source: parsed.data.source,
    carriedFrom: null,
  });
}

async function insertPlan(
  context: Context,
  plan: { date: string; title: string; goalStepId: string | null; source: "manual" | "carried" | "tip"; carriedFrom: string | null },
): Promise<PlanActionResult> {
  const { error } = await createSupabaseAdminClient().rpc("add_daily_plan", {
    p_user: context.userId,
    p_date: plan.date,
    p_title: plan.title,
    p_goal_step: plan.goalStepId,
    p_source: plan.source,
    p_carried_from: plan.carriedFrom,
  });

  if (error) {
    if (error.message.includes("plan_limit_reached")) {
      return { ok: false, message: `Rencana hari ini sudah ${PLANS_PER_DAY}. Selesaikan atau hapus satu dulu.` };
    }

    console.error("adding a plan failed", { userId: context.userId });
    return { ok: false, message: GENERIC_FAILURE };
  }

  return fresh(context, plan.date);
}

/**
 * PLAN-3: takes an offer from yesterday into today. The title is read from the
 * database here, never from the client, so an offer cannot be used to write
 * somebody else's text. Only what `planOffers` would offer right now is accepted.
 */
export async function takePlanOffer(input: {
  date: string;
  planId: string;
}): Promise<PlanActionResult> {
  const parsedId = idSchema.safeParse(input.planId);
  const checked = await todayContext(input.date);

  if (!checked.ok) {
    return checked;
  }

  if (!parsedId.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const { context } = checked;
  const admin = createSupabaseAdminClient();
  const previous = addDays(input.date, -1);

  const [{ data: yesterday, error: yesterdayError }, today] = await Promise.all([
    admin
      .from("daily_plans")
      .select("id, position, title, done_at, source, carried_from")
      .eq("user_id", context.userId)
      .eq("date", previous),
    loadPlansOfDay(admin, context.userId, input.date).catch(() => null),
  ]);

  if (yesterdayError || today === null) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const offered = planOffers(
    today,
    (yesterday ?? []).map((row) => ({
      id: row.id as string,
      position: row.position as number,
      title: row.title as string,
      doneAt: row.done_at as string | null,
      source: row.source as "manual" | "carried" | "tip",
      carriedFrom: row.carried_from as string | null,
    })),
    null,
  ).find((offer) => offer.kind === "carried" && offer.planId === parsedId.data);

  if (!offered || offered.kind !== "carried") {
    return { ok: false, message: "Rencana itu sudah tidak ditawarkan. Muat ulang halaman ini dulu.", retryable: false };
  }

  return insertPlan(context, {
    date: input.date,
    title: offered.title,
    goalStepId: null,
    source: "carried",
    carriedFrom: offered.planId,
  });
}

const updateSchema = z.object({
  date: dateSchema,
  id: idSchema,
  title: planTitleSchema,
  goalStepId: idSchema.nullable(),
});

/** PLAN-1, PLAN-4: changes a plan's title and the step it points to. */
export async function updatePlan(input: {
  date: string;
  id: string;
  title: string;
  goalStepId: string | null;
}): Promise<PlanActionResult> {
  const parsed = updateSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const checked = await todayContext(parsed.data.date);

  if (!checked.ok) {
    return checked;
  }

  const { context } = checked;

  if (!(await ownPlan(context.userId, parsed.data.id, parsed.data.date))) {
    return { ok: false, message: "Rencana ini sudah berubah. Muat ulang halaman ini dulu.", retryable: false };
  }

  if (parsed.data.goalStepId && !(await stepIsOpenForUser(context.userId, parsed.data.goalStepId))) {
    return { ok: false, message: "Langkah itu sudah berubah. Muat ulang halaman ini dulu.", retryable: false };
  }

  const { error } = await createSupabaseAdminClient()
    .from("daily_plans")
    .update({ title: parsed.data.title, goal_step_id: parsed.data.goalStepId, updated_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("user_id", context.userId);

  if (error) {
    console.error("changing a plan failed", { userId: context.userId });
    return { ok: false, message: GENERIC_FAILURE };
  }

  return fresh(context, parsed.data.date);
}

const doneSchema = z.object({ date: dateSchema, id: idSchema, done: z.boolean() });

/** PLAN-1: checks a plan, or takes the check back. Never touches the goal step (PLAN-4). */
export async function setPlanDone(input: { date: string; id: string; done: boolean }): Promise<PlanActionResult> {
  const parsed = doneSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const checked = await todayContext(parsed.data.date);

  if (!checked.ok) {
    return checked;
  }

  const { context } = checked;

  if (!(await ownPlan(context.userId, parsed.data.id, parsed.data.date))) {
    return { ok: false, message: "Rencana ini sudah berubah. Muat ulang halaman ini dulu.", retryable: false };
  }

  const now = new Date().toISOString();
  const { error } = await createSupabaseAdminClient()
    .from("daily_plans")
    .update({ done_at: parsed.data.done ? now : null, updated_at: now })
    .eq("id", parsed.data.id)
    .eq("user_id", context.userId);

  if (error) {
    console.error("checking a plan failed", { userId: context.userId });
    return { ok: false, message: GENERIC_FAILURE };
  }

  return fresh(context, parsed.data.date);
}

const deleteSchema = z.object({ date: dateSchema, id: idSchema });

/** PLAN-1: deletes a plan of today; its slot is free again. */
export async function deletePlan(input: { date: string; id: string }): Promise<PlanActionResult> {
  const parsed = deleteSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const checked = await todayContext(parsed.data.date);

  if (!checked.ok) {
    return checked;
  }

  const { context } = checked;

  if (!(await ownPlan(context.userId, parsed.data.id, parsed.data.date))) {
    return fresh(context, parsed.data.date);
  }

  const { error } = await createSupabaseAdminClient()
    .from("daily_plans")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", context.userId);

  if (error) {
    console.error("deleting a plan failed", { userId: context.userId });
    return { ok: false, message: GENERIC_FAILURE };
  }

  return fresh(context, parsed.data.date);
}
