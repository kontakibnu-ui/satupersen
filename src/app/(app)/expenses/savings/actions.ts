"use server";

import { z } from "zod";
import { todayKey } from "@/lib/dates";
import { isAllowedEntryDate } from "@/lib/expenses";
import { isAllowedTargetDate, savingsGoalSchema, savingsMoveSchema } from "@/lib/money-tools";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runToolAction, touched, type ToolActionResult } from "../tool-action";

/**
 * Target tabungan (PRD.md EXP-15). The goal itself is written with the user's
 * session. Money put in or taken out goes through database functions with the
 * service role, so what was set aside can never drop below zero.
 */

type GoalInput = { name: string; targetAmount: number; targetDate: string };

const TARGET_DATE = "Pilih tanggal target hari ini atau nanti, paling jauh 10 tahun lagi.";

export async function addSavingsGoal(input: GoalInput): Promise<ToolActionResult> {
  return runToolAction("adding a savings goal", savingsGoalSchema, input, async (fields, { supabase, userId, timeZone }) => {
    if (fields.targetDate && !isAllowedTargetDate(fields.targetDate, todayKey(timeZone))) {
      return { refused: TARGET_DATE };
    }

    const { error } = await supabase.from("savings_goals").insert({
      user_id: userId,
      name: fields.name,
      target_amount: fields.targetAmount,
      target_date: fields.targetDate,
    });

    return { error };
  });
}

export async function updateSavingsGoal(input: GoalInput & { id: string }): Promise<ToolActionResult> {
  return runToolAction(
    "updating a savings goal",
    savingsGoalSchema.extend({ id: z.uuid() }),
    input,
    async (fields, { supabase, userId, timeZone }) => {
      const { data: current } = await supabase
        .from("savings_goals")
        .select("target_date")
        .eq("id", fields.id)
        .eq("user_id", userId)
        .maybeSingle();

      // A day that has passed may stay as it was; a new one may not be in the past.
      if (
        fields.targetDate &&
        fields.targetDate !== current?.target_date &&
        !isAllowedTargetDate(fields.targetDate, todayKey(timeZone))
      ) {
        return { refused: TARGET_DATE };
      }

      return touched(
        await supabase
          .from("savings_goals")
          .update({ name: fields.name, target_amount: fields.targetAmount, target_date: fields.targetDate })
          .eq("id", fields.id)
          .eq("user_id", userId)
          .select("id"),
      );
    },
  );
}

export async function setSavingsGoalArchived(input: { id: string; archived: boolean }): Promise<ToolActionResult> {
  return runToolAction(
    "archiving a savings goal",
    z.object({ id: z.uuid(), archived: z.boolean() }),
    input,
    async (fields, { supabase, userId }) =>
      touched(
        await supabase
          .from("savings_goals")
          .update({ archived_at: fields.archived ? new Date().toISOString() : null })
          .eq("id", fields.id)
          .eq("user_id", userId)
          .select("id"),
      ),
  );
}

export async function deleteSavingsGoal(id: string): Promise<ToolActionResult> {
  return runToolAction("deleting a savings goal", z.uuid(), id, async (goal, { supabase, userId }) =>
    touched(await supabase.from("savings_goals").delete().eq("id", goal).eq("user_id", userId).select("id")),
  );
}

export async function addSavingsMove(input: {
  goalId: string;
  direction: "in" | "out";
  amount: number;
  date: string;
}): Promise<ToolActionResult> {
  return runToolAction("saving money", savingsMoveSchema, input, async (fields, { userId, timeZone }) => {
    if (!isAllowedEntryDate(fields.date, todayKey(timeZone))) {
      return { refused: "Pilih tanggal hari ini atau sebelumnya, paling jauh setahun ke belakang." };
    }

    const { error } = await createSupabaseAdminClient().rpc("add_savings_move", {
      p_user: userId,
      p_goal: fields.goalId,
      p_amount: fields.direction === "in" ? fields.amount : -fields.amount,
      p_date: fields.date,
    });

    return { error };
  });
}

export async function deleteSavingsMove(id: string): Promise<ToolActionResult> {
  return runToolAction("deleting a savings move", z.uuid(), id, async (move, { userId }) => {
    const { error } = await createSupabaseAdminClient().rpc("delete_savings_move", { p_user: userId, p_move: move });

    return { error };
  });
}
