import { describe, expect, it } from "vitest";
import {
  analysisPlanLine,
  PLAN_TITLE_MAX,
  planInputSchema,
  planOffers,
  planProgressLine,
  planTitleSchema,
  type PlanForOffers,
  type SummaryForOffers,
} from "./plans";

const STEP_ID = "4f9c2a7e-3b1d-4c8e-9a6f-2d5b7e1c0a93";

function plan(overrides: Partial<PlanForOffers> = {}): PlanForOffers {
  return {
    id: "p1",
    position: 1,
    title: "Kerjakan Bab 3",
    doneAt: null,
    source: "manual",
    carriedFrom: null,
    ...overrides,
  };
}

function summary(overrides: Partial<SummaryForOffers> = {}): SummaryForOffers {
  return { status: "done", riskFlag: false, tomorrowTip: "Mulai hari dengan jalan pagi 10 menit.", ...overrides };
}

describe("planTitleSchema", () => {
  it("trims and joins the title into one line", () => {
    expect(planTitleSchema.parse("  Baca\n\n buku   20 halaman ")).toBe("Baca buku 20 halaman");
  });

  it("refuses an empty or blank title", () => {
    expect(planTitleSchema.safeParse("").success).toBe(false);
    expect(planTitleSchema.safeParse("   \n ").error?.issues[0].message).toBe("Tulis rencanamu dulu.");
  });

  it("allows exactly the maximum and refuses one more", () => {
    expect(planTitleSchema.safeParse("a".repeat(PLAN_TITLE_MAX)).success).toBe(true);
    expect(planTitleSchema.safeParse("a".repeat(PLAN_TITLE_MAX + 1)).error?.issues[0].message).toBe(
      "Rencana maksimal 120 karakter.",
    );
  });

  it("counts the length after spaces are folded", () => {
    expect(planTitleSchema.safeParse(`${"a".repeat(PLAN_TITLE_MAX)}    `).success).toBe(true);
  });
});

describe("planInputSchema", () => {
  it("defaults to no goal step", () => {
    expect(planInputSchema.parse({ title: "Olahraga" })).toEqual({ title: "Olahraga", goalStepId: null });
  });

  it("keeps a goal step id and refuses one that is not an id", () => {
    expect(planInputSchema.parse({ title: "Olahraga", goalStepId: STEP_ID }).goalStepId).toBe(STEP_ID);
    expect(planInputSchema.safeParse({ title: "Olahraga", goalStepId: "step-1" }).success).toBe(false);
  });
});

describe("planOffers", () => {
  const yesterday = [
    plan({ id: "y2", position: 2, title: "Balas email dosen" }),
    plan({ id: "y1", position: 1, title: "Kerjakan Bab 3" }),
    plan({ id: "y3", position: 3, title: "Cuci motor", doneAt: "2026-12-12T10:00:00Z" }),
  ];

  it("offers yesterday's unfinished plans in their order, then the tip", () => {
    expect(planOffers([], yesterday, summary())).toEqual([
      { kind: "carried", planId: "y1", title: "Kerjakan Bab 3" },
      { kind: "carried", planId: "y2", title: "Balas email dosen" },
      { kind: "tip", title: "Mulai hari dengan jalan pagi 10 menit.", fits: true },
    ]);
  });

  it("offers nothing once today holds 3", () => {
    const today = [plan({ id: "t1" }), plan({ id: "t2", position: 2 }), plan({ id: "t3", position: 3 })];

    expect(planOffers(today, yesterday, summary())).toEqual([]);
  });

  it("still offers everything while today holds fewer than 3", () => {
    const today = [plan({ id: "t1", title: "Belanja" }), plan({ id: "t2", position: 2, title: "Masak" })];

    expect(planOffers(today, yesterday, summary())).toHaveLength(3);
  });

  it("does not offer a plan that was already copied", () => {
    const today = [plan({ id: "t1", title: "Kerjakan Bab 3 sampai subbab 2", source: "carried", carriedFrom: "y1" })];

    expect(planOffers(today, yesterday, null)).toEqual([{ kind: "carried", planId: "y2", title: "Balas email dosen" }]);
  });

  it("does not offer a plan today already has under the same title", () => {
    const today = [plan({ id: "t1", title: "  kerjakan  bab 3 " })];

    expect(planOffers(today, yesterday, null).map((offer) => offer.title)).toEqual(["Balas email dosen"]);
  });

  it("offers no tip once one was taken, even after the user shortened it", () => {
    const today = [plan({ id: "t1", title: "Jalan pagi", source: "tip" })];

    expect(planOffers(today, [], summary())).toEqual([]);
  });

  it("offers no tip that today already holds as a plan", () => {
    const today = [plan({ id: "t1", title: "Mulai hari dengan jalan pagi 10 menit." })];

    expect(planOffers(today, [], summary())).toEqual([]);
  });

  it("offers no tip on a crisis day, a failed or unfinished analysis, or an empty tip", () => {
    expect(planOffers([], [], summary({ riskFlag: true }))).toEqual([]);
    expect(planOffers([], [], summary({ status: "failed" }))).toEqual([]);
    expect(planOffers([], [], summary({ status: "pending" }))).toEqual([]);
    expect(planOffers([], [], summary({ tomorrowTip: null }))).toEqual([]);
    expect(planOffers([], [], summary({ tomorrowTip: "  \n " }))).toEqual([]);
    expect(planOffers([], [], null)).toEqual([]);
  });

  it("marks a tip longer than a plan may be, so the user shortens it first", () => {
    const long = `Sebelum membuka HP, ${"tulis tiga hal yang mau kamu selesaikan ".repeat(3)}`;
    const [offer] = planOffers([], [], summary({ tomorrowTip: long }));

    expect(offer).toEqual({ kind: "tip", title: long.trim(), fits: false });
  });

  it("puts a tip with line breaks on one line", () => {
    const [offer] = planOffers([], [], summary({ tomorrowTip: "Tidur\nsebelum jam 11." }));

    expect(offer).toEqual({ kind: "tip", title: "Tidur sebelum jam 11.", fits: true });
  });
});

describe("planProgressLine and analysisPlanLine", () => {
  const plans = [
    { doneAt: "2026-12-13T08:00:00Z" },
    { doneAt: null },
    { doneAt: "2026-12-13T15:00:00Z" },
  ];

  it("counts the plans that are done", () => {
    expect(planProgressLine(plans)).toBe("2 dari 3 selesai");
    expect(planProgressLine([{ doneAt: null }])).toBe("0 dari 1 selesai");
    expect(analysisPlanLine(plans)).toBe("Rencana hari ini · 2 dari 3 selesai");
  });

  it("writes nothing for a day without plans", () => {
    expect(planProgressLine([])).toBeNull();
    expect(analysisPlanLine([])).toBeNull();
  });
});
