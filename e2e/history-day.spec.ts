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
  seedDailyPlan,
  seedEntry,
  seedFeltEntry,
  seedSummary,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Riwayat of a past day (PRD.md DIARY-5, DESIGN.md §21.4): how the day felt, its
 * plans, and the summary of its analysis are read under the writing, only for
 * past days, never with a score, and never the analysis of a crisis day.
 */

const today = jakartaToday();
const full = daysBefore(today, 3);
const crisis = daysBefore(today, 5);
const bare = daysBefore(today, 7);
let stackUp = false;
let user: TestUser | undefined;

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();

  if (!stackUp) {
    return;
  }

  user = await createTestUser("riwayat-hari", true);
  await seedFeltEntry(user, full, "Lari pagi lalu belajar kalkulus.", 4, 3);
  await seedDailyPlan(user, full, "Selesaikan bab tiga", { done: true });
  await seedDailyPlan(user, full, "Kirim lamaran kerja");
  await seedSummary(user, full, {
    summary: "Harimu terasa tenang dan terarah.",
    score: 77,
    score_reason: "alasan",
    risk_flag: false,
  });

  await seedFeltEntry(user, crisis, "Hari yang sangat berat.", 1, 1);
  await seedSummary(user, crisis, { summary: "TEKS ANALISA HARI KRISIS", score: null, risk_flag: true });

  await seedEntry(user, bare, "Hanya tulisan, tanpa yang lain.");
  await seedEntry(user, today, "Tulisan hari ini.");
  await seedSummary(user, today, { summary: "Analisa hari ini belum dibaca di Riwayat.", score: 60, score_reason: "alasan" });
});

test.afterAll(async () => {
  if (user) {
    await deleteTestUser(user);
  }
});

async function openDay(page: Page, day: string): Promise<void> {
  await signIn(page.context(), user as TestUser);
  await page.goto(`/history?month=${day.slice(0, 7)}&day=${day}`);
  await expect(page.getByRole("region", { name: /^Tulisan / })).toBeVisible();
}

test("hari lampau: perasaan, rencana beserta statusnya, dan ringkasan analisa (DIARY-5)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await openDay(page, full);

  const details = page.getByRole("region", { name: "Hari itu", exact: true });
  await expect(details.getByRole("listitem").filter({ hasText: "Perasaan" })).toContainText("Baik · Cukup");
  await expect(details.getByRole("listitem").filter({ hasText: "Selesaikan bab tiga" })).toContainText("Selesai");
  await expect(details.getByRole("listitem").filter({ hasText: "Kirim lamaran kerja" })).toContainText("Belum");

  await expect(page.getByRole("region", { name: "Analisa hari itu" })).toContainText("Harimu terasa tenang dan terarah.");
});

test("skor tidak pernah tampil di Riwayat (SCORE-2)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await openDay(page, full);

  await expect(page.getByRole("main")).not.toContainText("77");
  await expect(page.getByRole("main")).not.toContainText(/skor/i);
});

test("hari bertanda krisis: perasaan tetap ada, teks analisanya tidak (PRD §7)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await openDay(page, crisis);

  await expect(page.getByRole("region", { name: "Hari itu", exact: true }).getByRole("listitem").filter({ hasText: "Perasaan" })).toContainText(
    "Berat · Habis",
  );
  await expect(page.getByRole("region", { name: "Analisa hari itu" })).toHaveCount(0);
  await expect(page.getByText("TEKS ANALISA HARI KRISIS")).toHaveCount(0);
});

test("hari yang hanya punya tulisan tidak punya bagian tambahan", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await openDay(page, bare);

  await expect(page.getByRole("region", { name: "Hari itu", exact: true })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Analisa hari itu" })).toHaveCount(0);
});

test("hari ini tidak memakai bagian ini: masih ditulis, dan analisanya dibaca di Hari Ini", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

  await openDay(page, today);

  await expect(page.getByRole("region", { name: "Hari itu", exact: true })).toHaveCount(0);
  await expect(page.getByText("Analisa hari ini belum dibaca di Riwayat.")).toHaveCount(0);
});

for (const viewport of viewports) {
  test(`hari lampau lengkap ${viewport.name}: muat, lolos axe terang dan gelap, target sentuh 44 px (DESIGN §13)`, async ({ page }) => {
    test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");

    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await openDay(page, full);

    for (const colorScheme of colorSchemes) {
      await applyColorScheme(page, colorScheme);
      await expectNoHorizontalScroll(page);
      await expectNoSeriousAxeViolations(page);
    }

    if (viewport.width === 360) {
      await expectTouchTargetsAtLeast44(page);
    }
  });
}
