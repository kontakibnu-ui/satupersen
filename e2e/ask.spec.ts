import { expect, test, type Page } from "@playwright/test";
import {
  createTestUser,
  daysBefore,
  deleteTestUser,
  jakartaToday,
  localStackIsRunning,
  seedAskUsage,
  seedEntry,
  setPlan,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Tanya diary-mu (PRD.md ASK, DESIGN.md §21) through the real screen and route.
 * The paths that never reach the model (nothing found, a crisis question, a used
 * up day, a bad request) run for real. The drawing of an answer and of a model
 * failure uses a stand-in response for the route, because a real answer would
 * call the paid model; the real route with a stand-in model is proven in
 * src/lib/ask/ask-db.test.ts, and the real model by hand (TASKS.md 7.6).
 */

const today = jakartaToday();
const threeDaysAgo = daysBefore(today, 3);
const fiveDaysAgo = daysBefore(today, 5);
let stackUp = false;
const created: TestUser[] = [];

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();
});

test.afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
});

async function writer(page: Page, label: string, plan: "free" | "premium" = "free"): Promise<TestUser> {
  const user = await createTestUser(label, true);
  created.push(user);

  await seedEntry(user, threeDaysAgo, "Lari pagi di lapangan, lalu belajar kalkulus sampai sore.");
  await seedEntry(user, fiveDaysAgo, "Nonton film di bioskop bersama Rani.");

  if (plan === "premium") {
    await setPlan(user, "premium");
  }

  await signIn(page.context(), user);
  return user;
}

const field = (page: Page) => page.getByLabel("Pertanyaanmu");

test("bagian Tanya diary-mu ada di Riwayat dengan sisa kuota dan cakupan free (ASK-10, DESIGN §21.1)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await writer(page, "ask-bagian");
  await page.goto("/history");

  const section = page.getByRole("region", { name: "Tanya diary-mu" });
  await expect(section).toBeVisible();
  await expect(section.getByText("Sisa 3 dari 3 hari ini")).toBeVisible();
  await expect(section.getByText("Yang dicari 30 hari terakhir. Premium mencari seluruh riwayat.")).toBeVisible();
  await expect(field(page)).toHaveAttribute("maxlength", "300");
  await expect(section.getByRole("button", { name: "Tanya" })).toBeDisabled();
});

test("premium tidak diberi tahu soal batas 30 hari, dan kuotanya 5 (ASK-10)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await writer(page, "ask-premium", "premium");
  await page.goto("/history");

  await expect(page.getByText("Sisa 5 dari 5 hari ini")).toBeVisible();
  await expect(page.getByText("Yang dicari 30 hari terakhir")).toHaveCount(0);
});

test("pertanyaan yang tidak ada jawabannya: kalimat tetap, kuota tidak terpakai, tanpa memanggil AI (ASK-3)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await writer(page, "ask-kosong");
  await page.goto("/history");

  await field(page).fill("Kapan terakhir aku mendaki gunung?");
  await field(page).press("Enter");

  await expect(page.getByText("Aku tidak menemukannya di diary-mu.")).toBeVisible();
  await expect(page.getByText("Sisa 3 dari 3 hari ini")).toBeVisible();
  await expect(page.getByRole("region", { name: "Jawaban" })).toHaveCount(0);
});

test("pertanyaan bertanda krisis menampilkan teks tetap, tanpa catatan jawaban (ASK-5)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await writer(page, "ask-krisis");
  await page.goto("/history");

  await field(page).fill("Aku ingin bunuh diri, apa aku pernah menulis soal ini?");
  await page.getByRole("button", { name: "Tanya" }).click();

  await expect(page.getByText("Yang kamu rasakan terdengar sangat berat")).toBeVisible();
  await expect(page.getByRole("link", { name: "Telepon 119" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Jawaban" })).toHaveCount(0);
  await expect(page.getByText("Sisa 3 dari 3 hari ini")).toBeVisible();
});

test("kuota hari ini habis: pertanyaan ditolak dengan kalimat jelas dan tanpa Coba lagi (ASK-10)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const user = await writer(page, "ask-habis");
  await seedAskUsage(user, today, 3);
  await page.goto("/history");

  await expect(page.getByText("Sudah 3 dari 3 hari ini")).toBeVisible();

  await field(page).fill("Kapan terakhir aku lari?");
  await page.getByRole("button", { name: "Tanya" }).click();

  // The screen's own message, not the route announcer Next adds to every page.
  const alert = page.getByRole("region", { name: "Tanya diary-mu" }).getByRole("alert");
  await expect(alert).toContainText("Kamu sudah bertanya 3 kali hari ini. Besok bisa lagi");
  await expect(alert.getByRole("button", { name: "Coba lagi" })).toHaveCount(0);
});

test("jawaban tampil sebagai teks biasa dengan sumber yang membuka entrinya (ASK-2, PRD §7)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await writer(page, "ask-jawaban");
  await page.route("**/api/ai/ask", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        kind: "answer",
        answer: 'Dari yang kutemukan, kamu lari pagi. <b>tebal</b> [klik](https://contoh.test) <img src=x onerror=alert(1)>',
        sources: [threeDaysAgo],
        left: 2,
      }),
    }),
  );
  await page.goto("/history");

  await field(page).fill("Kapan terakhir aku lari?");
  await page.getByRole("button", { name: "Tanya" }).click();

  const note = page.getByRole("region", { name: "Jawaban" });
  await expect(note).toContainText("Dari yang kutemukan, kamu lari pagi.");
  // Plain text only: nothing the model wrote became markup or a link.
  await expect(note).toContainText("<b>tebal</b>");
  await expect(note.locator("b, img, a")).toHaveCount(0);
  await expect(page.getByText("Sisa 2 dari 3 hari ini")).toBeVisible();

  const source = page.getByRole("link", { name: /^\d+ \w{3}$/ });
  await expect(source).toHaveAttribute("href", `/history?month=${threeDaysAgo.slice(0, 7)}&day=${threeDaysAgo}#entri`);
  await source.click();

  // The entry opens under the calendar and the answer stays where it was.
  await expect(page.getByLabel(/^Tulisan /)).toContainText("Lari pagi di lapangan");
  await expect(note).toBeVisible();
});

test("gagal: kalimat dari server dan Coba lagi bila bisa dicoba lagi (ASK-4)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await writer(page, "ask-gagal");
  let calls = 0;
  await page.route("**/api/ai/ask", (route) => {
    calls += 1;

    return calls === 1
      ? route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({ kind: "error", message: "Jawabannya belum berhasil dibuat, dan kuotamu tidak terpakai. Coba lagi sebentar lagi." }),
        })
      : route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ kind: "none", answer: "Aku tidak menemukannya di diary-mu.", left: 3 }),
        });
  });
  await page.goto("/history");

  await field(page).fill("Kapan terakhir aku lari?");
  await page.getByRole("button", { name: "Tanya" }).click();

  // The screen's own message, not the route announcer Next adds to every page.
  const alert = page.getByRole("region", { name: "Tanya diary-mu" }).getByRole("alert");
  await expect(alert).toContainText("kuotamu tidak terpakai");
  await alert.getByRole("button", { name: "Coba lagi" }).click();

  await expect(page.getByText("Aku tidak menemukannya di diary-mu.")).toBeVisible();
  expect(calls).toBe(2);
});

test("route: tanpa sesi 401, pertanyaan kosong atau lebih dari 300 karakter 400 (ASK-1)", async ({ page, request }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  expect((await request.post("/api/ai/ask", { data: { question: "halo" } })).status()).toBe(401);

  await writer(page, "ask-route");

  expect((await page.request.post("/api/ai/ask", { data: { question: "   " } })).status()).toBe(400);
  expect((await page.request.post("/api/ai/ask", { data: { question: "a".repeat(301) } })).status()).toBe(400);
  expect((await page.request.post("/api/ai/ask", { data: { bukan: "pertanyaan" } })).status()).toBe(400);

  const none = await page.request.post("/api/ai/ask", { data: { question: "Kapan terakhir aku mendaki gunung?" } });
  expect(none.status()).toBe(200);
  expect(await none.json()).toEqual({ kind: "none", answer: "Aku tidak menemukannya di diary-mu.", left: 3 });
});

test("pertanyaan tidak pernah menemukan tulisan orang lain, walau kata kuncinya sama (PRD §7)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  const other = await createTestUser("ask-orang-lain", true);
  created.push(other);
  await seedEntry(other, threeDaysAgo, "Rahasia orang lain: mendaki gunung semeru bersama keluarga.");

  await writer(page, "ask-pemilik");

  const reply = await page.request.post("/api/ai/ask", { data: { question: "Kapan aku mendaki gunung semeru?" } });

  expect(reply.status()).toBe(200);
  expect(await reply.json()).toEqual({ kind: "none", answer: "Aku tidak menemukannya di diary-mu.", left: 3 });
});
