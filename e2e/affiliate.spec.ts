import { expect, test, type Page } from "@playwright/test";
import {
  applyColorScheme,
  colorSchemes,
  expectNoHorizontalScroll,
  expectNoSeriousAxeViolations,
  expectTouchTargetsAtLeast44,
  viewports,
} from "./support/layout-checks";
import {
  createTestUser,
  deleteTestUser,
  deleteUserByEmail,
  freshAffiliateCode,
  localStackIsRunning,
  readRows,
  seedAffiliate,
  seedCommission,
  seedReferral,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Afiliasi (PRD.md AFF-1, AFF-2, AFF-4 to AFF-6, DESIGN.md §23) through the real
 * screen, proxy, sign-up, server actions, and database. Commissions are seeded
 * the way the payment webhook will write them, because payments are not
 * connected yet (TASKS.md 18.6 waits for 6.2).
 */

let stackUp = false;
const created: TestUser[] = [];
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();
});

test.afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
});

async function newUser(label: string): Promise<TestUser> {
  const user = await createTestUser(label, true);
  created.push(user);
  return user;
}

async function open(page: Page, user: TestUser, width = 360, height = 740): Promise<void> {
  await signIn(page.context(), user);
  await page.setViewportSize({ width, height });
  await page.goto("/settings/affiliate");
  await expect(page.getByRole("heading", { level: 1, name: "Afiliasi" })).toBeVisible();
}

const section = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** An affiliate with two invited accounts, one of which paid four times; one payment was refunded. */
async function affiliateWithCommissions(label: string) {
  const inviter = await newUser(label);
  const code = freshAffiliateCode();
  const affiliateId = await seedAffiliate(inviter, code);
  const [payer, quiet] = [await newUser(`${label}-bayar`), await newUser(`${label}-diam`)];
  await seedReferral(payer, code);
  await seedReferral(quiet, code);

  for (const [months, base, amount, days, status] of [
    [12, 199_000, 39_800, 20, "earned"],
    [6, 129_000, 25_800, 15, "earned"],
    [1, 29_000, 5_800, 2, "earned"],
    [3, 74_000, 14_800, 30, "void"],
  ] as const) {
    await seedCommission(affiliateId, {
      referredUserId: payer.id,
      months,
      baseAmount: base,
      amount,
      createdAt: daysAgo(days),
      status,
    });
  }

  return { inviter, code, affiliateId, payer, quiet };
}

test("belum ikut: satu tombol membuat kode dan tautan, lalu tautannya bisa disalin (AFF-1)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const user = await newUser("afiliasi-baru");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, user);

  await expect(page.getByRole("heading", { name: "Ajak teman, dapat 20%" })).toBeVisible();
  await page.getByRole("button", { name: "Jadi afiliator" }).click();

  const link = page.getByText(/\/\?ref=[a-hjkmnp-z2-9]{8}$/);
  await expect(link).toBeVisible({ timeout: 15_000 });
  const rows = await readRows<{ code: string; status: string }>("affiliates", `user_id=eq.${user.id}&select=code,status`);
  expect(rows).toEqual([{ code: expect.stringMatching(/^[a-hjkmnp-z2-9]{8}$/), status: "active" }]);
  await expect(link).toHaveText(new RegExp(`\\?ref=${rows[0].code}$`));

  await page.getByRole("button", { name: "Salin tautan" }).click();
  await expect(page.getByRole("button", { name: "Tersalin" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await link.textContent());

  // Nothing yet: zero amounts and the empty line, no payout button.
  await expect(section(page, "Komisimu")).toContainText("0 mendaftar, 0 premium");
  await expect(page.getByText("Belum ada komisi.", { exact: false })).toBeVisible();
  await expect(page.getByText("Bisa dicairkan mulai Rp 50.000.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Ajukan pencairan/ })).toHaveCount(0);

  // Akun lists the screen under Langganan.
  await page.goto("/settings");
  await expect(page.getByRole("region", { name: "Langganan" }).getByRole("link", { name: "Afiliasi" })).toBeVisible();
});

test("tautan ?ref= dicatat saat akun baru dibuat, sekali, lalu cookie-nya dihapus (AFF-2)", async ({ browser }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const inviter = await newUser("afiliasi-pengajak");
  const code = freshAffiliateCode();
  const affiliateId = await seedAffiliate(inviter, code);
  const email = `e2e-diajak-${Date.now()}@example.com`;
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  const page = await context.newPage();

  try {
    // A code in the wrong format is not kept.
    await page.goto("/?ref=BUKAN-KODE");
    expect((await context.cookies()).find((cookie) => cookie.name === "ref")).toBeUndefined();

    await page.goto(`/?ref=${code}`);
    const cookie = (await context.cookies()).find((item) => item.name === "ref");
    expect(cookie).toEqual(expect.objectContaining({ value: code, httpOnly: true, sameSite: "Lax" }));
    expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(29 * 24 * 60 * 60);

    await page.goto("/login?mode=daftar");
    await page.getByLabel("Alamat email").fill(email);
    await page.getByLabel("Password").fill("RahasiaUji123!");
    await page.getByRole("button", { name: "Daftar", exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 20_000 });
    await page.getByRole("button", { name: "Mulai" }).click();
    await expect(page).toHaveURL(/\/today/, { timeout: 20_000 });

    const referrals = await readRows<{ user_id: string }>("referrals", `affiliate_id=eq.${affiliateId}&select=user_id`);
    expect(referrals).toHaveLength(1);
    expect(referrals[0].user_id).not.toBe(inviter.id);
    expect((await context.cookies()).find((item) => item.name === "ref")).toBeUndefined();

    // The inviter's screen counts the account and shows nothing about it.
    const inviterPage = await (await browser.newContext({ baseURL: "http://127.0.0.1:3000" })).newPage();
    await open(inviterPage, inviter);
    await expect(section(inviterPage, "Komisimu")).toContainText("1 mendaftar, 0 premium");
    await expect(inviterPage.locator("main")).not.toContainText(email);
    await inviterPage.context().close();
  } finally {
    await context.close();
    await deleteUserByEmail(email);
  }
});

test("komisi dalam tiga keadaan, lalu ajukan pencairan (AFF-4, AFF-5)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const { inviter, affiliateId, payer, quiet } = await affiliateWithCommissions("afiliasi-komisi");
  await open(page, inviter);

  const commission = section(page, "Komisimu");
  await expect(commission).toContainText("2 mendaftar, 1 premium");
  await expect(commission.getByRole("listitem").filter({ hasText: /^Bisa dicairkan/ })).toContainText("Rp 65.600");
  await expect(commission.getByRole("listitem").filter({ hasText: /^Masih menunggu/ })).toContainText("Rp 5.800");
  await expect(commission.getByRole("listitem").filter({ hasText: /^Sudah dibayar/ })).toContainText("Rp 0");

  const recent = section(page, "Komisi terbaru");
  await expect(recent).toContainText("4 pembayaran");
  await expect(recent.getByRole("listitem")).toHaveCount(4);
  await expect(recent.getByRole("listitem").first()).toContainText("Paket 1 bulan");
  await expect(recent.getByRole("listitem").filter({ hasText: "Paket 3 bulan" })).toContainText("dibatalkan");

  // Never who the invited people are (AFF-4).
  for (const email of [payer.email, quiet.email]) {
    await expect(page.locator("main")).not.toContainText(email);
  }

  await page.getByRole("button", { name: "Ajukan pencairan Rp 65.600" }).click();
  const sheet = page.getByRole("dialog", { name: "Ajukan pencairan" });
  await expect(sheet).toContainText("Rp 65.600");
  await sheet.getByRole("button", { name: "Ajukan" }).click();
  await expect(sheet).toBeHidden({ timeout: 15_000 });

  await expect(commission.getByRole("listitem").filter({ hasText: /^Sedang diproses/ })).toContainText("Rp 65.600");
  await expect(commission.getByRole("listitem").filter({ hasText: /^Bisa dicairkan/ })).toContainText("Rp 0");
  await expect(page.getByText("Bisa dicairkan mulai Rp 50.000.")).toBeVisible();

  const statuses = await readRows<{ amount: number; status: string }>(
    "affiliate_commissions",
    `affiliate_id=eq.${affiliateId}&select=amount,status&order=amount`,
  );
  expect(statuses).toEqual([
    { amount: 5_800, status: "earned" },
    { amount: 14_800, status: "void" },
    { amount: 25_800, status: "requested" },
    { amount: 39_800, status: "requested" },
  ]);
});

test("dijeda pengelola: tautan disembunyikan, komisi tetap tampil (AFF-1)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const user = await newUser("afiliasi-jeda");
  await seedAffiliate(user, freshAffiliateCode(), "paused");
  await open(page, user);

  await expect(page.getByRole("heading", { name: "Tautanmu sedang dijeda" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salin tautan" })).toHaveCount(0);
  await expect(section(page, "Komisimu")).toBeVisible();
});

test("layout Afiliasi: belum ikut dan ada komisi, 3 lebar, terang dan gelap", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.setTimeout(240_000);

  const fresh = await newUser("afiliasi-layout-baru");
  const { inviter } = await affiliateWithCommissions("afiliasi-layout");

  for (const user of [fresh, inviter]) {
    await open(page, user);

    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      for (const scheme of colorSchemes) {
        await applyColorScheme(page, scheme);
        await expectNoHorizontalScroll(page);
        await expectNoSeriousAxeViolations(page);
        await expectTouchTargetsAtLeast44(page);
      }
    }

    await page.context().clearCookies();
  }
});
