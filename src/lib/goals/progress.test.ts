import { describe, expect, it } from "vitest";
import {
  applySuggestion,
  checkGoalReadings,
  doneStepCount,
  goalAchieved,
  goalPercent,
  goalRefs,
  type GoalStep,
  stepCountLabel,
  stepProgress,
  suggestionLabel,
  suggestionSentence,
  suggestionStillApplies,
} from "./progress";

const checked = (id: string, done = false): GoalStep => ({
  id,
  title: `langkah ${id}`,
  targetCount: null,
  currentCount: 0,
  doneAt: done ? "2026-11-03T10:00:00Z" : null,
});

const counted = (id: string, current: number, target: number): GoalStep => ({
  id,
  title: `langkah ${id}`,
  targetCount: target,
  currentCount: current,
  doneAt: current >= target ? "2026-11-03T10:00:00Z" : null,
});

/** The example of the canvas: Figma course done, portfolio 1 of 3, reviews 0 of 3, applications 7 of 20, interview open. */
const designerSteps = (): GoalStep[] => [
  checked("kursus", true),
  counted("portofolio", 1, 3),
  counted("review", 0, 3),
  counted("lamaran", 7, 20),
  checked("interview"),
];

describe("goalPercent (GOAL-4)", () => {
  it("is 0 for a goal without steps or with nothing done", () => {
    expect(goalPercent([])).toBe(0);
    expect(goalPercent([checked("a"), counted("b", 0, 5)])).toBe(0);
  });

  it("weighs every step the same and counts a counted step in part", () => {
    // (1 + 1/3 + 0 + 7/20 + 0) / 5 = 33.67%
    expect(goalPercent(designerSteps())).toBe(33);
  });

  it("rounds down, so 100% only shows when every step is done", () => {
    expect(goalPercent([counted("a", 998, 999)])).toBe(99);
    expect(goalPercent([checked("a", true), counted("b", 2, 3)])).toBe(83);
    expect(goalPercent([checked("a", true), counted("b", 3, 3)])).toBe(100);
  });

  it("does not lose a point to floating point error", () => {
    // 29 / 100 * 100 is 28.999… in floating point.
    expect(goalPercent([counted("a", 29, 100)])).toBe(29);
  });

  it("never counts a step past its own share", () => {
    expect(stepProgress({ ...counted("a", 0, 3), currentCount: 9 })).toBe(1);
    expect(goalPercent([{ ...counted("a", 0, 3), currentCount: 9 }, checked("b")])).toBe(50);
  });
});

describe("goalAchieved and doneStepCount", () => {
  it("needs every step done, and at least one step", () => {
    expect(goalAchieved([])).toBe(false);
    expect(goalAchieved(designerSteps())).toBe(false);
    expect(goalAchieved([checked("a", true), counted("b", 3, 3)])).toBe(true);
    expect(doneStepCount(designerSteps())).toBe(1);
  });
});

describe("suggestionStillApplies and applySuggestion (GOAL-6)", () => {
  it("raises a counted step, up to its count", () => {
    const step = counted("portofolio", 1, 3);

    expect(suggestionStillApplies(step, 2)).toBe(true);
    expect(suggestionStillApplies(step, 3)).toBe(true);
    expect(suggestionStillApplies(step, 1)).toBe(false);
    expect(suggestionStillApplies(step, 0)).toBe(false);
    expect(suggestionStillApplies(step, 4)).toBe(false);
    expect(suggestionStillApplies(step, 2.5)).toBe(false);
  });

  it("finishes an open checked step only with 1", () => {
    expect(suggestionStillApplies(checked("a"), 1)).toBe(true);
    expect(suggestionStillApplies(checked("a"), 2)).toBe(false);
    expect(suggestionStillApplies(checked("a", true), 1)).toBe(false);
  });

  it("marks a step done when the count is reached, and refuses a stale suggestion", () => {
    expect(applySuggestion(counted("a", 1, 3), 2, "now")).toMatchObject({ currentCount: 2, doneAt: null });
    expect(applySuggestion(counted("a", 1, 3), 3, "now")).toMatchObject({ currentCount: 3, doneAt: "now" });
    expect(applySuggestion(checked("a"), 1, "now")).toMatchObject({ currentCount: 0, doneAt: "now" });
    // The user counted to 3 by hand after the analysis proposed 2.
    expect(applySuggestion(counted("a", 3, 5), 2, "now")).toBeNull();
  });
});

describe("checkGoalReadings (GOAL-5)", () => {
  const designer = { id: "goal-designer", title: "Jadi UI designer di startup", steps: designerSteps() };
  const runner = {
    id: "goal-runner",
    title: "Lari 10K tanpa berhenti",
    steps: [checked("3k", true), checked("5k"), checked("lomba")],
  };
  const refs = goalRefs([designer, runner]);

  it("gives goals and steps short codes in order", () => {
    expect(refs.map((ref) => ref.code)).toEqual(["g1", "g2"]);
    expect(refs[0].steps.map((entry) => entry.code)).toEqual(["g1.1", "g1.2", "g1.3", "g1.4", "g1.5"]);
  });

  it("keeps a moved goal with its evidence and the suggestions that move a step forward", () => {
    const result = checkGoalReadings(
      [
        {
          goal: "g1",
          evidence: "Wireframe studi kasus kedua beres, dua lamaran terkirim.",
          steps: [
            { step: "g1.2", to: 2 },
            { step: "g1.4", to: 9 },
          ],
        },
        { goal: "g2", evidence: "Lari pagi 3K.", steps: [] },
      ],
      refs,
    );

    expect(result).toEqual([
      {
        goalId: "goal-designer",
        evidence: "Wireframe studi kasus kedua beres, dua lamaran terkirim.",
        suggestions: [
          { stepId: "portofolio", toCount: 2 },
          { stepId: "lamaran", toCount: 9 },
        ],
      },
      { goalId: "goal-runner", evidence: "Lari pagi 3K.", suggestions: [] },
    ]);
  });

  it("drops unknown goals, a goal named twice, and a goal without evidence", () => {
    const result = checkGoalReadings(
      [
        { goal: "g9", evidence: "Tujuan karangan.", steps: [] },
        { goal: "goal-designer", evidence: "Memakai ID asli.", steps: [] },
        { goal: "g2", evidence: "   ", steps: [] },
        { goal: "g1", evidence: "Pertama.", steps: [] },
        { goal: "g1", evidence: "Kedua kalinya.", steps: [] },
      ],
      refs,
    );

    expect(result).toEqual([{ goalId: "goal-designer", evidence: "Pertama.", suggestions: [] }]);
  });

  it("drops evidence longer than 120 characters", () => {
    expect(checkGoalReadings([{ goal: "g1", evidence: "a".repeat(121), steps: [] }], refs)).toEqual([]);
  });

  it("drops suggestions for another goal's step, that go backwards or past the count, or repeat a step", () => {
    const [result] = checkGoalReadings(
      [
        {
          goal: "g1",
          evidence: "Ada kemajuan.",
          steps: [
            { step: "g2.2", to: 1 },
            { step: "g1.2", to: 1 },
            { step: "g1.4", to: 25 },
            { step: "g1.1", to: 1 },
            { step: "g1.3", to: 1 },
            { step: "g1.3", to: 2 },
            { step: "g1.5", to: 1 },
          ],
        },
      ],
      refs,
    );

    expect(result.suggestions).toEqual([
      { stepId: "review", toCount: 1 },
      { stepId: "interview", toCount: 1 },
    ]);
  });
});

describe("labels and the sentence under the suggestions (DESIGN.md §17.4)", () => {
  it("describes one suggestion and one marked step", () => {
    expect(suggestionLabel(counted("a", 1, 3), 2)).toBe("Jadi 2 dari 3, sebelumnya 1");
    expect(suggestionLabel(checked("a"), 1)).toBe("Selesai hari ini");
    expect(stepCountLabel(counted("a", 2, 3))).toBe("2 dari 3");
    expect(stepCountLabel(checked("a", true))).toBe("Selesai");
  });

  it("says what marking would do, from the code's own percent", () => {
    const steps = designerSteps();
    const suggestions = [
      { stepId: "portofolio", toCount: 2, applied: false },
      { stepId: "lamaran", toCount: 9, applied: false },
    ];

    expect(suggestionSentence(steps, suggestions)).toBe(
      "Kalau dua-duanya ditandai, tujuan ini naik dari 33% ke 42%.",
    );
    expect(suggestionSentence(steps, suggestions.slice(0, 1))).toBe(
      "Kalau ditandai, tujuan ini naik dari 33% ke 40%.",
    );
  });

  it("counts what is left once some are marked, and confirms when all are", () => {
    const afterOne = designerSteps().map((step) => (step.id === "portofolio" ? counted("portofolio", 2, 3) : step));

    expect(
      suggestionSentence(afterOne, [
        { stepId: "portofolio", toCount: 2, applied: true },
        { stepId: "lamaran", toCount: 9, applied: false },
      ]),
    ).toBe("Tandai satu lagi, tujuan ini jadi 42%.");

    const afterBoth = afterOne.map((step) => (step.id === "lamaran" ? counted("lamaran", 9, 20) : step));

    expect(
      suggestionSentence(afterBoth, [
        { stepId: "portofolio", toCount: 2, applied: true },
        { stepId: "lamaran", toCount: 9, applied: true },
      ]),
    ).toBe("Tercatat. Tujuan ini sekarang 42%.");
  });

  it("has no sentence without suggestions, and no numbers when the percent would not move", () => {
    expect(suggestionSentence(designerSteps(), [])).toBeNull();
    expect(
      suggestionSentence([counted("a", 1, 999), checked("b")], [{ stepId: "a", toCount: 2, applied: false }]),
    ).toBe("Kalau ditandai, kemajuannya ikut tercatat.");
  });

  it("treats a suggestion the user already passed by hand as done", () => {
    const steps = designerSteps().map((step) => (step.id === "portofolio" ? counted("portofolio", 3, 3) : step));

    expect(suggestionSentence(steps, [{ stepId: "portofolio", toCount: 2, applied: false }])).toBe(
      `Tercatat. Tujuan ini sekarang ${goalPercent(steps)}%.`,
    );
  });
});
