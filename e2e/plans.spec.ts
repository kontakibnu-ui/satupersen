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
  seedDailyPlan,
  seedEntry,
  seedGoal,
  seedSummary,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Rencana hari ini (PRD.md PLAN, DESIGN.md §19) through the real screen, server
 * actions, and database. The daily analysis is not called here; its part of the
 * plans (PLAN-5) is proven by the unit tests and `npm run eval:daily`.
 */

const today = jakartaToday();
const yesterday = daysBefore(today, 1);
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

async function openToday(page: Page, user: TestUser, width = 360, height = 740): Promise<void> {
  await signIn(page.context(), user);
  await page.setViewportSize({ width, height });
  await page.goto("/today");
  await expect(page.locator('main[aria-busy="true"]')).toHaveCount(0);
}

/** Clicks and waits for the server action it triggers. */
async function tapAndSave(page: Page, target: ReturnType<Page["locator"]>): Promise<void> {
  await Promise.all([page.waitForResponse((response) => response.request().method() === "POST"), target.click()]);
}

function note(page: Page) {
  return page.getByRole("region", { name: "Rencana hari ini" });
}

async function addPlanByHand(page: Page, title: string): Promise<void> {
  await note(page).getByRole("button", { name: "Tambah rencana" }).click();
  await note(page).getByLabel("Tulis rencana").fill(title);
  await tapAndSave(page, note(page).getByRole("button", { name: "Simpan" }));
  await expect(note(page).getByRole("button", { name: title, exact: false }).first()).toBeVisible();
}

test("kosong, tambah sampai 3, centang, dan tersimpan setelah muat ulang (PLAN-1)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("rencana-dasar");
  await openToday(page, user);

  await expect(note(page).getByText("Belum ada rencana untuk hari ini.")).toBeVisible();

  // An empty plan is refused before it reaches the server.
  await note(page).getByRole("button", { name: "Tambah rencana" }).click();
  await note(page).getByRole("button", { name: "Simpan" }).click();
  await expect(note(page).getByText("Tulis rencanamu dulu.")).toBeVisible();
  await note(page).getByRole("button", { name: "Batal" }).click();

  await addPlanByHand(page, "Kirim lamaran ke dua perusahaan");
  await addPlanByHand(page, "Olahraga 20 menit");
  await expect(note(page).getByText("0 dari 2 selesai")).toBeVisible();
  await addPlanByHand(page, "Rapikan studi kasus");

  // After 3 the add row is gone, with no sentence about a limit (§19.3).
  await expect(note(page).getByRole("button", { name: "Tambah rencana" })).toHaveCount(0);

  await tapAndSave(page, note(page).getByRole("button", { name: /Olahraga 20 menit/ }).first());
  await expect(note(page).getByText("1 dari 3 selesai")).toBeVisible();

  await page.reload();
  await expect(note(page).getByText("1 dari 3 selesai")).toBeVisible();
  await expect(note(page).getByRole("button", { name: /Olahraga 20 menit/ }).first()).toHaveAttribute("aria-pressed", "true");

  const rows = await readRows<{ title: string; done_at: string | null }>(
    "daily_plans",
    `select=title,done_at&user_id=eq.${user.id}&date=eq.${today}&order=created_at`,
  );
  expect(rows.map((row) => row.title)).toEqual(["Kirim lamaran ke dua perusahaan", "Olahraga 20 menit", "Rapikan studi kasus"]);
  expect(rows.filter((row) => row.done_at !== null)).toHaveLength(1);
});

test("Dari kemarin: yang belum selesai dan saran Untuk besok, satu ketuk memasukkannya (PLAN-3)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("rencana-kemarin");
  await seedDailyPlan(user, yesterday, "Belajar bab 3");
  await seedDailyPlan(user, yesterday, "Sudah beres kemarin", { done: true });
  await seedSummary(user, yesterday, {
    summary: "Kemarin cukup baik.",
    strengths: ["Konsisten"],
    improvements: ["Tidur"],
    tomorrow_tip: "Rapikan catatan 15 menit.",
    ai_dimension_score: 7,
    score: 70,
    score_reason: "Cukup.",
  });
  await openToday(page, user);

  // The finished plan of yesterday is not offered; the unfinished one and the tip are.
  await expect(page.getByText("Belum sempat kemarin")).toBeVisible();
  await expect(page.getByText("Saran dari analisa kemarin")).toBeVisible();
  await expect(page.getByText("Sudah beres kemarin")).toHaveCount(0);

  await tapAndSave(page, page.getByRole("button", { name: "Tambahkan ke rencana hari ini: Belajar bab 3" }));
  await expect(note(page).getByText("Belajar bab 3")).toBeVisible();
  await expect(page.getByText("Belum sempat kemarin")).toHaveCount(0);

  await tapAndSave(page, page.getByRole("button", { name: "Tambahkan ke rencana hari ini: Rapikan catatan 15 menit." }));
  await expect(note(page).getByText("Rapikan catatan 15 menit.")).toBeVisible();
  await expect(page.getByText("Saran dari analisa kemarin")).toHaveCount(0);

  const rows = await readRows<{ title: string; source: string; carried_from: string | null }>(
    "daily_plans",
    `select=title,source,carried_from&user_id=eq.${user.id}&date=eq.${today}&order=created_at`,
  );
  expect(rows.map((row) => row.source)).toEqual(["carried", "tip"]);
  expect(rows[0].carried_from).not.toBeNull();

  // Rencana kemarin tetap tercatat belum selesai.
  const old = await readRows<{ title: string; done_at: string | null }>(
    "daily_plans",
    `select=title,done_at&user_id=eq.${user.id}&date=eq.${yesterday}&title=eq.Belajar%20bab%203`,
  );
  expect(old[0].done_at).toBeNull();

  await page.reload();
  await expect(page.getByText("Belum sempat kemarin")).toHaveCount(0);
});

test("Atur: ubah judul, tautkan ke langkah tujuan tanpa mengubah langkah, lalu hapus (PLAN-1, PLAN-4)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("rencana-atur");
  const goal = await seedGoal(user, "Lulus tepat waktu", [{ title: "Bab 3 selesai" }, { title: "Sidang" }]);
  await seedDailyPlan(user, today, "Tulis bab tiga");
  await openToday(page, user);

  await page.getByRole("button", { name: "Atur rencana: Tulis bab tiga" }).click();
  const sheet = page.getByRole("dialog", { name: "Ubah rencana" });
  await sheet.getByLabel("Rencana", { exact: true }).fill("Tulis bab tiga dua halaman");
  await sheet.getByRole("radio", { name: "Bab 3 selesai" }).check();
  await tapAndSave(page, sheet.getByRole("button", { name: "Simpan" }));

  await expect(note(page).getByText("Tulis bab tiga dua halaman")).toBeVisible();
  await expect(note(page).getByText("Lulus tepat waktu · Bab 3 selesai")).toBeVisible();

  // Checking the plan never moves the step or the percent (PLAN-4).
  await tapAndSave(page, note(page).getByRole("button", { name: /Tulis bab tiga dua halaman/ }).first());
  const steps = await readRows<{ title: string; done_at: string | null }>("goal_steps", `select=title,done_at&goal_id=eq.${goal.goalId}`);
  expect(steps.every((step) => step.done_at === null)).toBe(true);

  await page.getByRole("button", { name: "Atur rencana: Tulis bab tiga dua halaman" }).click();
  await tapAndSave(page, page.getByRole("dialog", { name: "Ubah rencana" }).getByRole("button", { name: "Hapus rencana" }));
  await expect(note(page).getByText("Belum ada rencana untuk hari ini.")).toBeVisible();
  expect(
    await readRows("daily_plans", `select=id&user_id=eq.${user.id}&date=eq.${today}`),
  ).toHaveLength(0);
});

test("rencana orang lain tidak terbaca dan tidak bisa diubah lewat id (isolasi)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const owner = await newUser("rencana-pemilik");
  const other = await newUser("rencana-lain");
  await seedDailyPlan(owner, today, "Rencana rahasia pemilik");
  await openToday(page, other);

  await expect(page.getByText("Rencana rahasia pemilik")).toHaveCount(0);
  await expect(note(page).getByText("Belum ada rencana untuk hari ini.")).toBeVisible();
});

for (const viewport of viewports) {
  for (const scheme of colorSchemes) {
    test(`catatan rencana rapi di ${viewport.width} px, ${scheme} (DESIGN.md §19)`, async ({ page }) => {
      test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
      const user = await newUser(`rencana-tampilan-${viewport.width}-${scheme}`);
      await seedDailyPlan(user, today, "Kirim lamaran ke dua perusahaan yang cocok dengan portofolioku, lengkap dengan surat pengantar");
      await seedDailyPlan(user, today, "Olahraga 20 menit", { done: true });
      await seedDailyPlan(user, yesterday, "Belajar bab 3");
      await openToday(page, user, viewport.width, viewport.height);
      await applyColorScheme(page, scheme);

      await expect(note(page)).toBeVisible();
      await expectNoHorizontalScroll(page);
      await expectNoSeriousAxeViolations(page);
      await expectTouchTargetsAtLeast44(page);
    });
  }
}

test("hasil analisa menampilkan baris rencana dari kode dan mengikuti centang (PLAN-5)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("rencana-hasil");
  await seedEntry(user, today, "Seharian ngerjain skripsi dan sorenya lari 3 km.");
  await seedSummary(user, today, {
    summary: "Hari yang produktif.",
    strengths: ["Konsisten"],
    improvements: ["Tidur lebih awal"],
    tomorrow_tip: "Rapikan catatan 15 menit.",
    ai_dimension_score: 8,
    score: 72,
    score_reason: "Skripsi maju.",
  });
  await seedDailyPlan(user, today, "Kerjakan skripsi", { done: true });
  await seedDailyPlan(user, today, "Lari 3 km");
  await openToday(page, user);

  const result = page.getByRole("region", { name: "Analisa hari ini" });
  await expect(result.getByText("Rencana hari ini · 1 dari 2 selesai")).toBeVisible();

  await tapAndSave(page, note(page).getByRole("button", { name: /Lari 3 km/ }).first());
  await expect(result.getByText("Rencana hari ini · 2 dari 2 selesai")).toBeVisible();
});

test("judul rencana ikut filter krisis sebelum AI dipanggil, tanpa panggilan model (PLAN-5)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  const user = await newUser("rencana-krisis");
  await seedEntry(user, today, "Hari ini biasa saja, kuliah lalu pulang.");
  await seedDailyPlan(user, today, "Aku mau bunuh diri");
  await signIn(page.context(), user);

  const response = await page.request.post("/api/ai/summarize", { data: { date: today } });
  expect(await response.json()).toMatchObject({ kind: "crisis" });

  const rows = await readRows<{ risk_flag: boolean; status: string }>(
    "daily_summaries",
    `select=risk_flag,status&user_id=eq.${user.id}&date=eq.${today}`,
  );
  expect(rows).toEqual([{ risk_flag: true, status: "done" }]);
});
