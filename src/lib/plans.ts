import { z } from "@/lib/zod";

/**
 * Rencana hari ini (PRD.md PLAN), the rules shared by the screen and the server.
 * The form uses them for a quick answer; the server action is what refuses,
 * and the database repeats the length and the count of 3 (PLAN-1).
 */

export const PLAN_TITLE_MAX = 120;
export const PLANS_PER_DAY = 3;

export const PLAN_SOURCES = ["manual", "carried", "tip"] as const;

export type PlanSource = (typeof PLAN_SOURCES)[number];

/** One line of text: a tip from the model may carry line breaks or double spaces. */
function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export const planTitleSchema = z
  .string()
  .transform(oneLine)
  .pipe(
    z
      .string()
      .min(1, "Tulis rencanamu dulu.")
      .max(PLAN_TITLE_MAX, `Rencana maksimal ${PLAN_TITLE_MAX} karakter.`),
  );

export const planInputSchema = z.object({
  title: planTitleSchema,
  /** The goal step it points to (PLAN-4), or null for none. Ownership is checked by the server. */
  goalStepId: z.uuid().nullable().default(null),
});

export type PlanInput = z.input<typeof planInputSchema>;

/** What the offers need from a plan of today or of yesterday. */
export type PlanForOffers = {
  id: string;
  position: number;
  title: string;
  doneAt: string | null;
  source: PlanSource;
  carriedFrom: string | null;
};

/** What the offers need from yesterday's daily analysis. */
export type SummaryForOffers = {
  status: "pending" | "done" | "failed";
  riskFlag: boolean;
  tomorrowTip: string | null;
};

export type PlanOffer =
  | { kind: "carried"; planId: string; title: string }
  /** `fits` false: longer than a plan may be, so it goes into the add field for the user to shorten (PLAN-3). */
  | { kind: "tip"; title: string; fits: boolean };

function sameTitle(a: string, b: string): boolean {
  return oneLine(a).toLocaleLowerCase("id") === oneLine(b).toLocaleLowerCase("id");
}

/**
 * The offers under the note (PLAN-3, DESIGN.md §19.4): yesterday's unfinished
 * plans in their order, then yesterday's "Untuk besok" tip. Nothing once today
 * holds 3. A plan already copied, or one today already has under the same
 * title, is not offered again; nor is the tip once one was taken, or on a day
 * the analysis ended in crisis mode.
 */
export function planOffers(
  today: readonly PlanForOffers[],
  yesterday: readonly PlanForOffers[],
  yesterdaySummary: SummaryForOffers | null,
): PlanOffer[] {
  if (today.length >= PLANS_PER_DAY) {
    return [];
  }

  const copied = new Set(today.map((plan) => plan.carriedFrom).filter((id): id is string => id !== null));
  const offers: PlanOffer[] = [...yesterday]
    .sort((a, b) => a.position - b.position)
    .filter((plan) => plan.doneAt === null)
    .filter((plan) => !copied.has(plan.id))
    .filter((plan) => !today.some((own) => sameTitle(own.title, plan.title)))
    .map((plan) => ({ kind: "carried", planId: plan.id, title: oneLine(plan.title) }));

  const tip = yesterdaySummary?.status === "done" && !yesterdaySummary.riskFlag ? oneLine(yesterdaySummary.tomorrowTip ?? "") : "";

  if (
    tip !== "" &&
    !today.some((plan) => plan.source === "tip") &&
    !today.some((plan) => sameTitle(plan.title, tip))
  ) {
    offers.push({ kind: "tip", title: tip, fits: tip.length <= PLAN_TITLE_MAX });
  }

  return offers;
}

/** "1 dari 2 selesai" at the head of the note (DESIGN.md §19.3); null without plans. */
export function planProgressLine(plans: readonly { doneAt: string | null }[]): string | null {
  if (plans.length === 0) {
    return null;
  }

  const done = plans.filter((plan) => plan.doneAt !== null).length;

  return `${done} dari ${plans.length} selesai`;
}

/** The line in the analysis result (PLAN-5, DESIGN.md §19.5), counted here and never by the model. */
export function analysisPlanLine(plans: readonly { doneAt: string | null }[]): string | null {
  const progress = planProgressLine(plans);

  return progress === null ? null : `Rencana hari ini · ${progress}`;
}
