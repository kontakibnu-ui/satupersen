import { z } from "@/lib/zod";

/**
 * What a goal may hold (PRD.md GOAL-2). Shared by the form, for a quick answer,
 * and the server action, which is what actually refuses. The database repeats
 * the lengths and counts in its checks (20261129000000_goals.sql).
 */
export const GOAL_TITLE_MAX = 120;
export const GOAL_WHY_MAX = 300;
export const STEP_TITLE_MAX = 120;
export const STEPS_MAX = 10;
export const STEP_COUNT_MIN = 2;
export const STEP_COUNT_MAX = 999;

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const goalStepInputSchema = z.object({
  /** The id of a step that already exists; absent for a new one. */
  id: z.uuid().nullable().optional(),
  title: z.string().trim().min(1).max(STEP_TITLE_MAX, `Langkah maksimal ${STEP_TITLE_MAX} karakter.`),
  /** Null for a step that is simply checked. */
  targetCount: z
    .number()
    .int("Hitungan harus bilangan bulat.")
    .min(STEP_COUNT_MIN, `Hitungan paling kecil ${STEP_COUNT_MIN}. Untuk sekali jadi, kosongkan saja.`)
    .max(STEP_COUNT_MAX, `Hitungan paling besar ${STEP_COUNT_MAX}.`)
    .nullable(),
});

export const goalInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Tulis tujuanmu dulu.")
    .max(GOAL_TITLE_MAX, `Tujuan maksimal ${GOAL_TITLE_MAX} karakter.`),
  why: z
    .string()
    .trim()
    .max(GOAL_WHY_MAX, `Alasan maksimal ${GOAL_WHY_MAX} karakter.`)
    .transform((value) => (value === "" ? null : value)),
  /** "2027-06", or empty for no target. */
  targetMonth: z
    .string()
    .trim()
    .refine((value) => value === "" || MONTH_PATTERN.test(value), "Pilih bulan targetnya lagi.")
    .transform((value) => (value === "" ? null : value)),
  /** "Jadikan resolusi" (GOAL-12). Only a yes or no: the server works out the year itself. */
  resolution: z.boolean().default(false),
  steps: z
    .array(goalStepInputSchema)
    .min(1, "Tulis minimal satu langkah.")
    .max(STEPS_MAX, `Paling banyak ${STEPS_MAX} langkah.`),
});

export type GoalInput = z.input<typeof goalInputSchema>;
export type GoalStepInput = z.input<typeof goalStepInputSchema>;

/** GOAL-2: a step whose title is emptied is removed when the goal is saved. */
export function withoutEmptySteps<T extends { title: string }>(steps: readonly T[]): T[] {
  return steps.filter((step) => step.title.trim() !== "");
}

/** A target month earlier than the user's current month (`today` is their local day). */
export function isPastMonth(month: string, today: string): boolean {
  return month < today.slice(0, 7);
}

/** The form's text for a count: "20", or "" for a checked step. */
export function parseStepCount(text: string): number | null | "invalid" {
  const trimmed = text.trim();

  if (trimmed === "") {
    return null;
  }

  if (!/^\d+$/.test(trimmed)) {
    return "invalid";
  }

  return Number(trimmed);
}
