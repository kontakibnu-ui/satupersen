import type { SupabaseClient } from "@supabase/supabase-js";
import type { DebtDirection, DebtPayment, DebtSummary } from "@/lib/debts";
import { fetchAllRows } from "@/lib/paging";

/**
 * Reading Hutang & piutang (PRD.md EXP-11) for the screens. Every query filters
 * by `userId` itself, so the caller may hold the user's session (row level
 * security applies too) or the service role.
 */

export type PaymentRecord = DebtPayment & { id: string; expenseId: string | null; createdAt: string };

export type DebtRecord = Omit<DebtSummary, "payments"> & {
  note: string | null;
  settledOn: string | null;
  /** The loan's own cash book row, or null when it was not recorded. */
  expenseId: string | null;
  payments: PaymentRecord[];
};

type DebtRow = {
  id: string;
  direction: DebtDirection;
  person_name: string;
  amount: number;
  date: string;
  due_date: string | null;
  note: string | null;
  settled_on: string | null;
  expense_id: string | null;
  created_at: string;
};

type PaymentRow = {
  id: string;
  debt_id: string;
  date: string;
  amount: number;
  expense_id: string | null;
  created_at: string;
};

const DEBT_COLUMNS = "id, direction, person_name, amount, date, due_date, note, settled_on, expense_id, created_at";
const PAYMENT_COLUMNS = "id, debt_id, date, amount, expense_id, created_at";

/**
 * The user's debts with their payments, newest payment first. `openOnly` keeps
 * the ones not settled; `id` reads one debt. Throws when the database cannot be
 * read, so the screen shows its error state.
 */
export async function loadDebts(
  reader: SupabaseClient,
  userId: string,
  options: { openOnly?: boolean; id?: string } = {},
): Promise<DebtRecord[]> {
  const debts = await fetchAllRows<DebtRow>((from, to) => {
    let query = reader.from("debts").select(DEBT_COLUMNS).eq("user_id", userId);

    if (options.openOnly) {
      query = query.is("settled_on", null);
    }

    if (options.id) {
      query = query.eq("id", options.id);
    }

    return query.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to);
  }, "Hutang & piutang tidak bisa dibaca");

  if (debts.length === 0) {
    return [];
  }

  // Open debts are at most a few hundred, so their ids fit one filter; the
  // whole list reads every payment of the user instead.
  const payments = await fetchAllRows<PaymentRow>((from, to) => {
    let query = reader.from("debt_payments").select(PAYMENT_COLUMNS).eq("user_id", userId);

    if (options.id) {
      query = query.eq("debt_id", options.id);
    } else if (options.openOnly) {
      query = query.in(
        "debt_id",
        debts.map((debt) => debt.id),
      );
    }

    return query
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
  }, "Pembayaran hutang tidak bisa dibaca");

  const byDebt = new Map<string, PaymentRecord[]>();

  for (const row of payments) {
    const list = byDebt.get(row.debt_id) ?? [];
    list.push({ id: row.id, date: row.date, amount: row.amount, expenseId: row.expense_id, createdAt: row.created_at });
    byDebt.set(row.debt_id, list);
  }

  return debts.map((row) => ({
    id: row.id,
    direction: row.direction,
    personName: row.person_name,
    amount: row.amount,
    date: row.date,
    dueDate: row.due_date,
    note: row.note,
    settledOn: row.settled_on,
    expenseId: row.expense_id,
    createdAt: row.created_at,
    payments: byDebt.get(row.id) ?? [],
  }));
}

/** Whether the user has ever recorded a debt, for the card on Uang when nothing is open. */
export async function hasAnyDebt(reader: SupabaseClient, userId: string): Promise<boolean> {
  const { count, error } = await reader
    .from("debts")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);

  if (error) {
    throw new Error("Hutang & piutang tidak bisa dibaca");
  }

  return (count ?? 0) > 0;
}

export type LoanLink = { debtId: string; personName: string };

/**
 * For the cash book rows a debt wrote (DESIGN.md §18.1): the debt each one
 * belongs to and the person's name, which the row itself never holds.
 */
export async function loadLoanLinks(
  reader: SupabaseClient,
  userId: string,
  expenseIds: readonly string[],
): Promise<Map<string, LoanLink>> {
  const links = new Map<string, LoanLink>();

  if (expenseIds.length === 0) {
    return links;
  }

  const ids = [...expenseIds];
  const [loans, payments] = await Promise.all([
    reader.from("debts").select("id, person_name, expense_id").eq("user_id", userId).in("expense_id", ids),
    reader.from("debt_payments").select("debt_id, expense_id").eq("user_id", userId).in("expense_id", ids),
  ]);

  if (loans.error || payments.error) {
    throw new Error("Hutang & piutang tidak bisa dibaca");
  }

  const names = new Map<string, string>();

  for (const loan of (loans.data ?? []) as { id: string; person_name: string; expense_id: string }[]) {
    names.set(loan.id, loan.person_name);
    links.set(loan.expense_id, { debtId: loan.id, personName: loan.person_name });
  }

  const paymentRows = (payments.data ?? []) as { debt_id: string; expense_id: string }[];
  const missing = [...new Set(paymentRows.map((row) => row.debt_id).filter((id) => !names.has(id)))];

  if (missing.length > 0) {
    const { data, error } = await reader.from("debts").select("id, person_name").eq("user_id", userId).in("id", missing);

    if (error) {
      throw new Error("Hutang & piutang tidak bisa dibaca");
    }

    for (const debt of (data ?? []) as { id: string; person_name: string }[]) {
      names.set(debt.id, debt.person_name);
    }
  }

  for (const row of paymentRows) {
    const personName = names.get(row.debt_id);

    if (personName) {
      links.set(row.expense_id, { debtId: row.debt_id, personName });
    }
  }

  return links;
}
