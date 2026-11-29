"use client";

import { useState } from "react";
import { BLEED, ScribbleTick } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import type { TodayGoal } from "@/lib/goals/data";
import {
  goalPercent,
  stepCountLabel,
  suggestionLabel,
  suggestionSentence,
  suggestionStillApplies,
} from "@/lib/goals/progress";
import { cn } from "@/lib/utils";
import { markSuggestion } from "../habits/goals/actions";

/**
 * "Tujuanmu hari ini" (PRD.md GOAL-6, DESIGN.md §17.4), inside the analysis
 * sheet right under the reason for the score. Each goal the day moved shows the
 * evidence on the ruled lines and its suggestions with "Tandai". Nothing moves
 * until the user marks it; the percent and the sentence under it come from the
 * steps, in code, never from the model. No pen underline here: the day's one
 * is already on the delta sentence.
 */
export function GoalBlock({ goals: initialGoals }: { goals: TodayGoal[] }) {
  const [goals, setGoals] = useState(initialGoals);

  if (goals.length === 0) {
    return null;
  }

  const update = (goalId: string, change: (goal: TodayGoal) => TodayGoal) =>
    setGoals((current) => current.map((goal) => (goal.goalId === goalId ? change(goal) : goal)));

  return (
    <div className={cn(BLEED, "mt-4 border-t-[3px] border-double border-rule-strong pt-4")}>
      <h3 className="text-sm font-bold text-text">Tujuanmu hari ini</h3>
      {goals.map((goal) => (
        <GoalMoved key={goal.goalId} goal={goal} onChange={(change) => update(goal.goalId, change)} />
      ))}
    </div>
  );
}

function GoalMoved({ goal, onChange }: { goal: TodayGoal; onChange: (change: (goal: TodayGoal) => TodayGoal) => void }) {
  // A suggestion the user already passed by hand has nothing left to do, so it is not offered.
  const rows = goal.suggestions.flatMap((suggestion) => {
    const step = goal.steps.find((candidate) => candidate.id === suggestion.stepId);
    return step && (suggestion.applied || suggestionStillApplies(step, suggestion.toCount))
      ? [{ suggestion, step }]
      : [];
  });
  const sentence = suggestionSentence(goal.steps, goal.suggestions);

  return (
    <section aria-label={goal.title} className="mt-3">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="min-w-0 text-base font-semibold text-text">{goal.title}</h4>
        <span className="shrink-0 text-sm text-text-muted tabular-nums">{goalPercent(goal.steps)}%</span>
      </div>
      <p className={cn(BLEED, "paper-lines font-serif text-editor text-primary")}>{goal.evidence}</p>

      {rows.length > 0 ? (
        <ul>
          {rows.map(({ suggestion, step }) => (
            <SuggestionRow
              key={step.id}
              dayId={goal.dayId}
              title={step.title}
              label={suggestion.applied ? stepCountLabel(step) : suggestionLabel(step, suggestion.toCount)}
              applied={suggestion.applied}
              stepId={step.id}
              onMarked={(marked) =>
                onChange((current) => ({
                  ...current,
                  steps: current.steps.map((candidate) => (candidate.id === marked.id ? marked : candidate)),
                  suggestions: current.suggestions.map((candidate) =>
                    candidate.stepId === marked.id ? { ...candidate, applied: true } : candidate,
                  ),
                }))
              }
            />
          ))}
        </ul>
      ) : null}

      {sentence ? (
        <p aria-live="polite" className="mt-2.5 text-sm text-text-muted">
          {sentence}
        </p>
      ) : null}
    </section>
  );
}

function SuggestionRow({
  dayId,
  stepId,
  title,
  label,
  applied,
  onMarked,
}: {
  dayId: string;
  stepId: string;
  title: string;
  label: string;
  applied: boolean;
  onMarked: (step: TodayGoal["steps"][number]) => void;
}) {
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);

  async function mark() {
    setPending(true);
    setFailure(undefined);
    const result = await callAction(() => markSuggestion({ dayId, stepId }));
    setPending(false);

    if (result.ok) {
      onMarked(result.step);
      return;
    }

    setFailure(result.message);
  }

  return (
    <li className={cn(BLEED, "flex min-h-14 items-center gap-3 border-b border-rule py-1.5")}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base text-text">{title}</span>
        <span className="text-sm text-text-muted">{failure ?? label}</span>
      </span>
      {applied ? (
        <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-primary">
          <ScribbleTick className="size-5" />
          Tercatat
        </span>
      ) : (
        <Button
          type="button"
          variant="soft"
          disabled={pending}
          onClick={() => void mark()}
          aria-label={`Tandai ${title}`}
          className="min-h-11 shrink-0 px-4 text-sm"
        >
          {pending ? "Menyimpan…" : "Tandai"}
        </Button>
      )}
    </li>
  );
}
