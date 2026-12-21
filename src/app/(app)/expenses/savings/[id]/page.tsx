import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ScribbleUnderline } from "@/components/notebook";
import { formatShortDay } from "@/lib/dates";
import { formatRupiah } from "@/lib/format";
import { savingsLine, savingsPercent } from "@/lib/money-tools";
import { loadSavingsGoals } from "@/lib/money-tools-data";
import { z } from "@/lib/zod";
import { loadToolPage, ToolHeader } from "../../tool-page";
import { GoalActions } from "./goal-actions";

export const metadata: Metadata = {
  title: "Target tabungan · MyProgres",
};

/**
 * One savings goal (PRD.md EXP-15, DESIGN.md §24.3): what is set aside is the
 * focus, then its history. Read with the user's session, so another user's goal
 * is simply not found.
 */
export default async function SavingsGoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (!z.uuid().safeParse(id).success) {
    notFound();
  }

  const { supabase, userId, today } = await loadToolPage();
  const [goal] = await loadSavingsGoals(supabase, userId, id);

  if (!goal) {
    notFound();
  }

  const percent = savingsPercent(goal.saved, goal.target);

  return (
    <main className="py-6 md:py-10">
      <ToolHeader title={goal.name} backHref="/expenses/savings" backLabel="Target tabungan" />

      <section aria-label="Terkumpul" className="mt-6">
        <p className="font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.02em] text-primary tabular-nums">
          <ScribbleUnderline>{formatRupiah(goal.saved)}</ScribbleUnderline>
        </p>
        <p className="mt-3 text-sm text-text-muted">terkumpul, dari {formatRupiah(goal.target)}</p>
        <span
          role="img"
          aria-label={`Terkumpul ${percent} persen`}
          className="mt-3 block h-1.5 overflow-hidden rounded-full bg-surface-muted"
        >
          <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </span>
        <p className="mt-3 text-base text-text">
          {goal.archived
            ? "Target ini diarsipkan."
            : savingsLine(goal.saved, goal.target, goal.targetDate, today)}
        </p>
      </section>

      <GoalActions
        goal={{ id: goal.id, name: goal.name, target: goal.target, targetDate: goal.targetDate }}
        archived={goal.archived}
        saved={goal.saved}
        today={today}
        moves={goal.moves.map((move) => ({ id: move.id, line: formatShortDay(move.date), amount: move.amount }))}
      />
    </main>
  );
}
