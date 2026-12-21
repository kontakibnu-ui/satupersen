"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { todayKey } from "@/lib/dates";
import {
  debtCreateSchema,
  debtUpdateSchema,
  DUE_BEFORE_DATE,
  MAX_OPEN_DEBTS,
  paymentSchema,
  type DebtCreateInput,
  type DebtUpdateInput,
  type PaymentInput,
} from "@/lib/debts";
import { isAllowedEntryDate } from "@/lib/expenses";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Hutang & piutang (PRD.md EXP-11). Every action reads the user and the plan on
 * the server and checks the input, then calls one database function with the
 * service role, because users may only read these tables
 * (supabase/migrations/20261205000000_debts.sql). The function checks the owner
 * again and writes the debt, its payments, and their cash book rows together.
 * Names and notes are never logged.
 */

export type DebtActionResult = { ok: true } | { ok: false; message: string };

const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";
const GENERIC_FAILURE = "Belum berhasil disimpan. Coba lagi sebentar lagi.";
const PREMIUM_ONLY = "Mencatat hutang & piutang baru ada di Premium.";
const STALE = "Catatan ini sudah berubah atau dihapus. Muat ulang halaman ini dulu.";
const DATE_NOT_ALLOWED =
  "Tanggalnya tidak bisa dipakai. Pilih hari ini atau sebelumnya, paling jauh setahun ke belakang.";

/** The message for an error raised by the debt functions, or null for an unexpected one. */
function knownFailure(error: { message?: string }): string | null {
  const text = error.message ?? "";
  const messages: [string, string][] = [
    ["debt_premium_only", PREMIUM_ONLY],
    ["debt_limit_reached", `Paling banyak ${MAX_OPEN_DEBTS} hutang dan piutang yang belum lunas. Lunasi atau hapus yang lama dulu.`],
    ["debt_below_paid", "Nominal tidak bisa di bawah yang sudah dibayar."],
    ["debt_due_before_date", DUE_BEFORE_DATE],
    ["debt_payment_too_much", "Nominalnya lebih dari sisa. Muat ulang halaman ini dulu, mungkin ada pembayaran baru."],
    ["debt_payment_before_date", "Tanggal bayar tidak bisa sebelum tanggal pinjam."],
    ["debt_payment_missing", STALE],
    ["debt_missing", STALE],
  ];

  return messages.find(([code]) => text.includes(code))?.[1] ?? null;
}

function failure(error: { message?: string }, userId: string, what: string): { ok: false; message: string } {
  const known = knownFailure(error);

  if (!known) {
    console.error(`${what} failed`, { userId });
  }

  return { ok: false, message: known ?? GENERIC_FAILURE };
}

function refresh(): void {
  // Uang, its Analisa, the list, and every debt's page read these rows.
  revalidatePath("/expenses", "layout");
}

/** EXP-11: a new debt or loan, with its cash book row unless the user turned that off. Premium only. */
export async function createDebt(input: DebtCreateInput): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  const parsed = debtCreateSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  // A quick answer; the database function refuses a free account as well.
  if (context.plan !== "premium") {
    return { ok: false, message: PREMIUM_ONLY };
  }

  const { direction, personName, amount, date, dueDate, note, record, walletId } = parsed.data;

  if (!isAllowedEntryDate(date, todayKey(context.timeZone))) {
    return { ok: false, message: DATE_NOT_ALLOWED };
  }

  const { data, error } = await createSupabaseAdminClient().rpc("create_debt", {
    p_user: context.userId,
    p_direction: direction,
    p_person: personName,
    p_amount: amount,
    p_date: date,
    p_due: dueDate,
    p_note: note,
    p_record: record,
    p_wallet: record ? walletId : null,
  });

  if (error || typeof data !== "string") {
    return error ? failure(error, context.userId, "creating a debt") : { ok: false, message: GENERIC_FAILURE };
  }

  refresh();
  return { ok: true, id: data };
}

/** EXP-11: name, amount, due day, and note. The direction and the day stay. */
export async function updateDebt(input: DebtUpdateInput): Promise<DebtActionResult> {
  const parsed = debtUpdateSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { id, personName, amount, dueDate, note } = parsed.data;
  const { error } = await createSupabaseAdminClient().rpc("update_debt", {
    p_user: context.userId,
    p_debt: id,
    p_person: personName,
    p_amount: amount,
    p_due: dueDate,
    p_note: note,
  });

  if (error) {
    return failure(error, context.userId, "updating a debt");
  }

  refresh();
  return { ok: true };
}

const idSchema = z.uuid();

/** EXP-11: the debt, its payments, and every cash book row they wrote go together. */
export async function deleteDebt(id: string): Promise<DebtActionResult> {
  const parsedId = idSchema.safeParse(id);

  if (!parsedId.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { error } = await createSupabaseAdminClient().rpc("delete_debt", {
    p_user: context.userId,
    p_debt: parsedId.data,
  });

  if (error) {
    return failure(error, context.userId, "deleting a debt");
  }

  refresh();
  return { ok: true };
}

/**
 * EXP-11: one payment, at most what is left, dated like any entry (EXP-8) and
 * not before the loan. Allowed after premium ended, so an open debt can still be
 * paid off (SUB-3). `settled` says whether nothing is left now.
 */
export async function addPayment(input: PaymentInput): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = paymentSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { debtId, amount, date, record, walletId } = parsed.data;

  if (!isAllowedEntryDate(date, todayKey(context.timeZone))) {
    return { ok: false, message: DATE_NOT_ALLOWED };
  }

  const { error } = await createSupabaseAdminClient().rpc("add_debt_payment", {
    p_user: context.userId,
    p_debt: debtId,
    p_amount: amount,
    p_date: date,
    p_record: record,
    p_wallet: record ? walletId : null,
  });

  if (error) {
    return failure(error, context.userId, "adding a debt payment");
  }

  refresh();
  return { ok: true };
}

/** EXP-11: removes one payment and its cash book row; what is left rises again. */
export async function deletePayment(id: string): Promise<DebtActionResult> {
  const parsedId = idSchema.safeParse(id);

  if (!parsedId.success) {
    return { ok: false, message: GENERIC_FAILURE };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const { error } = await createSupabaseAdminClient().rpc("delete_debt_payment", {
    p_user: context.userId,
    p_payment: parsedId.data,
  });

  if (error) {
    return failure(error, context.userId, "deleting a debt payment");
  }

  refresh();
  return { ok: true };
}
