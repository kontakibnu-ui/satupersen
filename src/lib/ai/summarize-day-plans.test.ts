import { describe, expect, it } from "vitest";
import { goalRefs } from "@/lib/goals/progress";
import type { PlanView } from "@/lib/plans-data";
import { toPromptPlans } from "./summarize-day";

const refs = goalRefs([
  {
    id: "goal-1",
    title: "Lulus tepat waktu",
    steps: [
      { id: "step-a", title: "Bab 3 selesai", targetCount: null, currentCount: 0, doneAt: null },
      { id: "step-b", title: "Sidang", targetCount: null, currentCount: 0, doneAt: null },
    ],
  },
]);

const plan = (fields: Partial<PlanView>): PlanView => ({
  id: "p",
  position: 1,
  title: "Rencana",
  doneAt: null,
  source: "manual",
  carriedFrom: null,
  goalStepId: null,
  goalLabel: null,
  ...fields,
});

describe("toPromptPlans (PLAN-5)", () => {
  it("names the step a plan points at by its code, and nothing for an unlinked plan", () => {
    const result = toPromptPlans(
      [plan({ title: "Tulis bab tiga", doneAt: "2026-12-11T03:00:00Z", goalStepId: "step-b" }), plan({ title: "Olahraga" })],
      refs,
    );

    expect(result).toEqual([
      { title: "Tulis bab tiga", done: true, stepCode: "g1.2" },
      { title: "Olahraga", done: false, stepCode: null },
    ]);
  });

  it("drops the pointer to a step that is no longer listed (a goal archived or a step done)", () => {
    expect(toPromptPlans([plan({ goalStepId: "step-gone" })], refs)[0].stepCode).toBeNull();
  });
});
