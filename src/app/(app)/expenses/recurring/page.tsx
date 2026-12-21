import type { Metadata } from "next";
import { limitReached, PLAN_LIMITS } from "@/config/plans";
import { categoryLabel } from "@/lib/expenses";
import { recurringLine } from "@/lib/money-tools";
import { categoryNames, loadCustomCategories, loadRecurringRules, loadWallets } from "@/lib/money-tools-data";
import { LimitNote, loadToolPage, ToolHeader } from "../tool-page";
import { RecurringBoard } from "./recurring-board";

export const metadata: Metadata = {
  title: "Transaksi rutin · MyProgres",
};

/** Transaksi rutin (PRD.md EXP-16, DESIGN.md §24.4): what writes itself into the cash book, and when. */
export default async function RecurringPage() {
  const { supabase, userId, today, isPremium } = await loadToolPage();
  const [rules, wallets, categories] = await Promise.all([
    loadRecurringRules(supabase, userId),
    loadWallets(supabase, userId),
    loadCustomCategories(supabase, userId),
  ]);
  const names = categoryNames(categories);
  const limit = PLAN_LIMITS[isPremium ? "premium" : "free"].recurringRules;
  const full = limitReached(limit, rules.filter((rule) => !rule.paused).length);

  return (
    <main className="py-6 md:py-10">
      <ToolHeader title="Transaksi rutin" />
      <RecurringBoard
        today={today}
        canAdd={!full}
        rules={rules.map((rule) => ({
          ...rule,
          title: rule.note ?? categoryLabel(rule.category, rule.type, names),
          line: recurringLine(rule),
        }))}
        wallets={wallets.map(({ id, name, archived }) => ({ id, name, archived }))}
        customCategories={isPremium ? categories.filter((category) => !category.archived) : []}
        names={names}
        limitNote={full ? <LimitNote>Paket gratis sampai {limit} transaksi rutin yang berjalan.</LimitNote> : null}
      />
    </main>
  );
}
