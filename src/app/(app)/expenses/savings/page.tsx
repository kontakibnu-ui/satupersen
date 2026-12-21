import { PiggyBank } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BinderSheet, SectionHead } from "@/components/notebook";
import { Card, IconBadge } from "@/components/ui/card";
import { limitReached, PLAN_LIMITS } from "@/config/plans";
import { formatRupiah } from "@/lib/format";
import { savingsLine, savingsPercent } from "@/lib/money-tools";
import { loadSavingsGoals, type SavingsGoal } from "@/lib/money-tools-data";
import { LimitNote, loadToolPage, ToolHeader } from "../tool-page";
import { AddGoalButton } from "./savings-forms";

export const metadata: Metadata = {
  title: "Target tabungan · MyProgres",
};

/** Target tabungan (PRD.md EXP-15, DESIGN.md §24.3): what the user is saving for and how far each one is. */
export default async function SavingsPage() {
  const { supabase, userId, today, isPremium } = await loadToolPage();
  const goals = await loadSavingsGoals(supabase, userId);
  const active = goals.filter((goal) => !goal.archived);
  const archived = goals.filter((goal) => goal.archived);
  const limit = PLAN_LIMITS[isPremium ? "premium" : "free"].activeSavingsGoals;
  const full = limitReached(limit, active.length);

  const row = (goal: SavingsGoal) => {
    const percent = savingsPercent(goal.saved, goal.target);

    return (
      <li key={goal.id} className="border-b border-rule last:border-b-0">
        <Link
          href={`/expenses/savings/${goal.id}`}
          className="block py-3.5 text-text transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-base font-semibold">{goal.name}</span>
            <span className="shrink-0 text-base tabular-nums">{percent}%</span>
          </span>
          <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
          </span>
          <span className="mt-2 block text-sm text-text-muted tabular-nums">
            {formatRupiah(goal.saved)} dari {formatRupiah(goal.target)}
          </span>
          {goal.archived ? null : (
            <span className="block text-sm text-text-muted">
              {savingsLine(goal.saved, goal.target, goal.targetDate, today)}
            </span>
          )}
        </Link>
      </li>
    );
  };

  return (
    <main className="py-6 md:py-10">
      <ToolHeader title="Target tabungan" />

      {goals.length === 0 ? (
        <Card as="div" className="mt-6 flex flex-col items-center py-10 text-center">
          <IconBadge icon={PiggyBank} size="lg" />
          <h2 className="mt-4 text-base font-bold text-text">Belum ada target</h2>
          <p className="mt-1 mb-5 max-w-sm text-base text-text-muted">
            Tulis barang atau rencana yang mau kamu capai, lalu sisihkan sedikit demi sedikit.
          </p>
          <AddGoalButton today={today} />
        </Card>
      ) : (
        <>
          <BinderSheet as="div" className="mt-6">
            {active.length > 0 ? (
              <section aria-label="Sedang dikumpulkan">
                <SectionHead title="Sedang dikumpulkan" aside={active.length} />
                <ul>{active.map(row)}</ul>
              </section>
            ) : null}
            {archived.length > 0 ? (
              <section aria-label="Diarsipkan" className={active.length > 0 ? "mt-[22px]" : undefined}>
                <SectionHead title="Diarsipkan" aside={archived.length} />
                <ul>{archived.map(row)}</ul>
              </section>
            ) : null}
          </BinderSheet>
          {full ? (
            <LimitNote>Paket gratis sampai {limit} target yang berjalan.</LimitNote>
          ) : (
            <AddGoalButton today={today} className="mt-2 w-full" />
          )}
        </>
      )}
    </main>
  );
}
