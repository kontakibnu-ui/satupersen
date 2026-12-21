import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PLAN_LIMITS } from "@/config/plans";

/**
 * Dompet, kategori sendiri, budget per kategori, target tabungan, and transaksi
 * rutin in the real database (PRD.md EXP-12 to EXP-16): the plan limits, the
 * walls between two users, balances, and the recurring entries the tick writes.
 *
 * Runs only against the local Supabase stack, like src/lib/debts-db.test.ts:
 * LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_KEY.
 */

const url = process.env.LOCAL_SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY as string;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY as string;

async function isReachable(): Promise<boolean> {
  if (!url || !anonKey || !serviceKey) {
    return false;
  }

  try {
    const response = await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}

const stackIsUp = await isReachable();

type Reply = { status: number; body: unknown };

async function call(method: string, path: string, key: string, token: string, payload?: unknown): Promise<Reply> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
}

const server = (method: string, path: string, payload?: unknown) => call(method, path, serviceKey, serviceKey, payload);

type TestUser = { id: string; token: string };

const password = "RahasiaUji123!";
const made: string[] = [];

async function makeUser(label: string, plan: "free" | "premium"): Promise<TestUser> {
  const email = `uang-${label}-${Date.now()}-${made.length}@example.com`;
  const admin = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" };
  const created = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: admin,
    body: JSON.stringify({ email, password, email_confirm: true }),
  });

  if (!created.ok) {
    throw new Error(`Gagal membuat user uji: ${created.status}`);
  }

  const { id } = (await created.json()) as { id: string };
  made.push(id);

  if (plan === "premium") {
    await server("PATCH", `profiles?id=eq.${id}`, { plan });
  }

  const signedIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  return { id, token: ((await signedIn.json()) as { access_token: string }).access_token };
}

async function removeUser(id: string): Promise<number> {
  const response = await fetch(`${url}/auth/v1/admin/users/${id}`, {
    method: "DELETE",
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });

  return response.status;
}

const as = (user: TestUser) => (method: string, path: string, payload?: unknown) =>
  call(method, path, anonKey, user.token, payload);

const firstId = (reply: Reply): string => (reply.body as { id: string }[])[0].id;
const failureOf = (reply: Reply): string => JSON.stringify(reply.body);

/** Noon in Jakarta on a day, so the user's local day is never in doubt. */
const noon = (day: string) => `${day}T05:00:00Z`;

describe.skipIf(!stackIsUp)("alat uang di database", () => {
  let free: TestUser;
  let premium: TestUser;

  beforeAll(async () => {
    free = await makeUser("gratis", "free");
    premium = await makeUser("premium", "premium");
  });

  afterAll(async () => {
    await Promise.all(made.map(removeUser));
  });

  const rule = (user: TestUser, over: Record<string, unknown> = {}) => ({
    user_id: user.id,
    type: "expense",
    amount: 50000,
    category: "tagihan",
    frequency: "monthly",
    anchor_day: 5,
    next_date: "2026-12-05",
    ...over,
  });

  const entriesOf = async (ruleId: string) =>
    (await server("GET", `expenses?recurring_id=eq.${ruleId}&select=date,amount,category&order=date`)).body as {
      date: string;
      amount: number;
      category: string;
    }[];

  it("batas gratis dijaga database, sama dengan src/config/plans.ts", async () => {
    const tables = [
      {
        path: "wallets",
        limit: PLAN_LIMITS.free.activeWallets,
        row: (n: number) => ({ user_id: free.id, name: `Dompet ${n}` }),
      },
      {
        path: "savings_goals",
        limit: PLAN_LIMITS.free.activeSavingsGoals,
        row: (n: number) => ({ user_id: free.id, name: `Target ${n}`, target_amount: 1000 }),
      },
      {
        path: "recurring_rules",
        limit: PLAN_LIMITS.free.recurringRules,
        row: (n: number) => rule(free, { amount: n, next_date: "2099-01-05" }),
      },
    ];

    for (const { path, limit, row } of tables) {
      for (let n = 1; n <= (limit as number); n += 1) {
        expect((await as(free)("POST", path, row(n))).status).toBe(201);
      }

      const over = await as(free)("POST", path, row(99));
      expect(over.status).toBeGreaterThanOrEqual(400);
      expect(failureOf(over)).toContain("money_limit_reached");
      // Premium goes past the same number.
      for (let n = 1; n <= (limit as number) + 1; n += 1) {
        expect((await as(premium)("POST", path, { ...row(n), user_id: premium.id })).status).toBe(201);
      }
    }
  });

  it("mengarsipkan membuka slot, dan memulihkan dihitung lagi", async () => {
    const [first] = (await as(free)("GET", "wallets?select=id&archived_at=is.null&limit=1")).body as { id: string }[];
    expect((await as(free)("PATCH", `wallets?id=eq.${first.id}`, { archived_at: noon("2026-12-21") })).status).toBe(200);
    expect((await as(free)("POST", "wallets", { user_id: free.id, name: "Pengganti" })).status).toBe(201);
    expect(failureOf(await as(free)("PATCH", `wallets?id=eq.${first.id}`, { archived_at: null }))).toContain(
      "money_limit_reached",
    );
  });

  it("user tidak bisa membaca, memakai, atau mengubah milik user lain", async () => {
    const wallet = firstId(await as(premium)("POST", "wallets", { user_id: premium.id, name: "Rahasia" }));

    for (const table of [
      "wallets",
      "wallet_transfers",
      "money_categories",
      "category_budgets",
      "savings_goals",
      "savings_moves",
      "recurring_rules",
    ]) {
      const seen = (await as(free)("GET", `${table}?user_id=eq.${premium.id}`)).body;
      expect(seen).toEqual([]);
    }

    expect((await as(free)("PATCH", `wallets?id=eq.${wallet}`, { name: "Diambil" })).body).toEqual([]);
    // Spending out of someone else's wallet is refused by the key that names both the wallet and the user.
    const stolen = await as(free)("POST", "expenses", {
      user_id: free.id,
      date: "2026-12-21",
      amount: 1,
      category: "makan",
      wallet_id: wallet,
    });
    expect(stolen.status).toBeGreaterThanOrEqual(400);
    expect((await as(free)("POST", "wallets", { user_id: premium.id, name: "Titipan" })).status).toBeGreaterThanOrEqual(400);
  });

  it("budget per kategori dan setoran hanya ditulis server, fungsinya tidak bisa dipanggil user", async () => {
    const budget = { user_id: premium.id, month: "2026-12-01", category: "makan", amount: 500000 };
    expect((await as(premium)("POST", "category_budgets", budget)).status).toBeGreaterThanOrEqual(400);
    expect((await server("POST", "category_budgets", budget)).status).toBe(201);
    expect((await as(premium)("GET", "category_budgets?select=amount")).body).toEqual([{ amount: 500000 }]);

    for (const [name, payload] of [
      ["add_savings_move", { p_user: premium.id, p_goal: premium.id, p_amount: 1, p_date: "2026-12-21" }],
      ["delete_savings_move", { p_user: premium.id, p_move: premium.id }],
      ["run_recurring_entries", { p_now: noon("2026-12-21") }],
    ] as const) {
      expect((await as(premium)("POST", `rpc/${name}`, payload)).status).toBeGreaterThanOrEqual(400);
    }
  });

  it("isi dompet menghitung saldo awal, catatan, dan pindahan; user lain tidak ikut", async () => {
    const bank = firstId(await as(premium)("POST", "wallets", { user_id: premium.id, name: "Bank", opening_balance: 1000 }));
    const cash = firstId(await as(premium)("POST", "wallets", { user_id: premium.id, name: "Tunai", opening_balance: 0 }));
    const entry = { user_id: premium.id, date: "2026-12-21", category: "lainnya" };
    await as(premium)("POST", "expenses", { ...entry, amount: 300, type: "expense", wallet_id: bank });
    await as(premium)("POST", "expenses", { ...entry, amount: 500, type: "income", wallet_id: bank });
    await as(premium)("POST", "expenses", { ...entry, amount: 999, type: "expense" });
    const move = { user_id: premium.id, from_wallet: bank, to_wallet: cash, amount: 200, date: "2026-12-21" };
    expect((await as(premium)("POST", "wallet_transfers", move)).status).toBe(201);

    const balances = (await as(premium)("POST", "rpc/wallet_balances", {})).body as { wallet_id: string; balance: number }[];
    expect(balances.find((row) => row.wallet_id === bank)?.balance).toBe(1000);
    expect(balances.find((row) => row.wallet_id === cash)?.balance).toBe(200);

    const others = (await as(free)("POST", "rpc/wallet_balances", {})).body as { wallet_id: string }[];
    expect(others.some((row) => row.wallet_id === bank)).toBe(false);
  });

  it("kategori sendiri hanya Premium, milik sendiri, dan sesuai jenisnya", async () => {
    expect(failureOf(await as(free)("POST", "money_categories", { user_id: free.id, type: "expense", name: "Kopi" }))).toContain(
      "category_premium_only",
    );

    const made = firstId(
      await as(premium)("POST", "money_categories", { user_id: premium.id, type: "expense", name: "Kopi" }),
    );
    const category = `custom:${made}`;
    const entry = { date: "2026-12-21", amount: 1, category };
    expect((await as(premium)("POST", "expenses", { ...entry, user_id: premium.id })).status).toBe(201);
    expect(failureOf(await as(premium)("POST", "expenses", { ...entry, user_id: premium.id, type: "income" }))).toContain(
      "category_unknown",
    );
    expect(failureOf(await as(free)("POST", "expenses", { ...entry, user_id: free.id }))).toContain("category_unknown");
    expect(
      failureOf(await as(premium)("POST", "money_categories", { user_id: premium.id, type: "expense", name: "kopi" })),
    ).toContain("money_categories_active_name");
  });

  it("setelah Premium berakhir: catatan lama tetap bisa diubah, pilihan baru ditolak, yang rutin tetap jalan (SUB-3)", async () => {
    const user = await makeUser("berakhir", "premium");
    const category = `custom:${firstId(
      await as(user)("POST", "money_categories", { user_id: user.id, type: "expense", name: "Gym" }),
    )}`;
    const entry = firstId(
      await as(user)("POST", "expenses", { user_id: user.id, date: "2026-12-01", amount: 10, category }),
    );
    const weekly = firstId(
      await as(user)("POST", "recurring_rules", rule(user, { category, frequency: "weekly", anchor_day: 1, next_date: "2026-12-21" })),
    );
    await server("PATCH", `profiles?id=eq.${user.id}`, { plan: "free" });

    expect((await as(user)("PATCH", `expenses?id=eq.${entry}`, { amount: 20, category })).status).toBe(200);
    expect(
      failureOf(await as(user)("POST", "expenses", { user_id: user.id, date: "2026-12-02", amount: 10, category })),
    ).toContain("category_premium_only");

    await server("POST", "rpc/run_recurring_entries", { p_now: noon("2026-12-21"), p_user: user.id });
    expect(await entriesOf(weekly)).toEqual([{ date: "2026-12-21", amount: 50000, category }]);
  });

  it("tabungan tidak pernah di bawah nol, juga saat setoran dihapus", async () => {
    const user = await makeUser("tabungan", "free");
    const goal = firstId(
      await as(user)("POST", "savings_goals", { user_id: user.id, name: "Laptop", target_amount: 1000 }),
    );
    const move = (amount: number, owner = user.id) =>
      server("POST", "rpc/add_savings_move", { p_user: owner, p_goal: goal, p_amount: amount, p_date: "2026-12-21" });

    const deposit = (await move(500)).body as string;
    expect((await move(-200)).status).toBe(200);
    expect(failureOf(await move(-301))).toContain("savings_below_zero");
    expect(failureOf(await move(100, premium.id))).toContain("savings_missing");
    expect(failureOf(await server("POST", "rpc/delete_savings_move", { p_user: user.id, p_move: deposit }))).toContain(
      "savings_below_zero",
    );
  });

  it("transaksi rutin: menyusul yang terlewat, sekali per tanggal, dan akhir bulan pendek", async () => {
    const monthEnd = firstId(
      await as(premium)("POST", "recurring_rules", rule(premium, { anchor_day: 31, next_date: "2026-12-31" })),
    );
    const run = (day: string) =>
      server("POST", "rpc/run_recurring_entries", { p_now: noon(day), p_user: premium.id });

    await run("2026-12-30");
    expect(await entriesOf(monthEnd)).toEqual([]);

    // Four months late in one call, then twice more at once: nothing doubles.
    await run("2027-04-01");
    await Promise.all([run("2027-04-01"), run("2027-04-01")]);
    expect((await entriesOf(monthEnd)).map((entry) => entry.date)).toEqual([
      "2026-12-31",
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
    ]);
    expect((await server("GET", `recurring_rules?id=eq.${monthEnd}&select=next_date`)).body).toEqual([
      { next_date: "2027-04-30" },
    ]);
  });

  it("catatan rutin yang dihapus user tidak ditulis ulang, dan menghapus aturannya menyisakan catatannya", async () => {
    const id = firstId(await as(premium)("POST", "recurring_rules", rule(premium, { next_date: "2026-12-05" })));
    const run = () => server("POST", "rpc/run_recurring_entries", { p_now: noon("2026-12-06"), p_user: premium.id });
    await run();
    expect((await as(premium)("DELETE", `expenses?recurring_id=eq.${id}`)).status).toBe(200);
    await run();
    expect(await entriesOf(id)).toEqual([]);

    const other = firstId(await as(premium)("POST", "recurring_rules", rule(premium, { amount: 77777 })));
    await run();
    expect((await as(premium)("DELETE", `recurring_rules?id=eq.${other}`)).status).toBe(200);
    expect((await as(premium)("GET", "expenses?amount=eq.77777&select=recurring_id")).body).toEqual([
      { recurring_id: null },
    ]);
  });

  it("berhenti di tanggal selesai dan mengikuti hari di zona waktu user", async () => {
    const user = await makeUser("zona", "free");
    const ending = firstId(
      await as(user)(
        "POST",
        "recurring_rules",
        rule(user, { frequency: "weekly", anchor_day: 1, next_date: "2026-12-21", ends_on: "2026-12-30" }),
      ),
    );
    // 18:30 UTC on 20 December is already the 21st in Jakarta, and still the 20th in London.
    await server("PATCH", `profiles?id=eq.${user.id}`, { timezone: "Europe/London" });
    await server("POST", "rpc/run_recurring_entries", { p_now: "2026-12-20T18:30:00Z", p_user: user.id });
    expect(await entriesOf(ending)).toEqual([]);
    await server("PATCH", `profiles?id=eq.${user.id}`, { timezone: "Asia/Jakarta" });
    await server("POST", "rpc/run_recurring_entries", { p_now: "2026-12-20T18:30:00Z", p_user: user.id });
    expect((await entriesOf(ending)).map((entry) => entry.date)).toEqual(["2026-12-21"]);

    await server("POST", "rpc/run_recurring_entries", { p_now: noon("2027-02-01"), p_user: user.id });
    expect((await entriesOf(ending)).map((entry) => entry.date)).toEqual(["2026-12-21", "2026-12-28"]);
    const [done] = (await server("GET", `recurring_rules?id=eq.${ending}&select=paused_at`)).body as { paused_at: string | null }[];
    expect(done.paused_at).not.toBeNull();
  });

  it("zona waktu yang rusak di satu akun tidak menghentikan akun lain", async () => {
    const broken = await makeUser("rusak", "free");
    await server("PATCH", `profiles?id=eq.${broken.id}`, { timezone: "Bukan/Zona" });
    const id = firstId(await as(broken)("POST", "recurring_rules", rule(broken)));
    const other = firstId(await as(premium)("POST", "recurring_rules", rule(premium)));
    expect((await server("POST", "rpc/run_recurring_entries", { p_now: noon("2026-12-06") })).status).toBe(200);
    expect(await entriesOf(id)).toHaveLength(1);
    expect(await entriesOf(other)).toHaveLength(1);
  });

  it("hutang dan cicilannya bisa menyebut dompet, dan akun dengan semua data ini tetap bisa dihapus", async () => {
    const user = await makeUser("hapus", "premium");
    const wallet = firstId(await as(user)("POST", "wallets", { user_id: user.id, name: "BCA", opening_balance: 1000 }));
    const second = firstId(await as(user)("POST", "wallets", { user_id: user.id, name: "Tunai" }));
    const debt = (
      await server("POST", "rpc/create_debt", {
        p_user: user.id,
        p_direction: "lent",
        p_person: "Raka",
        p_amount: 400,
        p_date: "2026-12-01",
        p_due: null,
        p_note: null,
        p_record: true,
        p_wallet: wallet,
      })
    ).body as string;
    const payment = await server("POST", "rpc/add_debt_payment", {
      p_user: user.id,
      p_debt: debt,
      p_amount: 100,
      p_date: "2026-12-02",
      p_record: true,
      p_wallet: wallet,
    });
    expect(payment.status).toBe(200);
    expect((await as(user)("POST", "rpc/wallet_balances", {})).body).toContainEqual({ wallet_id: wallet, balance: 700 });

    await as(user)("POST", "wallet_transfers", {
      user_id: user.id,
      from_wallet: wallet,
      to_wallet: second,
      amount: 50,
      date: "2026-12-03",
    });
    const category = `custom:${firstId(
      await as(user)("POST", "money_categories", { user_id: user.id, type: "expense", name: "Gym" }),
    )}`;
    await as(user)("POST", "recurring_rules", rule(user, { category, wallet_id: wallet }));
    await server("POST", "rpc/run_recurring_entries", { p_now: noon("2026-12-06"), p_user: user.id });
    const goal = firstId(await as(user)("POST", "savings_goals", { user_id: user.id, name: "Laptop", target_amount: 9 }));
    await server("POST", "rpc/add_savings_move", { p_user: user.id, p_goal: goal, p_amount: 5, p_date: "2026-12-03" });

    expect(await removeUser(user.id)).toBe(200);

    for (const table of ["wallets", "wallet_transfers", "recurring_rules", "savings_moves", "expenses", "debts"]) {
      expect((await server("GET", `${table}?user_id=eq.${user.id}`)).body).toEqual([]);
    }
  });

  it("panggilan lama tanpa dompet tetap diterima, untuk aplikasi yang belum diperbarui", async () => {
    const reply = await server("POST", "rpc/create_debt", {
      p_user: premium.id,
      p_direction: "borrowed",
      p_person: "Sari",
      p_amount: 10,
      p_date: "2026-12-01",
      p_due: null,
      p_note: null,
      p_record: true,
    });
    expect(reply.status).toBe(200);
  });
});
