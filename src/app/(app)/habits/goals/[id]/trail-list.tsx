"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import { formatDayLabel } from "@/lib/dates";
import type { TrailDay } from "@/lib/goals/data";
import { type GoalStep, suggestionStillApplies } from "@/lib/goals/progress";
import { markSuggestion } from "../actions";

/**
 * Jejak (GOAL-7, DESIGN.md §17.2): the days the analysis saw this goal move,
 * newest first, each opening that day in Riwayat. A suggestion left unmarked
 * can still be marked here while it moves its step forward.
 */
export function TrailList({ days, steps, editable }: { days: TrailDay[]; steps: GoalStep[]; editable: boolean }) {
  const byId = new Map(steps.map((step) => [step.id, step]));

  return (
    <ul>
      {days.map((day) => {
        const marked = day.suggestions
          .filter((suggestion) => suggestion.applied)
          .flatMap((suggestion) => {
            const step = byId.get(suggestion.stepId);
            return step ? [describe(step, suggestion.toCount)] : [];
          });
        const open = editable
          ? day.suggestions.filter((suggestion) => {
              const step = byId.get(suggestion.stepId);
              return !suggestion.applied && step !== undefined && suggestionStillApplies(step, suggestion.toCount);
            })
          : [];

        return (
          <li key={day.dayId} className="border-b border-rule py-3">
            <Link
              href={`/history?month=${day.date.slice(0, 7)}&day=${day.date}#entri`}
              className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <span className="block text-sm font-semibold text-text">{formatDayLabel(day.date)}</span>
              <span className="block text-base text-text">{day.evidence}</span>
              {marked.length > 0 ? (
                <span className="block text-sm text-text-muted">{sentenceCase(marked.join(", "))}</span>
              ) : null}
            </Link>
            {open.map((suggestion) => {
              const step = byId.get(suggestion.stepId) as GoalStep;
              return (
                <OpenSuggestion
                  key={suggestion.stepId}
                  dayId={day.dayId}
                  stepId={step.id}
                  label={describe(step, suggestion.toCount)}
                />
              );
            })}
          </li>
        );
      })}
    </ul>
  );
}

/** "portofolio 3 studi kasus jadi 2 dari 3", or "lolos interview pertama selesai". */
function describe(step: GoalStep, toCount: number): string {
  const title = step.title.charAt(0).toLowerCase() + step.title.slice(1);
  return step.targetCount === null ? `${title} selesai` : `${title} jadi ${toCount} dari ${step.targetCount}`;
}

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function OpenSuggestion({ dayId, stepId, label }: { dayId: string; stepId: string; label: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);

  async function mark() {
    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => markSuggestion({ dayId, stepId }));
    setPending(false);

    if (result.ok) {
      router.refresh();
      return;
    }

    setMessage(result.message);
  }

  return (
    <div className="mt-1 flex items-center gap-3">
      <span className="min-w-0 flex-1 text-sm text-text-muted">{message ?? sentenceCase(label)}</span>
      <Button
        type="button"
        variant="soft"
        disabled={pending}
        onClick={() => void mark()}
        aria-label={`Tandai: ${label}`}
        className="min-h-11 shrink-0 px-4 text-sm"
      >
        {pending ? "Menyimpan…" : "Tandai"}
      </Button>
    </div>
  );
}
