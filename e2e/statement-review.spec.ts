import path from "node:path";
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
  insertRow,
  localStackIsRunning,
  readRows,
  setPlan,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * The "Cek hasil" list of "Dari e-statement" (PRD.md EXP-9, EXP-12): a wrong
 * category or an unreadable note is fixed in the list, a wallet is chosen, and
 * what is saved is what was on screen. The list only exists after the model has
 * read the file, so this test calls the real model on the fictional statement
 * in e2e/fixtures/statements (a few thousand tokens). It is opt-in so the
 * regular suite spends nothing: run it with E2E_REAL_MODEL=1.
 */

const realModel = process.env.E2E_REAL_MODEL === "1";
let stackUp = false;
const created: TestUser[] = [];

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();
});

test.afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
});

async function openSheet(page: Page): Promise<void> {
  await page.goto("/expenses");
  await page.getByRole("button", { name: "Catat uang" }).click();
  await expect(page.getByRole("heading", { name: "Catat uang" })).toBeVisible();
}

test("e-statement: kategori dan catatan diubah di daftar, dompet dipilih, lalu yang tersimpan sama dengan yang tampil (EXP-9, EXP-12)", async ({
  page,
}) => {
  test.skip(!realModel, "Memanggil model AI sungguhan; jalankan dengan E2E_REAL_MODEL=1");
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.setTimeout(240_000);

  const user = await createTestUser("statement-review", true);
  created.push(user);
  await setPlan(user, "premium");
  const wallet = await insertRow<{ id: string }>("wallets", { user_id: user.id, name: "Tunai", opening_balance: 0 });

  await signIn(page.context(), user);
  await page.setViewportSize({ width: 360, height: 740 });
  await openSheet(page);

  await page.getByLabel("Dari e-statement").setInputFiles(path.join(__dirname, "fixtures", "statements", "statement.csv"));
  await expect(page.getByText("transaksi terbaca. Centang yang mau disimpan.")).toBeVisible({ timeout: 200_000 });

  const list = page.getByRole("list", { name: "Transaksi dari e-statement" });
  const pencil = list.getByRole("button", { name: /^Ubah .*warung/i });
  await expect(pencil).toHaveCount(1);

  // Open the row, move it to another category, and give it a readable note.
  await pencil.click();
  await expect(pencil).toHaveAttribute("aria-expanded", "true");
  await list.locator("label", { hasText: /^Hiburan$/ }).click();
  await expect(list.getByRole("radio", { name: "Hiburan" })).toBeChecked();
  const note = list.getByLabel("Catatan");
  await note.fill("Makan bareng tim (uji)");

  // The list with one row open fits every width in both themes (DESIGN.md §13).
  await expectTouchTargetsAtLeast44(page);

  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });

    for (const colorScheme of colorSchemes) {
      await applyColorScheme(page, colorScheme);
      await expectNoHorizontalScroll(page);
      await expectNoSeriousAxeViolations(page);
    }
  }

  await applyColorScheme(page, "light");
  await page.setViewportSize({ width: 360, height: 740 });
  await list.getByRole("button", { name: "Selesai" }).click();

  // The row shows what was typed, not what the model read.
  await expect(list).toContainText("Makan bareng tim (uji)");
  await expect(list).toContainText("Hiburan");

  await page.locator("label", { hasText: /^Tunai$/ }).click();
  await expect(page.getByRole("radio", { name: "Tunai" })).toBeChecked();
  const save = page.getByRole("button", { name: /^Simpan \d+ transaksi$/ });
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), save.click()]);
  await expect(page.getByText(/\d+ transaksi tersimpan\./)).toBeVisible({ timeout: 30_000 });

  const saved = await readRows<{ note: string | null; category: string; wallet_id: string | null }>(
    "expenses",
    `select=note,category,wallet_id&user_id=eq.${user.id}`,
  );
  expect(saved.length).toBeGreaterThan(1);
  expect(saved.every((row) => row.wallet_id === wallet.id)).toBe(true);

  const edited = saved.filter((row) => row.note === "Makan bareng tim (uji)");
  expect(edited).toHaveLength(1);
  expect(edited[0].category).toBe("hiburan");
});
