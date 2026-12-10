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
  seedEntry,
  seedGoal,
  seedGoalDay,
  seedHabit,
  seedSummary,
  setGoalStep,
  setPlan,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Tujuan (PRD.md GOAL, DESIGN.md §17) through the real screens, server actions,
 * and database functions. The daily analysis itself is not called here: its
 * output is stored the way the analysis stores it (store_goal_days), and the
 * model part is proven by `npm run eval:daily`.
 */

const today = jakartaToday();
/** The year a new resolution is for today (GOAL-12): next year from 1 December. */
const resolutionYear = Number(today.slice(0, 4)) + (today.slice(5, 7) === "12" ? 1 : 0);
let stackUp = false;
const created: TestUser[] = [];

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

/** A goal with one checked step done, a portfolio at 1 of 3, and applications at 7 of 20: 56%. */
async function seedDesignerGoal(user: TestUser): Promise<{ goalId: string; stepIds: string[] }> {
  const goal = await seedGoal(
    user,
    "Jadi UI designer di startup",
    [
      { title: "Selesaikan kursus Figma dasar" },
      { title: "Portofolio 3 studi kasus", targetCount: 3 },
      { title: "Kirim 20 lamaran", targetCount: 20 },
    ],
    "Biar tiap hari aku bikin sesuatu yang dipakai banyak orang.",
  );
  await setGoalStep(goal.stepIds[0], { done_at: new Date().toISOString() });
  await setGoalStep(goal.stepIds[1], { current_count: 1 });
  await setGoalStep(goal.stepIds[2], { current_count: 7 });
  return goal;
}

async function seedAnalysedDay(user: TestUser): Promise<void> {
  await seedEntry(user, today, "Siang studi kasus kedua buat portofolio selesai. Malemnya kirim lamaran.");
  await seedSummary(user, today, {
    summary: "Hari yang padat tapi jelas arahnya.",
    strengths: ["Menyelesaikan yang tertunda", "Tetap kirim lamaran"],
    improvements: ["Tidur lebih awal", "Sisihkan waktu istirahat"],
    tomorrow_tip: "Rapikan studi kasus di Figma 30 menit.",
    ai_dimension_score: 8,
    score: 72,
    score_reason: "Studi kasus kedua selesai.",
  });
}

test("Tujuan baru dari halaman Kebiasaan: tampil di daftar dan halamannya, persen dari langkah (GOAL-1, GOAL-2, GOAL-4, GOAL-7)", async ({
  page,
}) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tujuan-baru");
  await openAs(page, user, "/habits");

  await expect(page.getByRole("heading", { level: 1, name: "Tujuan & Kebiasaan" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Belum ada tujuan" })).toBeVisible();
  await page.getByRole("link", { name: "Tulis tujuanmu" }).click();
  await expect(page).toHaveURL(/\/habits\/goals\/new$/);

  // A form without steps is refused before it reaches the server.
  await page.getByLabel("Tujuanmu").fill("Jadi UI designer di startup");
  await page.getByRole("button", { name: "Simpan tujuan" }).click();
  await expect(page.getByText("Tulis minimal satu langkah.")).toBeVisible();

  await page.getByLabel("Langkah 1", { exact: true }).fill("Selesaikan kursus Figma dasar");
  await page.getByRole("button", { name: "Tambah langkah" }).click();
  await page.getByLabel("Langkah 2", { exact: true }).fill("Kirim 20 lamaran");
  await page.getByLabel("Hitungan langkah 2").fill("20");
  await page.getByRole("button", { name: "Simpan tujuan" }).click();

  await expect(page).toHaveURL(/\/habits\/goals\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Jadi UI designer di startup" })).toBeVisible();
  const progress = page.getByRole("region", { name: "Kemajuan" });
  await expect(progress).toContainText("0%");
  await expect(page.getByText("0 dari 2 selesai")).toBeVisible();

  // A checked step: (1 + 0) / 2 = 50%.
  await tapAndSave(page, page.getByRole("checkbox", { name: /Selesaikan kursus Figma dasar/ }));
  await page.reload();
  await expect(progress).toContainText("50%");

  // A counted step, set in its sheet: (1 + 2/20) / 2 = 55%.
  await page.getByRole("button", { name: /Kirim 20 lamaran.*0 dari 20/ }).click();
  const sheet = page.getByRole("dialog", { name: "Ubah langkah" });
  await sheet.getByRole("button", { name: "Tambah satu" }).click();
  await sheet.getByRole("button", { name: "Tambah satu" }).click();
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));
  await page.reload();
  await expect(progress).toContainText("55%");
  await expect(page.getByText("2 dari 20", { exact: true })).toBeVisible();

  await page.goto("/habits");
  const row = page.getByRole("link", { name: /Jadi UI designer di startup/ });
  await expect(row).toContainText("55%");
  await expect(row).toContainText("Belum ada hari bergerak");
});

test("Batas tujuan: gratis 1, premium bisa menambah (GOAL-9)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tujuan-batas");
  await seedGoal(user, "Tujuan pertama", [{ title: "Langkah satu" }]);
  await openAs(page, user, "/habits");

  await expect(page.getByText("Paket gratis memuat 1 tujuan aktif.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Tujuan baru" })).toHaveCount(0);

  await page.goto("/habits/goals/new");
  await expect(page.getByText("Paket gratis memuat 1 tujuan aktif, dan kamu sudah memakainya.")).toBeVisible();
  await expect(page.getByLabel("Tujuanmu")).toHaveCount(0);

  await setPlan(user, "premium");
  await page.goto("/habits");
  await expect(page.getByRole("link", { name: "Tujuan baru" })).toBeVisible();
});

test("Resolusi tahunan: dibuat dari form, dikelompokkan per tahun dengan ringkasannya, bisa dilepas (GOAL-12)", async ({
  page,
}) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tujuan-resolusi");
  await setPlan(user, "premium");
  await seedGoal(user, "Rapikan kamar kos", [{ title: "Buang barang tak terpakai" }]);
  await openAs(page, user, "/habits/goals/new");

  await page.getByLabel("Tujuanmu").fill("Lari 10K tanpa berhenti");
  await page.getByLabel("Langkah 1", { exact: true }).fill("Lari 3 kali seminggu");
  await page.getByLabel("Target waktu").fill(`${resolutionYear}-03`);
  await page.getByRole("checkbox", { name: `Jadikan resolusi ${resolutionYear}` }).check();
  await expect(page.getByText(`Target Desember ${resolutionYear}`)).toBeVisible();
  await expect(page.getByLabel("Target waktu")).toHaveCount(0);
  await page.getByRole("button", { name: "Simpan tujuan" }).click();

  await expect(page).toHaveURL(/\/habits\/goals\/[0-9a-f-]{36}$/);
  const goalId = page.url().split("/").pop() as string;
  await expect(page.getByText(`Resolusi ${resolutionYear}, sejak`)).toBeVisible();
  expect(await readRows("goals", `select=resolution_year,target_month&id=eq.${goalId}`)).toEqual([
    { resolution_year: resolutionYear, target_month: `${resolutionYear}-12-01` },
  ]);

  await page.goto("/habits");
  await expect(page.getByRole("heading", { level: 3, name: `Resolusi ${resolutionYear}` })).toBeVisible();
  await expect(page.getByText("Belum tercapai, belum ada hari bergerak")).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Tujuan lain" })).toBeVisible();

  // A day the analysis saw it move counts in the year's sentence.
  await seedGoalDay(user, goalId, today, "Lari pagi 3 km tanpa berhenti.");
  await page.reload();
  await expect(page.getByText("Belum tercapai, 1 hari bergerak")).toBeVisible();

  // The edit form keeps it a resolution; letting it go makes it a plain goal again.
  await page.goto(`/habits/goals/${goalId}/edit`);
  const choice = page.getByRole("checkbox", { name: `Jadikan resolusi ${resolutionYear}` });
  await expect(choice).toBeChecked();
  await choice.uncheck();
  await expect(page.getByLabel("Target waktu")).toHaveValue("");
  await page.getByRole("button", { name: "Simpan", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/habits/goals/${goalId}$`));
  await page.goto("/habits");
  await expect(page.getByRole("heading", { name: `Resolusi ${resolutionYear}` })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Tujuan lain" })).toHaveCount(0);
});

test("Hari Ini: Tandai menaikkan langkah dan persen, dan bertahan setelah muat ulang (GOAL-6)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tujuan-tandai");
  const { goalId, stepIds } = await seedDesignerGoal(user);
  await seedAnalysedDay(user);
  await seedGoalDay(user, goalId, today, "Studi kasus kedua masuk portofolio.", [{ stepId: stepIds[1], toCount: 2 }]);
  await openAs(page, user, "/today");

  await expect(page.getByRole("heading", { name: "Tujuanmu hari ini" })).toBeVisible();
  await expect(page.getByText("Studi kasus kedua masuk portofolio.", { exact: true })).toBeVisible();
  await expect(page.getByText("Jadi 2 dari 3, sebelumnya 1")).toBeVisible();
  // (1 + 1/3 + 7/20) / 3 = 56%, and with the portfolio at 2 of 3, 67%.
  await expect(page.getByText("Kalau ditandai, tujuan ini naik dari 56% ke 67%.")).toBeVisible();

  await tapAndSave(page, page.getByRole("button", { name: "Tandai Portofolio 3 studi kasus" }));
  await expect(page.getByText("Tercatat", { exact: true })).toBeVisible();
  await expect(page.getByText("Tercatat. Tujuan ini sekarang 67%.")).toBeVisible();

  const [step] = await readRows<{ current_count: number }>("goal_steps", `select=current_count&id=eq.${stepIds[1]}`);
  expect(step.current_count).toBe(2);

  await page.reload();
  await expect(page.getByText("Tercatat", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tandai Portofolio 3 studi kasus" })).toHaveCount(0);

  await page.goto("/habits");
  await expect(page.getByRole("link", { name: /Jadi UI designer di startup/ })).toContainText(
    "1 hari bergerak, 1 langkah naik hari ini",
  );
});

test("Halaman tujuan: jejak menaut ke Riwayat, usulan lama bisa ditandai, arsip menghapus dari daftar (GOAL-7)", async ({
  page,
}) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tujuan-jejak");
  const { goalId, stepIds } = await seedDesignerGoal(user);
  const yesterday = daysBefore(today, 1);
  await seedGoalDay(user, goalId, yesterday, "Kirim tiga lamaran.", [{ stepId: stepIds[2], toCount: 10 }]);
  await openAs(page, user, `/habits/goals/${goalId}`);

  await expect(page.getByText("Biar tiap hari aku bikin sesuatu yang dipakai banyak orang.")).toBeVisible();
  const trail = page.getByRole("link", { name: /Kirim tiga lamaran/ });
  await expect(trail).toHaveAttribute("href", `/history?month=${yesterday.slice(0, 7)}&day=${yesterday}#entri`);

  await tapAndSave(page, page.getByRole("button", { name: /Tandai: kirim 20 lamaran jadi 10 dari 20/ }));
  await expect(page.getByText("Kirim 20 lamaran jadi 10 dari 20")).toBeVisible();
  await expect(page.getByRole("button", { name: /Tandai:/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Arsipkan tujuan" }).click();
  await page.getByRole("button", { name: "Ya, arsipkan" }).click();
  await expect(page).toHaveURL(/\/habits$/);
  await expect(page.getByRole("heading", { name: "Belum ada tujuan" })).toBeVisible();

  const [goal] = await readRows<{ archived_at: string | null }>("goals", `select=archived_at&id=eq.${goalId}`);
  expect(goal.archived_at).not.toBeNull();
});

test("Kebiasaan pendukung: dikaitkan dari halaman tujuan (GOAL-8)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("tujuan-kebiasaan");
  const { goalId } = await seedDesignerGoal(user);
  const habitId = await seedHabit(user, "Latihan Figma 30 menit", "Aku orang yang terus belajar desain");
  await openAs(page, user, `/habits/goals/${goalId}`);

  await expect(page.getByText("0 kebiasaan")).toBeVisible();
  await page.getByRole("button", { name: "Kaitkan kebiasaan" }).click();
  const sheet = page.getByRole("dialog", { name: "Kaitkan kebiasaan" });
  await sheet.getByRole("checkbox", { name: "Latihan Figma 30 menit" }).check();
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));

  await expect(page.getByText("1 kebiasaan")).toBeVisible();
  await expect(page.getByText("Aku orang yang terus belajar desain")).toBeVisible();
  const [habit] = await readRows<{ goal_id: string | null }>("habits", `select=goal_id&id=eq.${habitId}`);
  expect(habit.goal_id).toBe(goalId);
});

/* Layout and accessibility (DESIGN.md §13) for every new screen and state. */

let shown: TestUser | undefined;
let blank: TestUser | undefined;
let shownGoal = "";
let resolute: TestUser | undefined;
let resoluteGoal = "";

test.describe("tata letak Tujuan", () => {
  test.beforeAll(async () => {
    if (!stackUp) {
      return;
    }

    shown = await newUser("tujuan-tampil");
    blank = await newUser("tujuan-kosong");
    const { goalId, stepIds } = await seedDesignerGoal(shown);
    shownGoal = goalId;
    await seedAnalysedDay(shown);
    await seedGoalDay(shown, goalId, today, "Studi kasus kedua selesai, dua lamaran terkirim.", [
      { stepId: stepIds[1], toCount: 2 },
      { stepId: stepIds[2], toCount: 9 },
    ]);
    await seedGoalDay(shown, goalId, daysBefore(today, 2), "Latihan auto layout di Figma 40 menit.");

    resolute = await newUser("tujuan-resolusi-tampil");
    await setPlan(resolute, "premium");
    const reading = await seedGoal(resolute, "Baca 12 buku setahun", [{ title: "Buku", targetCount: 12 }], null, resolutionYear);
    resoluteGoal = reading.goalId;
    await seedGoal(resolute, "Lari 10K tanpa berhenti", [{ title: "Lari 3 kali seminggu" }], null, resolutionYear);
    await seedGoal(resolute, "Rapikan kamar kos", [{ title: "Buang barang tak terpakai" }]);
    await seedGoalDay(resolute, reading.goalId, today, "Selesai membaca buku kedua.");
  });

  const scenarios = [
    { name: "kebiasaan-dengan-tujuan", user: () => shown, path: () => "/habits" },
    { name: "kebiasaan-tanpa-tujuan", user: () => blank, path: () => "/habits" },
    { name: "kebiasaan-dengan-resolusi", user: () => resolute, path: () => "/habits" },
    { name: "ubah-resolusi", user: () => resolute, path: () => `/habits/goals/${resoluteGoal}/edit` },
    { name: "tujuan-baru", user: () => blank, path: () => "/habits/goals/new" },
    { name: "halaman-tujuan", user: () => shown, path: () => `/habits/goals/${shownGoal}` },
    { name: "ubah-tujuan", user: () => shown, path: () => `/habits/goals/${shownGoal}/edit` },
    { name: "hari-ini-tujuan", user: () => shown, path: () => "/today" },
  ];

  for (const scenario of scenarios) {
    for (const viewport of viewports) {
      test(`${scenario.name} ${viewport.name}: fits and passes axe in light and dark`, async ({ page }) => {
        test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
        const user = scenario.user() as TestUser;

        await openAs(page, user, scenario.path(), viewport.width, viewport.height);
        await expect(page.getByRole("heading", { name: "Halaman ini belum bisa dibuka" })).toHaveCount(0);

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
      await expectTouchTargetsAtLeast44(page);
    });
  }
});
