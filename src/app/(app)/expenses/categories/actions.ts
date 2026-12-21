"use server";

import { z } from "zod";
import { startOfMonthKey, todayKey } from "@/lib/dates";
import { CUSTOM_CATEGORY_PREFIX, isCustomCategory } from "@/lib/expenses";
import { categoryBudgetSchema, categorySchema } from "@/lib/money-tools";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runToolAction, STALE, touched, type ToolActionResult } from "../tool-action";

/**
 * Kategori sendiri and budget per kategori (PRD.md EXP-13, EXP-14), both
 * premium. A category is written with the user's session and the database checks
 * the plan; a budget, like the monthly one, is written with the service role
 * after the plan is checked here.
 */

const PREMIUM_ONLY = "Budget per kategori ada di Premium.";

export async function addCategory(input: { type: string; name: string }): Promise<ToolActionResult> {
  return runToolAction("adding a category", categorySchema, input, async (fields, { supabase, userId }) => {
    const { error } = await supabase
      .from("money_categories")
      .insert({ user_id: userId, type: fields.type, name: fields.name });

    return { error };
  });
}

export async function renameCategory(input: { id: string; name: string }): Promise<ToolActionResult> {
  return runToolAction(
    "renaming a category",
    categorySchema.pick({ name: true }).extend({ id: z.uuid() }),
    input,
    async (fields, { supabase, userId }) =>
      touched(
        await supabase
          .from("money_categories")
          .update({ name: fields.name })
          .eq("id", fields.id)
          .eq("user_id", userId)
          .select("id"),
      ),
  );
}

export async function setCategoryArchived(input: { id: string; archived: boolean }): Promise<ToolActionResult> {
  return runToolAction(
    "archiving a category",
    z.object({ id: z.uuid(), archived: z.boolean() }),
    input,
    async (fields, { supabase, userId }) =>
      touched(
        await supabase
          .from("money_categories")
          .update({ archived_at: fields.archived ? new Date().toISOString() : null })
          .eq("id", fields.id)
          .eq("user_id", userId)
          .select("id"),
      ),
  );
}

/** Sets the budget of one category from this month on, or takes it away. */
export async function setCategoryBudget(input: { category: string; amount: number | null }): Promise<ToolActionResult> {
  return runToolAction("setting a category budget", categoryBudgetSchema, input, async (fields, context) => {
    const { supabase, userId, plan, timeZone } = context;

    if (plan !== "premium") {
      return { refused: PREMIUM_ONLY };
    }

    if (isCustomCategory(fields.category)) {
      const { data, error } = await supabase
        .from("money_categories")
        .select("id")
        .eq("id", fields.category.slice(CUSTOM_CATEGORY_PREFIX.length))
        .eq("user_id", userId)
        .eq("type", "expense")
        .maybeSingle();

      if (error) {
        return { error };
      }

      if (!data) {
        return { refused: STALE };
      }
    }

    const budgets = createSupabaseAdminClient().from("category_budgets");
    const { error } =
      fields.amount === null
        ? await budgets.delete().eq("user_id", userId).eq("category", fields.category)
        : await budgets.upsert(
            {
              user_id: userId,
              month: startOfMonthKey(todayKey(timeZone)),
              category: fields.category,
              amount: fields.amount,
            },
            { onConflict: "user_id,category,month" },
          );

    return { error };
  });
}
