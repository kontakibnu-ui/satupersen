import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  createTestUser,
  deleteTestUser,
  localStackIsRunning,
  readRows,
  seedAiUsage,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * "Isi dari screenshot atau struk" with a photo (PRD.md EXP-7): a photographed
 * paper receipt is made paper-and-ink in the browser (src/lib/photo-text.ts),
 * read by the engine from /ocr, and only its text goes to the server. The photos
 * are fictional: shops and people drawn for this test, photographed badly
 * (tilted, in shadow, blurred, noisy).
 *
 * The first test needs no model: it looks at what the browser sends, and the
 * account is past its monthly cap so the server stops before the model. The
 * second calls the real model on the same photo (a few hundred tokens) and is
 * opt-in so the regular suite spends nothing: E2E_REAL_MODEL=1.
 */

const fixtures = path.join(__dirname, "fixtures", "receipts");
const realModel = process.env.E2E_REAL_MODEL === "1";
let stackUp = false;
const created: TestUser[] = [];

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();
});

test.afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
});

async function newUser(page: Page, label: string): Promise<TestUser> {
  const user = await createTestUser(label, true);
  created.push(user);
  await signIn(page.context(), user);
  await page.setViewportSize({ width: 360, height: 740 });
  return user;
}

test("foto struk: dibersihkan dan dibaca di perangkat, yang dikirim hanya teksnya, dan lewat batas token tidak ada yang tersimpan (EXP-7, PRD §8)", async ({
  page,
}) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.setTimeout(180_000);
  const user = await newUser(page, "struk-kuota");
  await seedAiUsage(user, 200_000);
  await page.goto("/expenses");

  await page.getByRole("button", { name: "Catat uang" }).click();
  const sent = page.waitForRequest((request) => request.method() === "POST" && request.headers()["next-action"] !== undefined, {
    timeout: 150_000,
  });
  await page.getByLabel("Dari screenshot atau struk").setInputFiles(path.join(fixtures, "minimarket-miring.jpg"));
  await expect(page.getByRole("heading", { name: "Isi dari gambar" })).toBeVisible();

  // What leaves the phone is the text read from the photo: the total and the
  // day are in it (the photo is tilted and half in shadow, and the engine's
  // own defaults read neither), and the picture itself is not.
  const request = await sent;
  const body = request.postData() ?? "";
  expect(request.headers()["content-type"] ?? "").not.toMatch(/image|multipart/);
  expect(body).toMatch(/TOTAL\s+70[.,]000/);
  expect(body).toContain("18.12.26");
  expect(body).not.toMatch(/JFIF|Exif/);

  await expect(page.getByText("Kuota AI bulan ini sudah habis.", { exact: false })).toBeVisible({ timeout: 120_000 });
  expect(await readRows("ai_usage", `select=id&user_id=eq.${user.id}&feature=eq.receipt`)).toHaveLength(0);
  expect(await readRows("expenses", `select=id&user_id=eq.${user.id}`)).toHaveLength(0);
});

test("foto struk: form terisi total bayar dan harinya, bukan uang tunai, dan belum ada yang tersimpan (EXP-7)", async ({ page }) => {
  test.skip(!realModel, "Memanggil model AI sungguhan; jalankan dengan E2E_REAL_MODEL=1");
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.setTimeout(240_000);
  const user = await newUser(page, "struk-model");
  await page.goto("/expenses");

  await page.getByRole("button", { name: "Catat uang" }).click();
  await page.getByLabel("Dari screenshot atau struk").setInputFiles(path.join(fixtures, "minimarket-miring.jpg"));
  await expect(page.getByRole("heading", { name: "Cek hasil bacaan" })).toBeVisible({ timeout: 200_000 });

  // TOTAL 70.000 on the receipt; TUNAI 100.000 and KEMBALI 30.000 are not the amount.
  // The day is fixed in the photo (18.12.26), and the server drops a day more than a
  // year back (EXP-8), so this test needs a new photo after 2027-12-18.
  await expect(page.getByLabel("Nominal")).toHaveValue(/^70\.?000$/);
  await expect(page.getByLabel("Tanggal")).toHaveValue("2026-12-18");
  await expect(page.getByRole("radio", { name: "Uang keluar" })).toBeChecked();

  // Nothing is written before Simpan.
  expect(await readRows("expenses", `select=id&user_id=eq.${user.id}`)).toHaveLength(0);
});
