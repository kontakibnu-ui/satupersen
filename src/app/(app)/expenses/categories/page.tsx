import type { Metadata } from "next";
import { formatMonthLabel, startOfMonthKey } from "@/lib/dates";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from "@/lib/expenses";
import { loadMonthExpenses } from "@/lib/money";
import { loadCategoryBudgets, loadCustomCategories } from "@/lib/money-tools-data";
import { LimitNote, loadToolPage, ToolHeader } from "../tool-page";
import { CategoryBoard, type CategoryRow } from "./category-board";

export const metadata: Metadata = {
  title: "Kategori & budget · MyProgres",
};

/**
 * Kategori & budget (PRD.md EXP-13, EXP-14, DESIGN.md §24.5): what went out per
 * category this month against its budget, and the user's own categories. A free
 * account sees its spending; categories and budgets of its own are premium. A
 * budget set earlier is not sent to an account that is free now (SUB-1, like
 * EXP-4).
 */
export default async function CategoriesPage() {
  const { supabase, userId, today, isPremium } = await loadToolPage();
  const monthStart = startOfMonthKey(today);
  const [entries, custom, budgets] = await Promise.all([
    loadMonthExpenses(supabase, userId, monthStart),
    loadCustomCategories(supabase, userId),
    isPremium ? loadCategoryBudgets(supabase, userId, monthStart) : Promise.resolve(new Map<string, number>()),
  ]);

  const sums = new Map<string, number>();

  for (const entry of entries) {
    const key = `${entry.type}:${entry.category}`;
    sums.set(key, (sums.get(key) ?? 0) + entry.amount);
  }

  const rowsOf = (type: "expense" | "income"): CategoryRow[] => [
    ...(type === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((category) => ({
      id: null,
      type,
      value: category.value as string,
      name: category.label as string,
      amount: sums.get(`${type}:${category.value}`) ?? 0,
      budget: type === "expense" ? (budgets.get(category.value) ?? null) : null,
    })),
    ...custom
      .filter((category) => category.type === type && !category.archived)
      .map((category) => ({
        id: category.id,
        type,
        value: category.value,
        name: category.name,
        amount: sums.get(`${type}:${category.value}`) ?? 0,
        budget: type === "expense" ? (budgets.get(category.value) ?? null) : null,
      })),
  ];

  return (
    <main className="py-6 md:py-10">
      <ToolHeader title="Kategori & budget" description={formatMonthLabel(monthStart)} />
      <CategoryBoard
        isPremium={isPremium}
        expense={rowsOf("expense")}
        income={rowsOf("income")}
        archived={custom
          .filter((category) => category.archived)
          .map((category) => ({
            id: category.id,
            type: category.type,
            value: category.value,
            name: category.name,
            amount: 0,
            budget: null,
          }))}
        premiumNote={
          isPremium ? null : <LimitNote>Kategori sendiri dan budget per kategori ada di Premium.</LimitNote>
        }
      />
    </main>
  );
}
