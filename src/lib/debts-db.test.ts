import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Hutang & piutang in the real database (PRD.md EXP-11): tables only the server
 * writes, the Premium rule and the open limit, payments that never pass what is
 * left, the cash book rows that move with the debt, and the guard that keeps the
 * four loan categories out of every other writer.
 *
 * Runs only against the local Supabase stack, like src/lib/goals/goals-db.test.ts:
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

const headers = (key: string, token?: string) => ({
  apikey: key,
  Authorization: `Bearer ${token ?? key}`,
  "Content-Type": "application/json",
});

type Reply = { status: number; body: unknown };

async function call(method: string, path: string, key: string, token: string | undefined, payload?: unknown): Promise<Reply> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { ...headers(key, token), Prefer: "return=representation" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
}

const asServer = {
  get: (path: string) => call("GET", path, serviceKey, undefined),
  post: (path: string, payload: unknown) => call("POST", path, serviceKey, undefined, payload),
  patch: (path: string, payload: unknown) => call("PATCH", path, serviceKey, undefined, payload),
  rpc: (name: string, payload: unknown) => call("POST", `rpc/${name}`, serviceKey, undefined, payload),
};

const stamp = Date.now();
const users = {
  a: { email: `hutang-a-${stamp}@example.com`, id: "", token: "" },
  b: { email: `hutang-b-${stamp}@example.com`, id: "", token: "" },
};
const password = "RahasiaUji123!";

async function makeUser(user: { email: string; id: string; token: string }): Promise<void> {
  const created = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: headers(serviceKey),
    body: JSON.stringify({ email: user.email, password, email_confirm: true }),
  });

  if (!created.ok) {
    throw new Error(`Gagal membuat user uji: ${created.status}`);
  }

  user.id = ((await created.json()) as { id: string }).id;

  const signedIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: headers(anonKey),
    body: JSON.stringify({ email: user.email, password }),
  });

  user.token = ((await signedIn.json()) as { access_token: string }).access_token;
}

function createDebt(userId: string, overrides: Record<string, unknown> = {}): Promise<Reply> {
  return asServer.rpc("create_debt", {
    p_user: userId,
    p_direction: "lent",
    p_person: "Raka",
    p_amount: 500_000,
    p_date: "2026-11-12",
    p_due: "2026-12-10",
    p_note: "Buat bayar kos",
    p_record: true,
    ...overrides,
  });
}

function pay(userId: string, debtId: string, amount: number, date: string, record = true): Promise<Reply> {
  return asServer.rpc("add_debt_payment", { p_user: userId, p_debt: debtId, p_amount: amount, p_date: date, p_record: record });
}

type DebtRow = { amount: number; settled_on: string | null; expense_id: string | null; person_name: string };
type ExpenseRow = { id: string; type: string; amount: number; category: string; note: string | null; date: string };

async function debtRow(id: string): Promise<DebtRow> {
  const { body } = await asServer.get(`debts?select=amount,settled_on,expense_id,person_name&id=eq.${id}`);
  return (body as DebtRow[])[0];
}

async function expense(id: string): Promise<ExpenseRow | undefined> {
  const { body } = await asServer.get(`expenses?select=id,type,amount,category,note,date&id=eq.${id}`);
  return (body as ExpenseRow[])[0];
}

async function loanRows(userId: string): Promise<ExpenseRow[]> {
  const { body } = await asServer.get(
    `expenses?select=id,type,amount,category,note,date&user_id=eq.${userId}&category=in.(dipinjamkan,bayar_hutang,pinjaman,pinjaman_kembali)&order=date,created_at`,
  );
  return body as ExpenseRow[];
}

describe.skipIf(!stackIsUp)("Hutang & piutang di database sungguhan (EXP-11)", () => {
  let raka = "";

  beforeAll(async () => {
    await makeUser(users.a);
    await makeUser(users.b);
    await asServer.patch(`profiles?id=eq.${users.a.id}`, { plan: "premium" });
  });

  afterAll(async () => {
    for (const user of [users.a, users.b]) {
      if (user.id) {
        await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: headers(serviceKey) });
      }
    }
  });

  it("akun gratis ditolak database, Premium mencatat piutang beserta uang keluarnya tanpa nama", async () => {
    const free = await createDebt(users.b.id);
    expect(JSON.stringify(free.body)).toContain("debt_premium_only");

    const created = await createDebt(users.a.id);
    expect(created.status).toBe(200);
    raka = created.body as string;

    const row = await debtRow(raka);
    expect(row).toMatchObject({ amount: 500_000, settled_on: null, person_name: "Raka" });
    expect(await expense(row.expense_id as string)).toMatchObject({
      type: "expense",
      amount: 500_000,
      category: "dipinjamkan",
      note: null,
      date: "2026-11-12",
    });

    // Turned off: the debt is kept, the cash book does not change.
    const old = await createDebt(users.a.id, { p_direction: "borrowed", p_person: "Kak Sari", p_record: false, p_due: null });
    expect((await debtRow(old.body as string)).expense_id).toBeNull();
  });

  it("user tidak bisa menulis hutang, pembayaran, atau kategori pinjam-meminjam sendiri", async () => {
    const debt = await call("POST", "debts", anonKey, users.a.token, {
      user_id: users.a.id,
      direction: "lent",
      person_name: "Selundupan",
      amount: 1,
      date: "2026-12-01",
    });
    expect(debt.status).toBeGreaterThanOrEqual(400);

    const payment = await call("POST", "debt_payments", anonKey, users.a.token, {
      debt_id: raka,
      user_id: users.a.id,
      date: "2026-12-01",
      amount: 500_000,
    });
    expect(payment.status).toBeGreaterThanOrEqual(400);

    for (const [type, category] of [
      ["expense", "dipinjamkan"],
      ["expense", "bayar_hutang"],
      ["income", "pinjaman"],
      ["income", "pinjaman_kembali"],
    ]) {
      const entry = await call("POST", "expenses", anonKey, users.a.token, {
        user_id: users.a.id,
        date: "2026-12-01",
        type,
        amount: 1000,
        category,
      });
      expect(JSON.stringify(entry.body)).toContain("loan_category_reserved");
    }

    // An ordinary row cannot become a loan row, and the loan row cannot be edited.
    const normal = await call("POST", "expenses", anonKey, users.a.token, {
      user_id: users.a.id,
      date: "2026-12-01",
      type: "expense",
      amount: 1000,
      category: "makan",
    });
    const normalId = (normal.body as { id: string }[])[0].id;
    const turned = await call("PATCH", `expenses?id=eq.${normalId}`, anonKey, users.a.token, { category: "bayar_hutang" });
    expect(JSON.stringify(turned.body)).toContain("loan_category_reserved");

    const loan = (await debtRow(raka)).expense_id as string;
    const edited = await call("PATCH", `expenses?id=eq.${loan}`, anonKey, users.a.token, { amount: 1 });
    expect(JSON.stringify(edited.body)).toContain("loan_category_reserved");
    expect((await expense(loan))?.amount).toBe(500_000);
  });

  it("pemilik membaca hutangnya, user lain tidak, dan fungsi menolak hutang milik orang lain", async () => {
    expect((await call("GET", `debts?select=id&id=eq.${raka}`, anonKey, users.a.token)).body).toEqual([{ id: raka }]);
    expect((await call("GET", `debts?select=id&id=eq.${raka}`, anonKey, users.b.token)).body).toEqual([]);

    expect(JSON.stringify((await pay(users.b.id, raka, 1000, "2026-12-01")).body)).toContain("debt_missing");
    const takeover = await asServer.rpc("update_debt", {
      p_user: users.b.id,
      p_debt: raka,
      p_person: "Diambil",
      p_amount: 1,
      p_due: null,
      p_note: null,
    });
    expect(JSON.stringify(takeover.body)).toContain("debt_missing");
    expect(JSON.stringify((await asServer.rpc("delete_debt", { p_user: users.b.id, p_debt: raka })).body)).toContain(
      "debt_missing",
    );
    expect((await debtRow(raka)).person_name).toBe("Raka");
  });

  it("cicilan: tidak lewat sisa, tidak sebelum tanggal pinjam, lunas di pembayaran terakhir", async () => {
    expect((await pay(users.a.id, raka, 100_000, "2026-11-25")).status).toBe(200);
    expect((await pay(users.a.id, raka, 100_000, "2026-12-02")).status).toBe(200);

    expect(JSON.stringify((await pay(users.a.id, raka, 300_001, "2026-12-03")).body)).toContain("debt_payment_too_much");
    expect(JSON.stringify((await pay(users.a.id, raka, 1000, "2026-11-11")).body)).toContain("debt_payment_before_date");
    expect((await debtRow(raka)).settled_on).toBeNull();

    expect((await pay(users.a.id, raka, 300_000, "2026-12-04")).status).toBe(200);
    expect((await debtRow(raka)).settled_on).toBe("2026-12-04");

    const rows = await loanRows(users.a.id);
    expect(rows.filter((row) => row.category === "pinjaman_kembali").map((row) => [row.type, row.amount])).toEqual([
      ["income", 100_000],
      ["income", 100_000],
      ["income", 300_000],
    ]);
  });

  it("ubah: nominal tidak di bawah yang dibayar, catatan uangnya ikut, lunas dihitung ulang", async () => {
    const below = await asServer.rpc("update_debt", {
      p_user: users.a.id,
      p_debt: raka,
      p_person: "Raka",
      p_amount: 400_000,
      p_due: null,
      p_note: null,
    });
    expect(JSON.stringify(below.body)).toContain("debt_below_paid");

    const early = await asServer.rpc("update_debt", {
      p_user: users.a.id,
      p_debt: raka,
      p_person: "Raka",
      p_amount: 500_000,
      p_due: "2026-11-01",
      p_note: null,
    });
    expect(JSON.stringify(early.body)).toContain("debt_due_before_date");

    const raised = await asServer.rpc("update_debt", {
      p_user: users.a.id,
      p_debt: raka,
      p_person: "Raka Pratama",
      p_amount: 600_000,
      p_due: null,
      p_note: null,
    });
    expect(raised.status).toBeLessThan(300);

    const row = await debtRow(raka);
    expect(row).toMatchObject({ amount: 600_000, settled_on: null, person_name: "Raka Pratama" });
    expect((await expense(row.expense_id as string))?.amount).toBe(600_000);
  });

  it("hapus pembayaran: catatan uangnya ikut hilang dan sisanya naik lagi", async () => {
    expect((await pay(users.a.id, raka, 100_000, "2026-12-04")).status).toBe(200);
    expect((await debtRow(raka)).settled_on).toBe("2026-12-04");

    const { body } = await asServer.get(`debt_payments?select=id,expense_id&debt_id=eq.${raka}&order=created_at.desc&limit=1`);
    const [last] = body as { id: string; expense_id: string }[];

    const removed = await asServer.rpc("delete_debt_payment", { p_user: users.a.id, p_payment: last.id });
    expect(removed.status).toBe(200);
    expect(removed.body).toBe(raka);
    expect(await expense(last.expense_id)).toBeUndefined();
    expect((await debtRow(raka)).settled_on).toBeNull();

    expect(
      JSON.stringify((await asServer.rpc("delete_debt_payment", { p_user: users.b.id, p_payment: last.id })).body),
    ).toContain("debt_payment_missing");
  });

  it("Premium berakhir: cicilan tetap bisa, mencatat yang baru tidak (SUB-3)", async () => {
    await asServer.patch(`profiles?id=eq.${users.a.id}`, { plan: "free" });

    expect((await pay(users.a.id, raka, 100_000, "2026-12-05")).status).toBe(200);
    expect((await debtRow(raka)).settled_on).toBe("2026-12-05");
    expect(JSON.stringify((await createDebt(users.a.id)).body)).toContain("debt_premium_only");

    await asServer.patch(`profiles?id=eq.${users.a.id}`, { plan: "premium" });
  });

  it("paling banyak 200 yang belum lunas per akun", async () => {
    const { body } = await asServer.get(`debts?select=id&user_id=eq.${users.a.id}&settled_on=is.null`);
    const open = (body as unknown[]).length;
    const filler = Array.from({ length: 200 - open - 1 }, (_, index) => ({
      user_id: users.a.id,
      direction: "lent",
      person_name: `Isi ${index}`,
      amount: 1000,
      date: "2026-12-01",
    }));
    expect((await asServer.post("debts", filler)).status).toBe(201);

    expect((await createDebt(users.a.id, { p_person: "Ke-200", p_record: false })).status).toBe(200);
    expect(JSON.stringify((await createDebt(users.a.id, { p_person: "Ke-201" })).body)).toContain("debt_limit_reached");

    await call("DELETE", `debts?user_id=eq.${users.a.id}&person_name=like.Isi*`, serviceKey, undefined);
    await call("DELETE", `debts?user_id=eq.${users.a.id}&person_name=eq.Ke-200`, serviceKey, undefined);
  });

  it("hapus hutang ikut menghapus pembayaran dan semua catatan uangnya", async () => {
    const loan = (await debtRow(raka)).expense_id as string;
    expect((await asServer.rpc("delete_debt", { p_user: users.a.id, p_debt: raka })).status).toBeLessThan(300);

    expect((await asServer.get(`debts?select=id&id=eq.${raka}`)).body).toEqual([]);
    expect((await asServer.get(`debt_payments?select=id&debt_id=eq.${raka}`)).body).toEqual([]);
    expect(await expense(loan)).toBeUndefined();
    expect((await loanRows(users.a.id)).filter((row) => row.category !== "pinjaman")).toEqual([]);
  });

  it("menghapus akun ikut menghapus hutang, pembayaran, dan catatan uangnya", async () => {
    const created = await createDebt(users.a.id, { p_person: "Dinda", p_amount: 150_000 });
    const dinda = created.body as string;
    await pay(users.a.id, dinda, 50_000, "2026-12-01");

    await fetch(`${url}/auth/v1/admin/users/${users.a.id}`, { method: "DELETE", headers: headers(serviceKey) });
    const userId = users.a.id;
    users.a.id = "";

    expect((await asServer.get(`debts?select=id&user_id=eq.${userId}`)).body).toEqual([]);
    expect((await asServer.get(`debt_payments?select=id&user_id=eq.${userId}`)).body).toEqual([]);
    expect((await asServer.get(`expenses?select=id&user_id=eq.${userId}`)).body).toEqual([]);
  });
});
