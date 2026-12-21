import { expect, test, type Locator, type Page } from "@playwright/test";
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
  daysBefore,
  deleteTestUser,
  insertRow,
  jakartaToday,
  localStackIsRunning,
  readRows,
  seedExpense,
  seedIncome,
  seedSavingsMove,
  setPlan,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Dompet, kategori sendiri, budget per kategori, target tabungan, and transaksi
 * rutin (PRD.md EXP-12 to EXP-16, DESIGN.md §24) through the real screens,
 * server actions, and database. Each test makes its own user and leaves nothing
 * behind.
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

async function newUser(label: string, plan: "free" | "premium" = "free"): Promise<TestUser> {
  const user = await createTestUser(label, true);
  created.push(user);

  if (plan === "premium") {
    await setPlan(user, "premium");
  }

  return user;
}

async function openAs(page: Page, user: TestUser, path: string, width = 360, height = 740): Promise<void> {
  await signIn(page.context(), user);
  await page.setViewportSize({ width, height });
  await page.goto(path);
  await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
}

/** Clicks and waits for the server action it triggers. */
async function tapAndSave(page: Page, target: Locator): Promise<void> {
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), target.click()]);
}

const amountIn = (form: Locator, label = "Nominal") => form.getByRole("textbox", { name: label, exact: true });

test("Dompet: isi, catat uang lewat dompet, pindah uang, dan batas 3 dompet gratis (EXP-12)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("dompet");
  await openAs(page, user, "/expenses");

  const row = page.getByRole("link", { name: /^Dompet/ });
  await expect(row).toContainText("Pisahkan tunai, bank, dan e-wallet");
  await row.click();
  await expect(page.getByRole("heading", { name: "Belum ada dompet" })).toBeVisible();

  const sheet = page.getByRole("dialog");
  for (const [name, balance] of [
    ["BCA", "1000000"],
    ["Tunai", "200000"],
  ]) {
    await page.getByRole("button", { name: "Tambah dompet" }).click();
    await sheet.getByLabel("Nama").fill(name);
    await amountIn(sheet, "Isinya sekarang").fill(balance);
    await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
    await expect(sheet).toBeHidden();
  }

  const held = page.getByRole("region", { name: "Isi dompet" });
  await expect(held).toContainText("Rp 1.200.000");

  // Money out through a wallet lowers it; the next entry starts on the same wallet.
  await page.goto("/expenses");
  await page.getByRole("button", { name: "Catat uang" }).click();
  await expect(sheet.getByRole("radio", { name: "Tanpa dompet" })).toBeChecked();
  await amountIn(sheet).fill("50000");
  await sheet.getByRole("radio", { name: "Makan" }).check({ force: true });
  await sheet.getByRole("radio", { name: "Tunai" }).check({ force: true });
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: /Makan.*Tunai.*Rp 50\.000/ })).toBeVisible();
  await expect(row).toContainText("Rp 1.150.000 di 2 dompet");
  await page.getByRole("button", { name: "Catat uang" }).click();
  await expect(sheet.getByRole("radio", { name: "Tunai" })).toBeChecked();

  // Moving money changes both wallets and neither total.
  await page.goto("/expenses/wallets");
  await page.getByRole("button", { name: "Pindah uang" }).click();
  await amountIn(sheet).fill("300000");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();
  await expect(held.getByRole("button", { name: /BCA/ })).toContainText("Rp 700.000");
  await expect(held.getByRole("button", { name: /Tunai/ })).toContainText("Rp 450.000");
  await expect(held).toContainText("Rp 1.150.000");

  // What is really inside wins: the entries stay, the opening balance moves.
  await held.getByRole("button", { name: /Tunai/ }).click();
  await amountIn(sheet, "Isinya sekarang").fill("440000");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(held.getByRole("button", { name: /Tunai/ })).toContainText("Rp 440.000");
  expect(await readRows("expenses", `select=id&user_id=eq.${user.id}`)).toHaveLength(1);

  await page.getByRole("button", { name: "Tambah dompet" }).click();
  await sheet.getByLabel("Nama").fill("GoPay");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(page.getByText("Paket gratis sampai 3 dompet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tambah dompet" })).toHaveCount(0);

  // Archiving frees the slot and keeps the old entry's wallet name.
  await held.getByRole("button", { name: /GoPay/ }).click();
  await tapAndSave(page, sheet.getByRole("button", { name: "Arsipkan dompet" }));
  await expect(page.getByRole("button", { name: "Diarsipkan (1)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tambah dompet" })).toBeVisible();
});

test("Target tabungan: sisihkan, ambil, dan sisa uang tidak berubah (EXP-15)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tabungan");
  await seedIncome(user, today, 5_000_000, "gaji");
  await openAs(page, user, "/expenses/savings");

  const sheet = page.getByRole("dialog");
  await page.getByRole("button", { name: "Tambah target" }).click();
  await sheet.getByLabel("Buat apa").fill("Laptop baru");
  await amountIn(sheet, "Butuh berapa").fill("2000000");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Paket gratis sampai 1 target yang berjalan.")).toBeVisible();

  await page.getByRole("link", { name: /Laptop baru/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Laptop baru" })).toBeVisible();
  await page.getByRole("button", { name: "Sisihkan uang" }).click();
  await amountIn(sheet).fill("750000");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();

  const focus = page.getByRole("region", { name: "Terkumpul" });
  await expect(focus).toContainText("Rp 750.000");
  await expect(focus.getByRole("img", { name: "Terkumpul 37 persen" })).toBeVisible();

  // More than is there is refused, in the form and in the database.
  await page.getByRole("button", { name: "Ambil uang" }).click();
  await amountIn(sheet).fill("900000");
  await sheet.getByRole("button", { name: "Simpan" }).click();
  await expect(sheet.getByText("Nominalnya lebih dari yang terkumpul.")).toBeVisible();
  await amountIn(sheet).fill("250000");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();
  await expect(focus).toContainText("Rp 500.000");

  await page.goto("/expenses");
  await expect(page.getByText("Rp 5.000.000", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Target tabungan/ })).toContainText("Laptop baru, 25%");
});

test("Transaksi rutin: tercatat sendiri, dihentikan, dan dihapus tanpa menghapus catatannya (EXP-16)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("rutin");
  await openAs(page, user, "/expenses/recurring");

  const sheet = page.getByRole("dialog");
  await page.getByRole("button", { name: "Tambah yang rutin" }).click();
  await amountIn(sheet).fill("1200000");
  await sheet.getByRole("radio", { name: "Tagihan" }).check({ force: true });
  await sheet.getByLabel("Catatan (boleh kosong)").fill("Kos");
  await expect(sheet.getByText("Yang pertama langsung tercatat hari ini.")).toBeVisible();
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();

  const running = page.getByRole("region", { name: "Berjalan" });
  await expect(running.getByRole("button", { name: /Kos/ })).toContainText("berikutnya");
  expect(await readRows("expenses", `select=date,amount,note&user_id=eq.${user.id}`)).toEqual([
    { date: today, amount: 1_200_000, note: "Kos" },
  ]);

  await running.getByRole("button", { name: /Kos/ }).click();
  await tapAndSave(page, sheet.getByRole("button", { name: "Hentikan dulu" }));
  await expect(sheet).toBeHidden();
  const stopped = page.getByRole("region", { name: "Berhenti" });
  await expect(stopped.getByRole("button", { name: /Kos/ })).toContainText("sedang berhenti");

  await stopped.getByRole("button", { name: /Kos/ }).click();
  await expect(sheet.getByRole("button", { name: "Simpan dan jalankan lagi" })).toBeVisible();
  await sheet.getByRole("button", { name: "Hapus yang rutin ini" }).click();
  await tapAndSave(page, sheet.getByRole("button", { name: "Ya, hapus" }));
  await expect(page.getByRole("heading", { name: "Belum ada yang rutin" })).toBeVisible();
  expect(await readRows("expenses", `select=id&user_id=eq.${user.id}`)).toHaveLength(1);
});

test("Kategori sendiri dan budget per kategori, hanya Premium (EXP-13, EXP-14, SUB-1)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("kategori", "premium");
  await openAs(page, user, "/expenses/categories");

  const sheet = page.getByRole("dialog");
  await page.getByRole("button", { name: "Tambah kategori" }).click();
  await sheet.getByLabel("Nama").fill("Kopi");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();

  const out = page.getByRole("region", { name: "Uang keluar" });
  await out.getByRole("button", { name: /Kopi/ }).click();
  await amountIn(sheet, "Budget sebulan (boleh kosong)").fill("100000");
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();
  await expect(out.getByRole("button", { name: /Kopi/ })).toContainText("Rp 0 dari Rp 100.000");

  await page.goto("/expenses");
  await page.getByRole("button", { name: "Catat uang" }).click();
  await amountIn(sheet).fill("130000");
  await sheet.getByRole("radio", { name: "Kopi" }).check({ force: true });
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: /Kopi\s*Rp 130\.000/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Kategori & budget/ })).toContainText("1 kategori lewat budget");
  await expect(page.getByRole("link", { name: /^Analisa/ })).toContainText("Kopi paling besar, 100%");

  // After Premium ends the entry keeps its name; the budget and the choice are gone.
  await setPlan(user, "free");
  await page.reload();
  await expect(page.getByRole("button", { name: /Kopi\s*Rp 130\.000/ })).toBeVisible();
  await page.getByRole("button", { name: "Catat uang" }).click();
  await expect(sheet.getByRole("radio", { name: "Makan" })).toBeVisible();
  await expect(sheet.getByRole("radio", { name: "Kopi" })).toHaveCount(0);

  await page.goto("/expenses/categories");
  await expect(page.getByText("Kategori sendiri dan budget per kategori ada di Premium.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tambah kategori" })).toHaveCount(0);
  await expect(page.getByText("Rp 100.000")).toHaveCount(0);
});

/* Layout and accessibility (DESIGN.md §13) for every new screen and state. */

let shown: TestUser | undefined;
let blank: TestUser | undefined;
let goalId = "";

test.describe("tata letak alat di Uang", () => {
  test.beforeAll(async () => {
    if (!stackUp) {
      return;
    }

    shown = await newUser("alat-tampil", "premium");
    blank = await newUser("alat-kosong");

    const wallet = async (name: string, opening: number) =>
      (await insertRow<{ id: string }>("wallets", { user_id: shown!.id, name, opening_balance: opening })).id;
    const bank = await wallet("Bank Central Asia", 4_250_000);
    const cash = await wallet("Tunai", 150_000);
    await wallet("GoPay", 80_000);
    await insertRow("wallet_transfers", {
      user_id: shown.id,
      from_wallet: bank,
      to_wallet: cash,
      amount: 200_000,
      date: daysBefore(today, 1),
    });

    const coffee = await insertRow<{ id: string }>("money_categories", { user_id: shown.id, type: "expense", name: "Kopi dan jajan" });
    await insertRow("money_categories", {
      user_id: shown.id,
      type: "expense",
      name: "Kucing",
      archived_at: new Date().toISOString(),
    });
    const month = `${today.slice(0, 7)}-01`;
    await insertRow("category_budgets", { user_id: shown.id, category: "makan", month, amount: 800_000 });
    await insertRow("category_budgets", { user_id: shown.id, category: `custom:${coffee.id}`, month, amount: 50_000 });
    await seedExpense(shown, today, 45_000, "makan", "makan siang");
    await seedIncome(shown, today, 5_000_000, "gaji");
    await insertRow("expenses", {
      user_id: shown.id,
      date: today,
      amount: 72_000,
      category: `custom:${coffee.id}`,
      note: "kopi susu bareng teman kantor sepulang kerja",
      wallet_id: cash,
    });

    goalId = (
      await insertRow<{ id: string }>("savings_goals", {
        user_id: shown.id,
        name: "Laptop baru untuk kuliah dan kerja",
        target_amount: 9_000_000,
        target_date: `${Number(today.slice(0, 4)) + 1}-06-30`,
      })
    ).id;
    await seedSavingsMove(shown, goalId, 1_500_000, daysBefore(today, 3));
    await seedSavingsMove(shown, goalId, -250_000, today);

    for (const rule of [
      { type: "expense", amount: 1_200_000, category: "tagihan", note: "Kos", frequency: "monthly", paused_at: null },
      { type: "income", amount: 5_000_000, category: "gaji", note: null, frequency: "monthly", paused_at: new Date().toISOString() },
    ]) {
      await insertRow("recurring_rules", {
        user_id: shown.id,
        ...rule,
        wallet_id: bank,
        anchor_day: 28,
        next_date: `${Number(today.slice(0, 4)) + 1}-01-28`,
      });
    }
  });

  const tap = (name: string | RegExp) => async (page: Page) => {
    await page.getByRole("button", { name }).first().click();
  };

  const scenarios: { name: string; user: () => TestUser | undefined; path: () => string; open?: (page: Page) => Promise<void> }[] = [
    { name: "uang-dengan-alat", user: () => shown, path: () => "/expenses" },
    { name: "catat-uang-dengan-dompet", user: () => shown, path: () => "/expenses", open: tap("Catat uang") },
    { name: "dompet", user: () => shown, path: () => "/expenses/wallets" },
    { name: "dompet-kosong", user: () => blank, path: () => "/expenses/wallets" },
    { name: "dompet-tambah", user: () => shown, path: () => "/expenses/wallets", open: tap("Tambah dompet") },
    { name: "dompet-pindah", user: () => shown, path: () => "/expenses/wallets", open: tap("Pindah uang") },
    { name: "tabungan", user: () => shown, path: () => "/expenses/savings" },
    { name: "tabungan-kosong", user: () => blank, path: () => "/expenses/savings" },
    { name: "tabungan-halaman", user: () => shown, path: () => `/expenses/savings/${goalId}` },
    { name: "tabungan-sisihkan", user: () => shown, path: () => `/expenses/savings/${goalId}`, open: tap("Sisihkan uang") },
    { name: "rutin", user: () => shown, path: () => "/expenses/recurring" },
    { name: "rutin-kosong", user: () => blank, path: () => "/expenses/recurring" },
    { name: "rutin-ubah", user: () => shown, path: () => "/expenses/recurring", open: tap(/Kos/) },
    { name: "kategori", user: () => shown, path: () => "/expenses/categories" },
    { name: "kategori-gratis", user: () => blank, path: () => "/expenses/categories" },
    { name: "kategori-ubah", user: () => shown, path: () => "/expenses/categories", open: tap(/Kopi dan jajan/) },
  ];

  for (const scenario of scenarios) {
    // One load per screen: the width and the theme change without a new page.
    test(`${scenario.name}: fits at every width, passes axe in light and dark, targets are 44x44`, async ({ page }) => {
      test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
      await openAs(page, scenario.user() as TestUser, scenario.path(), 360, 740);
      await expect(page.getByRole("heading", { name: "Halaman ini belum bisa dibuka" })).toHaveCount(0);

      if (scenario.open) {
        await scenario.open(page);
        await expect(page.getByRole("dialog")).toBeVisible();
      }

      await expectTouchTargetsAtLeast44(page);

      for (const viewport of viewports) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });

        for (const colorScheme of colorSchemes) {
          await applyColorScheme(page, colorScheme);
          await expectNoHorizontalScroll(page);
          await expectNoSeriousAxeViolations(page);

          if (process.env.SHOTS_DIR && viewport.width !== 768) {
            await page.screenshot({
              path: `${process.env.SHOTS_DIR}/${scenario.name}-${viewport.width}-${colorScheme}.png`,
              fullPage: !scenario.open,
            });
          }
        }
      }
    });
  }
});
