import { ScribbleTick } from "@/components/notebook";
import { LEARN_STEP_LABELS, learnStep } from "@/lib/study/deck";
import type { MaterialState } from "@/lib/study/schedule";
import { cn } from "@/lib/utils";

/**
 * The three steps of a material (DESIGN.md §15.8), the same three the empty
 * Belajar screen explains, so they do not vanish after the first material. The
 * current one follows the material's own state; nothing new is stored.
 */
export function LearnSteps({ state }: { state: MaterialState["kind"] }) {
  const current = learnStep(state);

  return (
    <nav aria-label="Langkah belajar" className="mt-5">
      <ol className="relative grid grid-cols-3 gap-2 before:absolute before:top-4 before:right-[16.6%] before:left-[16.6%] before:border-t-[1.5px] before:border-rule-strong before:content-['']">
        {LEARN_STEP_LABELS.map((label, position) => {
          const step = position + 1;
          const done = step < current;
          const now = step === current;

          return (
            <li
              key={label}
              aria-current={now ? "step" : undefined}
              className={cn(
                "relative flex flex-col items-center gap-1.5 text-center text-sm leading-tight",
                now ? "font-bold text-text" : "text-text-muted",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-8 items-center justify-center rounded-full text-sm",
                  done && "bg-primary-soft text-primary",
                  now && "bg-primary text-primary-foreground",
                  !done && !now && "border-[1.5px] border-control bg-background",
                )}
              >
                {done ? <ScribbleTick strokeWidth={3} className="h-4 w-[18px]" /> : step}
              </span>
              <span>
                {label}
                {done ? <span className="sr-only">, selesai</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
