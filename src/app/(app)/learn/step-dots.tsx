import { ScribbleTick } from "@/components/notebook";
import { LEARN_STEP_LABELS, learnStep } from "@/lib/study/deck";
import type { MaterialState } from "@/lib/study/schedule";
import { cn } from "@/lib/utils";

/**
 * The three steps of a material in small, at the end of its row in Materimu
 * (DESIGN.md §20): a pen tick for a step done, the number in ink for the step
 * it is on, an empty ring for the step still ahead. The same steps the
 * material's own page shows large (§15.8). The words are for screen readers.
 */
export function StepDots({ state }: { state: MaterialState["kind"] }) {
  const current = learnStep(state);
  const spoken =
    current > LEARN_STEP_LABELS.length
      ? ", tiga langkah selesai"
      : `, langkah ${current} dari 3: ${LEARN_STEP_LABELS[current - 1]}`;

  return (
    <>
      <span aria-hidden="true" className="flex shrink-0 gap-1">
        {LEARN_STEP_LABELS.map((label, position) => {
          const step = position + 1;
          const done = step < current;
          const now = step === current;

          return (
            <span
              key={label}
              className={cn(
                "flex size-5 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                done && "bg-primary-soft text-primary",
                now && "bg-primary text-primary-foreground",
                !done && !now && "border-[1.5px] border-control",
              )}
            >
              {done ? <ScribbleTick strokeWidth={4} className="h-[11px] w-3" /> : now ? step : null}
            </span>
          );
        })}
      </span>
      <span className="sr-only">{spoken}</span>
    </>
  );
}
