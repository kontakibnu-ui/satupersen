"use server";

import { z } from "zod";
import { todayKey } from "@/lib/dates";
import { anchorFor, isAllowedNextDate, recurringSchema, type Frequency, type RecurringInput } from "@/lib/money-tools";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runToolAction, STALE, touched, type ToolActionResult } from "../tool-action";

/**
 * Transaksi rutin (PRD.md EXP-16). The rule is written with the user's session;
 * the entries it makes are written by one database function, the same one the
 * tick runs every 15 minutes. It also runs here for this user, so a rule that
 * starts today shows up in the cash book at once.
 */

const NEXT_DATE = "Pilih tanggal hari ini atau nanti.";

async function writeDueEntries(userId: string): Promise<void> {
  const { error } = await createSupabaseAdminClient().rpc("run_recurring_entries", {
    p_now: new Date().toISOString(),
    p_user: userId,
  });

  // The rule is saved; the tick picks up what is due within 15 minutes.
  if (error) {
    console.error("writing due recurring entries failed", { userId, code: error.code });
  }
}

export async function addRecurring(input: RecurringInput): Promise<ToolActionResult> {
  return runToolAction("adding a recurring entry", recurringSchema, input, async (fields, { supabase, userId, timeZone }) => {
    if (!isAllowedNextDate(fields.nextDate, todayKey(timeZone))) {
      return { refused: NEXT_DATE };
    }

    const { error } = await supabase.from("recurring_rules").insert({
      user_id: userId,
      type: fields.type,
      amount: fields.amount,
      category: fields.category,
      note: fields.note,
      wallet_id: fields.walletId,
      frequency: fields.frequency,
      anchor_day: anchorFor(fields.frequency, fields.nextDate),
      next_date: fields.nextDate,
      ends_on: fields.endsOn,
    });

    if (!error) {
      await writeDueEntries(userId);
    }

    return { error };
  });
}

/** Everything but the type, which like any entry's stays (EXP-5). Entries already written stay too. */
export async function updateRecurring(input: RecurringInput & { id: string }): Promise<ToolActionResult> {
  const id = z.uuid().safeParse(input.id);

  return runToolAction("updating a recurring entry", recurringSchema, input, async (fields, { supabase, userId, timeZone }) => {
    if (!id.success) {
      return { refused: STALE };
    }

    const { data: current, error: readError } = await supabase
      .from("recurring_rules")
      .select("type, frequency, anchor_day, next_date, paused_at")
      .eq("id", id.data)
      .eq("user_id", userId)
      .maybeSingle();

    if (readError) {
      return { error: readError };
    }

    if (!current || current.type !== fields.type) {
      return { refused: STALE };
    }

    if (!isAllowedNextDate(fields.nextDate, todayKey(timeZone))) {
      return { refused: NEXT_DATE };
    }

    const outcome = touched(
      await supabase
        .from("recurring_rules")
        .update({
          amount: fields.amount,
          category: fields.category,
          note: fields.note,
          wallet_id: fields.walletId,
          frequency: fields.frequency,
          anchor_day: anchorFor(fields.frequency, fields.nextDate, {
            frequency: current.frequency as Frequency,
            nextDate: current.next_date as string,
            anchorDay: current.anchor_day as number,
          }),
          next_date: fields.nextDate,
          ends_on: fields.endsOn,
          // Saving a paused rule starts it again; the form's button says so.
          paused_at: null,
        })
        .eq("id", id.data)
        .eq("user_id", userId)
        .select("id"),
    );

    if ("error" in outcome && !outcome.error) {
      await writeDueEntries(userId);
    }

    return outcome;
  });
}

export async function pauseRecurring(id: string): Promise<ToolActionResult> {
  return runToolAction("pausing a recurring entry", z.uuid(), id, async (rule, { supabase, userId }) =>
    touched(
      await supabase
        .from("recurring_rules")
        .update({ paused_at: new Date().toISOString() })
        .eq("id", rule)
        .eq("user_id", userId)
        .select("id"),
    ),
  );
}

export async function deleteRecurring(id: string): Promise<ToolActionResult> {
  return runToolAction("deleting a recurring entry", z.uuid(), id, async (rule, { supabase, userId }) =>
    touched(await supabase.from("recurring_rules").delete().eq("id", rule).eq("user_id", userId).select("id")),
  );
}
