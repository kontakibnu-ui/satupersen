import { expect, test, type Page } from "@playwright/test";
import {
  createTestUser,
  deleteTestUser,
  freshAffiliateCode,
  insertRow,
  jakartaToday,
  localStackIsRunning,
  readRows,
  seedAffiliate,
  seedAskUsage,
  seedBudget,
  seedCommission,
  seedDailyPlan,
  seedDebt,
  seedDebtPayment,
  seedEntry,
  seedExpense,
  seedHabit,
  seedHabitLog,
  seedPushDevice,
  seedReferral,
  seedReport,
  seedSavingsMove,
  seedSummary,
  seedWhatsAppLink,
  setPlan,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Export and delete (TASKS.md 6.3, PRD.md §7): every plan, no condition. The
 * tests use real rows in every table the user owns and check both what leaves in
 * the file and what is left behind after deleting.
 */

const today = jakartaToday();
let stackUp = false;
const created: TestUser[] = [];

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();
});

test.afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
});

async function fullUser(page: Page, label: string): Promise<TestUser> {
  const user = await createTestUser(label, true);
  created.push(user);

  await seedEntry(user, today, `Catatan rahasia ${label}`);
  const habit = await seedHabit(user, `Kebiasaan ${label}`, "Aku orang yang konsisten");
  await seedHabitLog(user, habit, today);
  await seedExpense(user, today, 25000, "makan", `catatan ${label}`);
  await setPlan(user, "premium");
  await seedBudget(user, `${today.slice(0, 7)}-01`, 1000000);
  const debt = await seedDebt(user, { direction: "lent", personName: `Teman ${label}`, amount: 300000, date: today });
  await seedDebtPayment(user, debt, 100000, today);
  await seedDailyPlan(user, today, `Rencana ${label}`, { done: true });
  await seedAskUsage(user, today, 2);
  await seedMoneyTools(user, label);
  await seedSummary(user, today, { summary: `Ringkasan ${label}`, score: 70, score_reason: "alasan" });
  await seedReport(user, "weekly", "2026-10-26", "2026-11-01", { status: "done", trend: `Tren ${label}` });
  await seedWhatsAppLink(user, `628${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`);
  await seedPushDevice(user, `https://fcm.googleapis.com/fcm/send/rahasia-${label}-${Date.now()}`);

  // An affiliate code with one commission paid by an invited account (AFF-8).
  const code = freshAffiliateCode();
  const affiliateId = await seedAffiliate(user, code);
  const invited = await createTestUser(`${label}-diajak`, true);
  created.push(invited);
  await seedReferral(invited, code);
  await seedCommission(affiliateId, {
    referredUserId: invited.id,
    months: 6,
    baseAmount: 129_000,
    amount: 25_800,
    createdAt: new Date().toISOString(),
  });
  affiliateIds.set(user.id, { affiliateId, invited });

  await signIn(page.context(), user);
  return user;
}

/** One row in every table of the tools behind Uang (EXP-12 to EXP-16). */
async function seedMoneyTools(user: TestUser, label: string): Promise<void> {
  const wallet = async (name: string) =>
    (await insertRow<{ id: string }>("wallets", { user_id: user.id, name, opening_balance: 500_000 })).id;
  const bank = await wallet(`Bank ${label}`);
  const cash = await wallet("Tunai");
  await insertRow("wallet_transfers", { user_id: user.id, from_wallet: bank, to_wallet: cash, amount: 50_000, date: today });
  await insertRow("money_categories", { user_id: user.id, type: "expense", name: "Kopi" });
  await insertRow("category_budgets", {
    user_id: user.id,
    category: "makan",
    month: `${today.slice(0, 7)}-01`,
    amount: 400_000,
  });
  const goal = await insertRow<{ id: string }>("savings_goals", { user_id: user.id, name: "Laptop", target_amount: 2_000_000 });
  await seedSavingsMove(user, goal.id, 300_000, today);
  await insertRow("recurring_rules", {
    user_id: user.id,
    type: "expense",
    amount: 900_000,
    category: "tagihan",
    note: "Kos",
    wallet_id: bank,
    frequency: "monthly",
    anchor_day: 1,
    next_date: `${Number(today.slice(0, 4)) + 1}-12-01`,
  });
}

const affiliateIds = new Map<string, { affiliateId: string; invited: TestUser }>();

const OWNED_TABLES: [string, string][] = [
  ["profiles", "id"],
  ["entries", "user_id"],
  ["habits", "user_id"],
  ["habit_logs", "user_id"],
  ["expenses", "user_id"],
  ["budgets", "user_id"],
  ["daily_summaries", "user_id"],
  ["reports", "user_id"],
  ["whatsapp_links", "user_id"],
  ["ai_usage", "user_id"],
  ["debts", "user_id"],
  ["debt_payments", "user_id"],
  ["daily_plans", "user_id"],
  ["ask_usage", "user_id"],
  ["wallets", "user_id"],
  ["wallet_transfers", "user_id"],
  ["money_categories", "user_id"],
  ["category_budgets", "user_id"],
  ["savings_goals", "user_id"],
  ["savings_moves", "user_id"],
  ["recurring_rules", "user_id"],
  ["push_subscriptions", "user_id"],
  ["push_settings", "user_id"],
  ["affiliates", "user_id"],
];

test("export: semua data milik sendiri dalam satu berkas JSON, tanpa data orang lain (PRD §7)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const mine = await fullUser(page, "pemilik");
  const other = await createTestUser("orang-lain", true);
  created.push(other);
  await seedEntry(other, today, "Catatan rahasia orang lain");

  const response = await page.request.get("/api/account/export");

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("application/json");
  expect(response.headers()["content-disposition"]).toMatch(/attachment; filename="myprogres-data-\d{4}-\d{2}-\d{2}\.json"/);
  expect(response.headers()["cache-control"]).toBe("no-store");

  const raw = await response.text();
  const data = JSON.parse(raw);

  expect(data.entries).toEqual([expect.objectContaining({ date: today, content: "Catatan rahasia pemilik" })]);
  expect(data.habits).toEqual([expect.objectContaining({ name: "Kebiasaan pemilik", identity: "Aku orang yang konsisten" })]);
  expect(data.habit_logs).toEqual([expect.objectContaining({ date: today })]);
  expect(data.expenses).toHaveLength(3);
  expect(data.expenses).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ amount: 25000, category: "makan" }),
      expect.objectContaining({ amount: 300000, category: "dipinjamkan", note: null }),
      expect.objectContaining({ amount: 100000, category: "pinjaman_kembali", note: null }),
    ]),
  );
  expect(data.debts).toEqual([
    expect.objectContaining({ direction: "lent", person_name: "Teman pemilik", amount: 300000, settled_on: null }),
  ]);
  expect(data.debt_payments).toEqual([expect.objectContaining({ debt_id: data.debts[0].id, amount: 100000, date: today })]);
  expect(data.wallets.map((wallet: { name: string }) => wallet.name).sort()).toEqual(["Bank pemilik", "Tunai"]);
  expect(data.wallet_transfers).toEqual([expect.objectContaining({ amount: 50_000, date: today })]);
  expect(data.money_categories).toEqual([expect.objectContaining({ type: "expense", name: "Kopi" })]);
  expect(data.category_budgets).toEqual([expect.objectContaining({ category: "makan", amount: 400_000 })]);
  expect(data.savings_goals).toEqual([expect.objectContaining({ name: "Laptop", target_amount: 2_000_000 })]);
  expect(data.savings_moves).toEqual([expect.objectContaining({ goal_id: data.savings_goals[0].id, amount: 300_000 })]);
  expect(data.recurring_rules).toEqual([expect.objectContaining({ note: "Kos", amount: 900_000, frequency: "monthly" })]);
  expect(data.daily_plans).toEqual([expect.objectContaining({ date: today, title: "Rencana pemilik", source: "manual" })]);
  expect(data.daily_plans[0].done_at).not.toBeNull();
  // The search index of Tanya diary-mu is derived data (PRD §7, ASK-14): not in the file, neither the word index,
  // the freshness mark, nor the vectors of the search by meaning, and neither is the quota counter.
  expect(data.entries[0]).not.toHaveProperty("search");
  expect(data.entries[0]).not.toHaveProperty("content_hash");
  expect(data).not.toHaveProperty("entry_chunks");
  expect(data).not.toHaveProperty("ask_usage");
  expect(data.budgets).toEqual([expect.objectContaining({ amount: 1000000 })]);
  expect(data.daily_summaries).toEqual([expect.objectContaining({ summary: "Ringkasan pemilik", score: 70 })]);
  expect(data.reports).toEqual([expect.objectContaining({ type: "weekly" })]);
  expect(data.whatsapp).toEqual(expect.objectContaining({ opted_in: true }));
  // Notifikasi (NOTIF-8): the switches and when a device was turned on, never its address or keys.
  expect(data.push_settings).toEqual([expect.objectContaining({ results: true, plan_morning: true, write_evening: true })]);
  expect(data.push_devices).toEqual([{ created_at: expect.any(String), last_sent_at: null }]);
  expect(raw).not.toContain("rahasia-pemilik");
  expect(raw).not.toContain("kunci-uji");
  // Afiliasi (AFF-8): the code and its commissions, never who paid.
  expect(data.affiliate).toEqual([expect.objectContaining({ code: expect.any(String), status: "active" })]);
  expect(data.affiliate_commissions).toEqual([
    expect.objectContaining({ plan_months: 6, base_amount: 129_000, amount: 25_800, status: "earned" }),
  ]);
  expect(data.affiliate_commissions[0]).not.toHaveProperty("referred_user_id");
  expect(raw).not.toContain(affiliateIds.get(mine.id)!.invited.id);
  expect(raw).not.toContain(affiliateIds.get(mine.id)!.invited.email);
  expect(data.profile).toEqual(expect.objectContaining({ plan: "premium" }));

  // Another user's words, and the ids that point into the database, are not in the file.
  expect(raw).not.toContain("orang lain");
  expect(raw).not.toContain(mine.id);
  expect(raw).not.toContain("provider_ref");
});

test("export tanpa sesi ditolak 401 dan tidak mengembalikan data", async ({ request }) => {
  const response = await request.get("/api/account/export");

  expect(response.status()).toBe(401);
  expect(await response.text()).not.toContain("entries");
});

test("hapus akun: kata konfirmasi wajib, lalu seluruh data hilang dan tidak bisa masuk lagi (PRD §7)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const user = await fullUser(page, "hapus");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/settings");

  await page.getByRole("button", { name: "Hapus akun" }).click();

  // A wrong or empty word leaves everything as it was.
  await page.getByLabel("Ketik HAPUS untuk memastikan").fill("hapus saja");
  await page.getByRole("button", { name: "Hapus akun saya" }).click();
  await expect(page.getByText("Ketik HAPUS untuk memastikan.")).toBeVisible();
  expect(await readRows("profiles", `id=eq.${user.id}`)).toHaveLength(1);

  await page.getByLabel("Ketik HAPUS untuk memastikan").fill("hapus");
  await page.getByRole("button", { name: "Hapus akun saya" }).click();

  // The session is closed and the user is sent away from the signed in pages.
  await expect(page).not.toHaveURL(/\/settings/, { timeout: 20_000 });

  for (const [table, column] of OWNED_TABLES) {
    expect(await readRows(table, `${column}=eq.${user.id}`), `${table} harus kosong`).toEqual([]);
  }

  // The affiliate's commissions go too, unpaid ones included (AFF-8, user 2026-12-19).
  const { affiliateId } = affiliateIds.get(user.id)!;
  expect(await readRows("affiliate_commissions", `affiliate_id=eq.${affiliateId}`)).toEqual([]);
  expect(await readRows("referrals", `affiliate_id=eq.${affiliateId}`)).toEqual([]);

  const reached = await page.goto("/settings");
  expect(reached?.url()).toMatch(/\/login/);

  // Signing in again with the old credentials is no longer possible.
  await expect(signIn(page.context(), user)).rejects.toThrow(/Signing the test user in failed/);
});

test("hapus akun tidak menyentuh akun lain", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const bystander = await createTestUser("saksi", true);
  created.push(bystander);
  await seedEntry(bystander, today, "Catatan saksi yang harus tetap ada");

  await fullUser(page, "korban");
  await page.goto("/settings");
  await page.getByRole("button", { name: "Hapus akun" }).click();
  await page.getByLabel("Ketik HAPUS untuk memastikan").fill("HAPUS");
  await page.getByRole("button", { name: "Hapus akun saya" }).click();
  await expect(page).not.toHaveURL(/\/settings/, { timeout: 20_000 });

  expect(await readRows("entries", `user_id=eq.${bystander.id}&select=content`)).toEqual([
    { content: "Catatan saksi yang harus tetap ada" },
  ]);
});
