/**
 * Tujuan (PRD.md GOAL): how far a goal has come, worked out from its steps in
 * code and never by the model (GOAL-4), and the check of what the daily
 * analysis proposes (GOAL-5) before anything is stored. Pure functions, shared
 * by the server and the screens.
 */

export type GoalStep = {
  id: string;
  title: string;
  /** Null for a step that is simply checked; 2 to 999 for a step counted up. */
  targetCount: number | null;
  /** Always 0 for a checked step. */
  currentCount: number;
  /** When the step was finished; null while it is open. */
  doneAt: string | null;
};

/** A proposed new value for one step: the new count, or 1 to finish a checked step. */
export type StepSuggestion = { stepId: string; toCount: number };

export function isStepDone(step: GoalStep): boolean {
  return step.targetCount === null ? step.doneAt !== null : step.currentCount >= step.targetCount;
}

/** One step's share of the way, 0 to 1: a checked step is 0 or 1, a counted one is the part reached. */
export function stepProgress(step: GoalStep): number {
  if (step.targetCount === null) {
    return step.doneAt === null ? 0 : 1;
  }

  return Math.min(Math.max(step.currentCount, 0) / step.targetCount, 1);
}

/**
 * GOAL-4: the average of the steps, every step weighing the same, rounded down
 * so 100% only shows once every step is done. A goal with no steps is at 0.
 */
export function goalPercent(steps: readonly GoalStep[]): number {
  if (steps.length === 0) {
    return 0;
  }

  const total = steps.reduce((sum, step) => sum + stepProgress(step), 0);

  // The small nudge keeps a float like 0.29 * 100 = 28.999… from losing a point.
  return Math.min(100, Math.floor((total / steps.length) * 100 + 1e-9));
}

export function goalAchieved(steps: readonly GoalStep[]): boolean {
  return steps.length > 0 && steps.every(isStepDone);
}

export function doneStepCount(steps: readonly GoalStep[]): number {
  return steps.filter(isStepDone).length;
}

/**
 * Whether a suggestion still moves its step forward. A suggestion is kept for
 * days (GOAL-7), so by the time it is marked the user may have counted further
 * by hand; then it has nothing left to do.
 */
export function suggestionStillApplies(step: GoalStep, toCount: number): boolean {
  if (!Number.isInteger(toCount) || isStepDone(step)) {
    return false;
  }

  if (step.targetCount === null) {
    return toCount === 1;
  }

  return toCount > step.currentCount && toCount <= step.targetCount;
}

/** The step as it is after a suggestion is marked, or null when it no longer applies. */
export function applySuggestion(step: GoalStep, toCount: number, now: string): GoalStep | null {
  if (!suggestionStillApplies(step, toCount)) {
    return null;
  }

  if (step.targetCount === null) {
    return { ...step, doneAt: now };
  }

  return { ...step, currentCount: toCount, doneAt: toCount >= step.targetCount ? now : null };
}

/* What the daily analysis sees and sends back (GOAL-5). */

/**
 * Goals and steps go to the model under short codes ("g1", "g1.2") instead of
 * their ids, so an id the model makes up is easy to recognise and drop, and no
 * database id leaves the server.
 */
export type GoalForPrompt = { id: string; title: string; steps: readonly GoalStep[] };

export type GoalRef = {
  code: string;
  goal: GoalForPrompt;
  steps: { code: string; step: GoalStep }[];
};

export function goalRefs(goals: readonly GoalForPrompt[]): GoalRef[] {
  return goals.map((goal, goalIndex) => {
    const code = `g${goalIndex + 1}`;

    return {
      code,
      goal,
      steps: goal.steps.map((step, stepIndex) => ({ code: `${code}.${stepIndex + 1}`, step })),
    };
  });
}

/** One item of the model's `goals` field, after the schema has checked its shape. */
export type GoalReading = {
  goal: string;
  evidence: string;
  steps: { step: string; to: number }[];
};

export type CheckedGoalDay = {
  goalId: string;
  evidence: string;
  suggestions: StepSuggestion[];
};

export const EVIDENCE_MAX_LENGTH = 120;

/**
 * GOAL-5: keeps only what the model may say. A goal it does not know, a goal it
 * names twice, or one without evidence is dropped; so is a suggestion for a step
 * of another goal, one that does not move its step forward, or one past the
 * step's count. Nothing here changes a step: suggestions wait for the user.
 */
export function checkGoalReadings(readings: readonly GoalReading[], refs: readonly GoalRef[]): CheckedGoalDay[] {
  const byCode = new Map(refs.map((ref) => [ref.code, ref]));
  const seen = new Set<string>();
  const checked: CheckedGoalDay[] = [];

  for (const reading of readings) {
    const ref = byCode.get(reading.goal.trim());
    const evidence = reading.evidence.trim();

    if (!ref || seen.has(ref.code) || evidence === "" || evidence.length > EVIDENCE_MAX_LENGTH) {
      continue;
    }

    seen.add(ref.code);

    const stepsByCode = new Map(ref.steps.map((entry) => [entry.code, entry.step]));
    const suggested = new Set<string>();
    const suggestions: StepSuggestion[] = [];

    for (const proposal of reading.steps) {
      const step = stepsByCode.get(proposal.step.trim());

      if (!step || suggested.has(step.id) || !suggestionStillApplies(step, proposal.to)) {
        continue;
      }

      suggested.add(step.id);
      suggestions.push({ stepId: step.id, toCount: proposal.to });
    }

    checked.push({ goalId: ref.goal.id, evidence, suggestions });
  }

  return checked;
}

/* Words on the screens (DESIGN.md §17.4). */

/** "Jadi 2 dari 3, sebelumnya 1"; a checked step reads "Selesai hari ini". */
export function suggestionLabel(step: GoalStep, toCount: number): string {
  if (step.targetCount === null) {
    return "Selesai hari ini";
  }

  return `Jadi ${toCount} dari ${step.targetCount}, sebelumnya ${step.currentCount}`;
}

/** "2 dari 3" once marked; a checked step reads "Selesai". */
export function stepCountLabel(step: GoalStep): string {
  return step.targetCount === null ? "Selesai" : `${step.currentCount} dari ${step.targetCount}`;
}

/**
 * The sentence under a goal's suggestions: what marking the open ones would do
 * to the goal, or that they are all marked. Null when the goal moved without
 * any suggestion. Every number comes from `goalPercent`, never from the model.
 */
export function suggestionSentence(
  steps: readonly GoalStep[],
  suggestions: readonly (StepSuggestion & { applied: boolean })[],
): string | null {
  if (suggestions.length === 0) {
    return null;
  }

  const now = goalPercent(steps);
  const open = suggestions.filter((suggestion) => {
    const step = steps.find((candidate) => candidate.id === suggestion.stepId);
    return !suggestion.applied && step !== undefined && suggestionStillApplies(step, suggestion.toCount);
  });

  if (open.length === 0) {
    return `Tercatat. Tujuan ini sekarang ${now}%.`;
  }

  const after = goalPercent(
    steps.map((step) => {
      const suggestion = open.find((candidate) => candidate.stepId === step.id);
      return suggestion ? (applySuggestion(step, suggestion.toCount, "") ?? step) : step;
    }),
  );

  if (open.length < suggestions.length) {
    const lead = open.length === 1 ? "Tandai satu lagi" : "Tandai sisanya";
    return after > now ? `${lead}, tujuan ini jadi ${after}%.` : `${lead}, kemajuannya ikut tercatat.`;
  }

  const lead =
    open.length === 1 ? "Kalau ditandai" : open.length === 2 ? "Kalau dua-duanya ditandai" : "Kalau semuanya ditandai";

  return after > now
    ? `${lead}, tujuan ini naik dari ${now}% ke ${after}%.`
    : `${lead}, kemajuannya ikut tercatat.`;
}
