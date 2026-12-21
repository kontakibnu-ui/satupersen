"use server";

import { z } from "zod";
import { todayKey } from "@/lib/dates";
import { isAllowedEntryDate, MAX_AMOUNT } from "@/lib/expenses";
import { openingFor, transferSchema, walletSchema } from "@/lib/money-tools";
import { loadWallets } from "@/lib/money-tools-data";
import { runToolAction, STALE, touched, type ToolActionResult } from "../tool-action";

/**
 * Dompet (PRD.md EXP-12). Written with the user's own session: row level
 * security keeps users apart, and the database counts the plan's slots.
 */

const DATE_NOT_ALLOWED = "Pilih tanggal hari ini atau sebelumnya, paling jauh setahun ke belakang.";

export async function addWallet(input: { name: string; balance: number }): Promise<ToolActionResult> {
  return runToolAction("adding a wallet", walletSchema, input, async (fields, { supabase, userId }) => {
    const { error } = await supabase
      .from("wallets")
      .insert({ user_id: userId, name: fields.name, opening_balance: fields.balance });

    return { error };
  });
}

/** The user says what is in the wallet now; the entries already recorded in it stay as they are. */
export async function updateWallet(input: { id: string; name: string; balance: number }): Promise<ToolActionResult> {
  return runToolAction(
    "updating a wallet",
    walletSchema.extend({ id: z.uuid() }),
    input,
    async (fields, { supabase, userId }) => {
      const wallet = (await loadWallets(supabase, userId)).find((entry) => entry.id === fields.id);

      if (!wallet) {
        return { refused: STALE };
      }

      const opening = openingFor(fields.balance, wallet);

      if (Math.abs(opening) > MAX_AMOUNT) {
        return { refused: "Nominalnya terlalu besar." };
      }

      return touched(
        await supabase
          .from("wallets")
          .update({ name: fields.name, opening_balance: opening })
          .eq("id", fields.id)
          .eq("user_id", userId)
          .select("id"),
      );
    },
  );
}

export async function setWalletArchived(input: { id: string; archived: boolean }): Promise<ToolActionResult> {
  return runToolAction(
    "archiving a wallet",
    z.object({ id: z.uuid(), archived: z.boolean() }),
    input,
    async (fields, { supabase, userId }) =>
      touched(
        await supabase
          .from("wallets")
          .update({ archived_at: fields.archived ? new Date().toISOString() : null })
          .eq("id", fields.id)
          .eq("user_id", userId)
          .select("id"),
      ),
  );
}

export async function moveMoney(input: {
  from: string;
  to: string;
  amount: number;
  date: string;
}): Promise<ToolActionResult> {
  return runToolAction("moving money", transferSchema, input, async (fields, { supabase, userId, timeZone }) => {
    if (!isAllowedEntryDate(fields.date, todayKey(timeZone))) {
      return { refused: DATE_NOT_ALLOWED };
    }

    const { error } = await supabase.from("wallet_transfers").insert({
      user_id: userId,
      from_wallet: fields.from,
      to_wallet: fields.to,
      amount: fields.amount,
      date: fields.date,
    });

    return { error };
  });
}

export async function deleteTransfer(id: string): Promise<ToolActionResult> {
  return runToolAction("deleting a transfer", z.uuid(), id, async (transfer, { supabase, userId }) =>
    touched(await supabase.from("wallet_transfers").delete().eq("id", transfer).eq("user_id", userId).select("id")),
  );
}
