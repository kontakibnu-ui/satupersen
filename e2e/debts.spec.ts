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
  daysBefore,
  deleteTestUser,
  jakartaToday,
  localStackIsRunning,
  readRows,
  seedDebt,
  seedDebtPayment,
  seedExpense,
  seedIncome,
  setPlan,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Hutang & piutang (PRD.md EXP-11, DESIGN.md §18) through the real screens,
 * server actions, and database functions. Each test makes its own user and
 * leaves nothing behind.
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

async function newUser(label: string, plan: "free" | "premium" = "premium"): Promise<TestUser> {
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
async function tapAndSave(page: Page, target: ReturnType<Page["locator"]>): Promise<void> {
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), target.click()]);
}

test("piutang dicatat, dicicil dua kali sampai lunas, dan sisa uang serta daftar Uang ikut (EXP-11)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("piutang");
  await seedIncome(user, today, 2000000, "gaji");
  await openAs(page, user, "/expenses");

  const card = page.getByRole("link", { name: /Hutang & piutang/ });
  await expect(card).toContainText("Catat yang pinjam dan yang kamu pinjam");
  await card.click();
  await expect(page).toHaveURL(/\/expenses\/debts$/);
  await expect(page.getByRole("heading", { name: "Belum ada hutang atau piutang" })).toBeVisible();

  await page.getByRole("button", { name: "Catat hutang" }).click();
  const form = page.getByRole("dialog", { name: "Catat hutang" });
  await expect(form.getByRole("radio", { name: "Orang pinjam ke kamu" })).toBeChecked();
  await form.getByLabel("Nama").fill("Raka");
  await form.getByRole("textbox", { name: "Nominal", exact: true }).fill("500000");
  await expect(form.getByText(/Sisa uang \S+ berkurang Rp 500\.000\./)).toBeVisible();
  await form.getByLabel("Catatan (boleh kosong)").fill("Buat bayar kos");
  await tapAndSave(page, form.getByRole("button", { name: "Simpan" }));
  await expect(form).toBeHidden();

  const summary = page.getByRole("region", { name: "Yang belum lunas" });
  await expect(summary).toContainText("Rp 500.000");
  await expect(summary).toContainText("dari 1 orang");
  const row = page.getByRole("region", { name: "Orang pinjam ke kamu" }).getByRole("link", { name: /Raka/ });
  await expect(row).toContainText("Rp 500.000");

  // On Uang the loan is money out, named after the person and opening its debt.
  await page.goto("/expenses");
  await expect(page.getByText("Rp 1.500.000", { exact: true })).toBeVisible();
  await expect(card).toContainText("Belum kembali Rp 500.000");
  const loanRow = page.getByRole("link", { name: /Raka\s*Dipinjamkan\s*Rp 500\.000/ });
  await expect(loanRow).toBeVisible();
  await loanRow.click();

  await expect(page).toHaveURL(/\/expenses\/debts\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Raka" })).toBeVisible();
  const focus = page.getByRole("region", { name: "Sisa" });
  await expect(focus).toContainText("Rp 500.000");
  await expect(page.getByText("Buat bayar kos")).toBeVisible();

  // First payment, part of it.
  await page.getByRole("button", { name: "Catat pembayaran" }).click();
  const payment = page.getByRole("dialog", { name: "Catat pembayaran" });
  await expect(payment.getByRole("button", { name: "Simpan, Raka lunas" })).toBeVisible();
  await payment.getByRole("radio", { name: "Sebagian" }).check({ force: true });
  await payment.getByRole("textbox", { name: "Nominal", exact: true }).fill("200000");
  await tapAndSave(page, payment.getByRole("button", { name: "Simpan pembayaran" }));
  await expect(payment).toBeHidden();
  await expect(focus).toContainText("Rp 300.000");
  await expect(focus).toContainText("Rp 200.000 sudah kembali");

  // Second payment settles it.
  await page.getByRole("button", { name: "Catat pembayaran" }).click();
  await tapAndSave(page, payment.getByRole("button", { name: "Simpan, Raka lunas" }));
  await expect(payment).toBeHidden();
  await expect(focus).toContainText("Lunas");
  await expect(focus).toContainText("kembali semua dalam 2 kali bayar");
  await expect(page.getByRole("button", { name: "Catat pembayaran" })).toHaveCount(0);

  const [debt] = await readRows<{ settled_on: string | null }>("debts", `select=settled_on&user_id=eq.${user.id}`);
  expect(debt.settled_on).toBe(today);

  // 2.000.000 - 500.000 + 200.000 + 300.000: back where it started.
  await page.goto("/expenses");
  await expect(page.getByText("Rp 2.000.000", { exact: true }).first()).toBeVisible();
  await expect(card).toContainText("Semua sudah lunas");
  await expect(page.getByRole("link", { name: /Raka\s*Pinjaman kembali/ })).toHaveCount(2);

  await page.goto("/expenses/debts");
  await page.getByRole("button", { name: "Sudah lunas (1)" }).click();
  await expect(page.getByRole("list", { name: "Sudah lunas" })).toContainText(`Lunas`);
});

test("hutang lama tanpa catatan uang: sisa uang tidak berubah (EXP-11)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("hutang-lama");
  await openAs(page, user, "/expenses/debts");

  await page.getByRole("button", { name: "Catat hutang" }).click();
  const form = page.getByRole("dialog", { name: "Catat hutang" });
  await form.getByRole("radio", { name: "Kamu pinjam ke orang" }).check({ force: true });
  await form.getByLabel("Nama").fill("Bu Sari");
  await form.getByRole("textbox", { name: "Nominal", exact: true }).fill("1200000");
  await form.getByLabel("Tanggal").fill(daysBefore(today, 30));
  await form.getByRole("checkbox", { name: /Catat juga di uang masuk/ }).uncheck({ force: true });
  await expect(form.getByText("Sisa uang tidak berubah.")).toBeVisible();
  await tapAndSave(page, form.getByRole("button", { name: "Simpan" }));
  await expect(form).toBeHidden();

  await expect(page.getByRole("region", { name: "Kamu pinjam ke orang" }).getByRole("link", { name: /Bu Sari/ })).toContainText(
    "Rp 1.200.000",
  );
  expect(await readRows("expenses", `user_id=eq.${user.id}`)).toEqual([]);
});

test("ubah, hapus pembayaran, lalu hapus piutang beserta catatan uangnya (EXP-11)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("hapus-hutang");
  const debtId = await seedDebt(user, { direction: "lent", personName: "Dimas", amount: 300000, date: daysBefore(today, 5) });
  await seedDebtPayment(user, debtId, 100000, today);
  await seedExpense(user, today, 25000, "makan", "bukan pinjaman");
  await openAs(page, user, `/expenses/debts/${debtId}`);

  // The amount cannot go under what was already paid back.
  await page.getByRole("button", { name: "Ubah" }).click();
  const edit = page.getByRole("dialog", { name: "Ubah piutang" });
  await edit.getByRole("textbox", { name: "Nominal", exact: true }).fill("50000");
  await edit.getByRole("button", { name: "Simpan" }).click();
  await expect(edit.getByText("Nominal tidak bisa di bawah yang sudah dibayar.")).toBeVisible();
  await edit.getByRole("textbox", { name: "Nominal", exact: true }).fill("350000");
  await tapAndSave(page, edit.getByRole("button", { name: "Simpan" }));
  await expect(edit).toBeHidden();
  await expect(page.getByRole("region", { name: "Sisa" })).toContainText("Rp 250.000");

  const [loan] = await readRows<{ amount: number }>("expenses", `select=amount&user_id=eq.${user.id}&category=eq.dipinjamkan`);
  expect(loan.amount).toBe(350000);

  await page.getByRole("button", { name: /Kembali/ }).click();
  await tapAndSave(page, page.getByRole("button", { name: "Ya, hapus" }));
  await expect(page.getByText("Belum ada pembayaran")).toBeVisible();
  await expect(page.getByRole("region", { name: "Sisa" })).toContainText("Rp 350.000");

  await page.getByRole("button", { name: "Hapus piutang ini" }).click();
  await expect(page.getByText("Hapus piutang Dimas? Catatan uangnya ikut terhapus: Rp 350.000 keluar.")).toBeVisible();
  await page.getByRole("button", { name: "Ya, hapus" }).click();
  await expect(page).toHaveURL(/\/expenses\/debts$/);
  await expect(page.getByRole("heading", { name: "Belum ada hutang atau piutang" })).toBeVisible();

  // Only the loan's own entries left; the meal stays.
  expect(await readRows("expenses", `select=category&user_id=eq.${user.id}`)).toEqual([{ category: "makan" }]);
});

test("akun gratis hanya melihat kartu Premium (EXP-11)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("hutang-gratis", "free");
  await openAs(page, user, "/expenses");

  await expect(page.getByRole("link", { name: /Hutang & piutang/ })).toContainText("Ada di Premium");
  await page.goto("/expenses/debts");
  await expect(page.getByRole("heading", { name: "Ada di Premium" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Catat hutang" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Lihat Premium" })).toHaveAttribute("href", "/settings/plan");
});

test("Premium berakhir: hutang lama tetap tampil dan bisa dicicil, yang baru tidak bisa (EXP-11, SUB-3)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("hutang-berakhir");
  const debtId = await seedDebt(user, { direction: "borrowed", personName: "Kak Nina", amount: 400000, date: daysBefore(today, 10) });
  await setPlan(user, "free");
  await openAs(page, user, "/expenses/debts");

  await expect(page.getByText(/Premium-mu sudah berakhir/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Catat hutang" })).toHaveCount(0);
  await page.getByRole("link", { name: /Kak Nina/ }).click();

  await page.getByRole("button", { name: "Catat pembayaran" }).click();
  const payment = page.getByRole("dialog", { name: "Catat pembayaran" });
  await tapAndSave(page, payment.getByRole("button", { name: "Simpan, Kak Nina lunas" }));
  await expect(page.getByRole("region", { name: "Sisa" })).toContainText("Lunas");

  const [debt] = await readRows<{ settled_on: string | null }>("debts", `select=settled_on&id=eq.${debtId}`);
  expect(debt.settled_on).toBe(today);
});

/* Layout and accessibility (DESIGN.md §13) for every new screen and state. */

let shown: TestUser | undefined;
let blank: TestUser | undefined;
let free: TestUser | undefined;
let openDebt = "";
let settledDebt = "";

test.describe("tata letak Hutang & piutang", () => {
  test.beforeAll(async () => {
    if (!stackUp) {
      return;
    }

    shown = await newUser("hutang-tampil");
    blank = await newUser("hutang-kosong");
    free = await newUser("hutang-gratis-tampil", "free");
    await seedIncome(shown, today, 3000000, "gaji");
    openDebt = await seedDebt(shown, {
      direction: "lent",
      personName: "Raka Pratama",
      amount: 750000,
      date: daysBefore(today, 20),
      dueDate: daysBefore(today, 3),
      note: "Buat bayar kos bulan ini, katanya dicicil tiap gajian.",
    });
    await seedDebtPayment(shown, openDebt, 250000, daysBefore(today, 8));
    await seedDebt(shown, { direction: "lent", personName: "Dimas", amount: 120000, date: daysBefore(today, 2) });
    await seedDebt(shown, {
      direction: "borrowed",
      personName: "Bu Sari",
      amount: 1500000,
      date: daysBefore(today, 25),
      record: false,
    });
    settledDebt = await seedDebt(shown, { direction: "lent", personName: "Nadia", amount: 90000, date: daysBefore(today, 6) });
    await seedDebtPayment(shown, settledDebt, 90000, today);
  });

  const scenarios: { name: string; user: () => TestUser | undefined; path: () => string; open?: (page: Page) => Promise<void> }[] = [
    { name: "uang-dengan-pinjaman", user: () => shown, path: () => "/expenses" },
    { name: "hutang-daftar", user: () => shown, path: () => "/expenses/debts" },
    { name: "hutang-kosong", user: () => blank, path: () => "/expenses/debts" },
    { name: "hutang-premium", user: () => free, path: () => "/expenses/debts" },
    { name: "hutang-halaman", user: () => shown, path: () => `/expenses/debts/${openDebt}` },
    { name: "hutang-lunas", user: () => shown, path: () => `/expenses/debts/${settledDebt}` },
    {
      name: "catat-hutang",
      user: () => shown,
      path: () => "/expenses/debts",
      open: (page) => page.getByRole("button", { name: "Catat hutang" }).click(),
    },
    {
      name: "catat-pembayaran",
      user: () => shown,
      path: () => `/expenses/debts/${openDebt}`,
      open: (page) => page.getByRole("button", { name: "Catat pembayaran" }).click(),
    },
  ];

  for (const scenario of scenarios) {
    for (const viewport of viewports) {
      test(`${scenario.name} ${viewport.name}: fits and passes axe in light and dark`, async ({ page }) => {
        test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

        await openAs(page, scenario.user() as TestUser, scenario.path(), viewport.width, viewport.height);
        await expect(page.getByRole("heading", { name: "Halaman ini belum bisa dibuka" })).toHaveCount(0);

        if (scenario.open) {
          await scenario.open(page);
          await expect(page.getByRole("dialog")).toBeVisible();
        }

        for (const colorScheme of colorSchemes) {
          await applyColorScheme(page, colorScheme);
          await expectNoHorizontalScroll(page);
          await expectNoSeriousAxeViolations(page);
        }
      });
    }

    test(`${scenario.name} hp-360: interactive targets are at least 44x44`, async ({ page }) => {
      test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
      await openAs(page, scenario.user() as TestUser, scenario.path(), 360, 640);

      if (scenario.open) {
        await scenario.open(page);
        await expect(page.getByRole("dialog")).toBeVisible();
      }

      await expectTouchTargetsAtLeast44(page);
    });
  }
});
