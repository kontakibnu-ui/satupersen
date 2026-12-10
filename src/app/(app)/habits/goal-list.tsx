import { ChevronRight, Plus, Target } from "lucide-react";
import Link from "next/link";
import { SectionHead } from "@/components/notebook";
import { buttonVariants } from "@/components/ui/button";
import { Card, IconBadge } from "@/components/ui/card";
import { type DateKey, formatDayMonth } from "@/lib/dates";
import type { GoalView } from "@/lib/goals/data";
import { groupByResolution, resolutionSummary } from "@/lib/goals/resolution";

/**
 * The goals above the habit checklist (PRD.md GOAL-1, DESIGN.md §17.1). Kept
 * short on purpose: the checklist stays the focus of the screen, and each row
 * leads to the goal's own page. The free limit shows only where a new goal
 * would be added; the server and the database are what refuse (GOAL-9).
 * Resolutions come first, one group per year with a sentence that sums the
 * year up (GOAL-12, DESIGN.md §17.6); without them the list is as before.
 */
export function GoalList({
  goals,
  movedDates,
  limit,
  plan,
}: {
  goals: GoalView[];
  /** The days each resolution moved, by goal id; plain goals may be left out. */
  movedDates: Record<string, DateKey[]>;
  /** Active goals the plan allows. */
  limit: number;
  plan: "free" | "premium";
}) {
  if (goals.length === 0) {
    return (
      <Card as="section" aria-labelledby="goals-empty" className="mt-6 flex flex-col items-center py-10 text-center">
        <IconBadge icon={Target} size="lg" />
        <h2 id="goals-empty" className="mt-4 font-heading text-base font-bold text-text">
          Belum ada tujuan
        </h2>
        <p className="mt-1 max-w-sm text-base text-text-muted">
          Tulis satu hal besar yang sedang kamu kejar. Analisa harian akan mencatat tiap langkahmu ke sana.
        </p>
        <Link href="/habits/goals/new" className={buttonVariants({ variant: "soft", className: "mt-5" })}>
          Tulis tujuanmu
        </Link>
      </Card>
    );
  }

  const atLimit = goals.length >= limit;
  const { resolutions, others } = groupByResolution(goals);

  return (
    <section aria-labelledby="goals-heading" className="mt-6">
      <SectionHead id="goals-heading" title="Tujuan" aside={`${goals.length} tujuan`} />
      {resolutions.map((group) => (
        <div key={group.year} className="mt-4">
          <h3 className="text-sm font-semibold text-text">Resolusi {group.year}</h3>
          <p className="mt-0.5 text-sm text-text-muted">
            {resolutionSummary(
              group.goals,
              group.goals.flatMap((goal) => movedDates[goal.id] ?? []),
            )}
          </p>
          <GoalRows goals={group.goals} />
        </div>
      ))}
      {others.length > 0 ? (
        resolutions.length > 0 ? (
          <div className="mt-4">
            <h3 className="text-sm font-semibold text-text">Tujuan lain</h3>
            <GoalRows goals={others} />
          </div>
        ) : (
          <GoalRows goals={others} />
        )
      ) : null}

      {atLimit ? (
        <p className="mt-3 text-sm text-text-muted">
          {plan === "premium" ? (
            `Premium memuat ${limit} tujuan aktif. Arsipkan satu dulu untuk menambah yang baru.`
          ) : (
            <>
              Paket gratis memuat {limit} tujuan aktif. Tujuan lebih banyak ada di Premium.{" "}
              <Link href="/settings/plan" className="font-semibold text-primary underline underline-offset-4">
                Lihat paket
              </Link>
            </>
          )}
        </p>
      ) : (
        <Link
          href="/habits/goals/new"
          className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
        >
          <Plus aria-hidden="true" size={18} strokeWidth={1.8} />
          Tujuan baru
        </Link>
      )}
    </section>
  );
}

function GoalRows({ goals }: { goals: GoalView[] }) {
  return (
    <ul>
      {goals.map((goal) => (
        <li key={goal.id} className="border-b border-rule">
          <Link
            href={`/habits/goals/${goal.id}`}
            className="flex items-center gap-3 py-3.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 text-base font-semibold text-text">{goal.title}</span>
                <span className="shrink-0 text-sm text-text-muted tabular-nums">{goal.percent}%</span>
              </span>
              <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-surface-muted">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${goal.percent}%` }} />
              </span>
              <span className="text-sm text-text-muted">{goalSubline(goal)}</span>
            </span>
            <ChevronRight aria-hidden="true" size={18} strokeWidth={1.8} className="shrink-0 text-text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** "35 hari bergerak, 2 langkah naik hari ini", or "Tercapai 3 Mei". */
function goalSubline(goal: GoalView): string {
  if (goal.achievedOn) {
    return `Tercapai ${formatDayMonth(goal.achievedOn)}`;
  }

  const moved = goal.movedDays === 0 ? "Belum ada hari bergerak" : `${goal.movedDays} hari bergerak`;

  return goal.raisedToday.length > 0 ? `${moved}, ${goal.raisedToday.length} langkah naik hari ini` : moved;
}
