import type { SupabaseClient } from "@supabase/supabase-js";
import { startOfMonthKey, type DateKey } from "@/lib/dates";
import { customCategoryValue, type CategoryNames, type EntryType } from "@/lib/expenses";
import { budgetsInForce, type CategoryBudgetRow, type Frequency } from "@/lib/money-tools";
import { fetchAllRows } from "@/lib/paging";

/**
 * Reading Dompet, kategori sendiri, budget per kategori, target tabungan, and
 * transaksi rutin (PRD.md EXP-12 to EXP-16) for the screens. Every query filters
 * by `userId` itself, on top of row level security. A failed read throws, so the
 * screen shows its error state instead of an empty one.
 */

export type Wallet = { id: string; name: string; opening: number; balance: number; archived: boolean };

/** Every wallet with what it holds now, oldest first. Needs the user's own session for the balances. */
export async function loadWallets(supabase: SupabaseClient, userId: string): Promise<Wallet[]> {
  const [wallets, balances] = await Promise.all([
    supabase
      .from("wallets")
      .select("id, name, opening_balance, archived_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase.rpc("wallet_balances"),
  ]);

  if (wallets.error || balances.error) {
    throw new Error("Dompet tidak bisa dibaca");
  }

  const held = new Map(
    ((balances.data ?? []) as { wallet_id: string; balance: number }[]).map((row) => [row.wallet_id, Number(row.balance)]),
  );

  return (wallets.data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    opening: row.opening_balance as number,
    balance: held.get(row.id as string) ?? (row.opening_balance as number),
    archived: row.archived_at !== null,
  }));
}

/** Names only, for a form's "Dompet" choice; the balances stay out of it. */
export async function loadActiveWallets(supabase: SupabaseClient, userId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase
    .from("wallets")
    .select("id, name")
    .eq("user_id", userId)
    .is("archived_at", null)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    throw new Error("Dompet tidak bisa dibaca");
  }

  return (data ?? []) as { id: string; name: string }[];
}

/** The wallet of the entry written last, so the form starts on the one in use (EXP-12). */
export async function loadLastWallet(supabase: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("expenses")
    .select("wallet_id")
    .eq("user_id", userId)
    .is("recurring_id", null)
    .not("wallet_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error("Dompet tidak bisa dibaca");
  }

  return (data?.wallet_id as string | undefined) ?? null;
}

export type Transfer = { id: string; from: string; to: string; amount: number; date: DateKey };

/** The latest moves between wallets, newest first. */
export async function loadTransfers(supabase: SupabaseClient, userId: string, limit: number): Promise<Transfer[]> {
  const { data, error } = await supabase
    .from("wallet_transfers")
    .select("id, from_wallet, to_wallet, amount, date")
    .eq("user_id", userId)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error("Pindahan uang tidak bisa dibaca");
  }

  return (data ?? []).map((row) => ({
    id: row.id as string,
    from: row.from_wallet as string,
    to: row.to_wallet as string,
    amount: row.amount as number,
    date: row.date as string,
  }));
}

export type CustomCategory = {
  id: string;
  /** What `expenses.category` holds for it. */
  value: string;
  type: EntryType;
  name: string;
  archived: boolean;
};

/** The user's own categories, archived ones too, because old entries still carry them. */
export async function loadCustomCategories(supabase: SupabaseClient, userId: string): Promise<CustomCategory[]> {
  const rows = await fetchAllRows<{ id: string; type: EntryType; name: string; archived_at: string | null }>(
    (from, to) =>
      supabase
        .from("money_categories")
        .select("id, type, name, archived_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    "Kategori tidak bisa dibaca",
  );

  return rows.map((row) => ({
    id: row.id,
    value: customCategoryValue(row.id),
    type: row.type,
    name: row.name,
    archived: row.archived_at !== null,
  }));
}

export function categoryNames(categories: readonly CustomCategory[]): CategoryNames {
  return Object.fromEntries(categories.map((category) => [category.value, category.name]));
}

/** The budget in force per category in the month that holds `anyDayInMonth` (EXP-14). */
export async function loadCategoryBudgets(
  supabase: SupabaseClient,
  userId: string,
  anyDayInMonth: DateKey,
): Promise<Map<string, number>> {
  const monthStart = startOfMonthKey(anyDayInMonth);
  const rows = await fetchAllRows<CategoryBudgetRow>(
    (from, to) =>
      supabase
        .from("category_budgets")
        .select("category, month, amount")
        .eq("user_id", userId)
        .lte("month", monthStart)
        .order("month", { ascending: true })
        .order("category", { ascending: true })
        .range(from, to),
    "Budget kategori tidak bisa dibaca",
  );

  return budgetsInForce(rows, monthStart);
}

export type SavingsMove = { id: string; date: DateKey; amount: number };

export type SavingsGoal = {
  id: string;
  name: string;
  target: number;
  targetDate: DateKey | null;
  archived: boolean;
  saved: number;
  /** Newest first. */
  moves: SavingsMove[];
};

/** The user's savings goals with their moves, oldest goal first; `id` reads one. */
export async function loadSavingsGoals(supabase: SupabaseClient, userId: string, id?: string): Promise<SavingsGoal[]> {
  const goals = await fetchAllRows<{
    id: string;
    name: string;
    target_amount: number;
    target_date: string | null;
    archived_at: string | null;
  }>((from, to) => {
    const query = supabase
      .from("savings_goals")
      .select("id, name, target_amount, target_date, archived_at")
      .eq("user_id", userId);

    return (id ? query.eq("id", id) : query)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);
  }, "Target tabungan tidak bisa dibaca");

  if (goals.length === 0) {
    return [];
  }

  const moves = await fetchAllRows<{ id: string; goal_id: string; date: string; amount: number }>((from, to) => {
    const query = supabase.from("savings_moves").select("id, goal_id, date, amount").eq("user_id", userId);

    return (id ? query.eq("goal_id", id) : query)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
  }, "Riwayat tabungan tidak bisa dibaca");

  const byGoal = new Map<string, SavingsMove[]>();

  for (const move of moves) {
    byGoal.set(move.goal_id, [...(byGoal.get(move.goal_id) ?? []), { id: move.id, date: move.date, amount: move.amount }]);
  }

  return goals.map((goal) => {
    const own = byGoal.get(goal.id) ?? [];

    return {
      id: goal.id,
      name: goal.name,
      target: goal.target_amount,
      targetDate: goal.target_date,
      archived: goal.archived_at !== null,
      saved: own.reduce((sum, move) => sum + move.amount, 0),
      moves: own,
    };
  });
}

export type RecurringRule = {
  id: string;
  type: EntryType;
  amount: number;
  category: string;
  note: string | null;
  walletId: string | null;
  frequency: Frequency;
  anchorDay: number;
  nextDate: DateKey;
  endsOn: DateKey | null;
  paused: boolean;
};

/** The user's recurring entries, the next one due first. */
export async function loadRecurringRules(supabase: SupabaseClient, userId: string): Promise<RecurringRule[]> {
  const rows = await fetchAllRows<{
    id: string;
    type: EntryType;
    amount: number;
    category: string;
    note: string | null;
    wallet_id: string | null;
    frequency: Frequency;
    anchor_day: number;
    next_date: string;
    ends_on: string | null;
    paused_at: string | null;
  }>(
    (from, to) =>
      supabase
        .from("recurring_rules")
        .select("id, type, amount, category, note, wallet_id, frequency, anchor_day, next_date, ends_on, paused_at")
        .eq("user_id", userId)
        .order("next_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    "Transaksi rutin tidak bisa dibaca",
  );

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    amount: row.amount,
    category: row.category,
    note: row.note,
    walletId: row.wallet_id,
    frequency: row.frequency,
    anchorDay: row.anchor_day,
    nextDate: row.next_date,
    endsOn: row.ends_on,
    paused: row.paused_at !== null,
  }));
}
