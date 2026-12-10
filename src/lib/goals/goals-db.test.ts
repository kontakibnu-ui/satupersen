import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Tujuan in the real database (PRD.md GOAL-2, GOAL-4 to GOAL-9, GOAL-11):
 * the tables only the server writes, the plan limit, the step rules, and the
 * functions that save a goal, store a day, and mark a suggestion.
 *
 * Runs only against the local Supabase stack, like src/lib/supabase/rls.test.ts:
 * LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_KEY.
 */

const url = process.env.LOCAL_SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY as string;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY as string;

async function isReachable(): Promise<boolean> {
  if (!url || !anonKey || !serviceKey) {
    return false;
  }

  try {
    const response = await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}

const stackIsUp = await isReachable();

const headers = (key: string, token?: string) => ({
  apikey: key,
  Authorization: `Bearer ${token ?? key}`,
  "Content-Type": "application/json",
});

type Reply = { status: number; body: unknown };

async function call(method: string, path: string, key: string, token: string | undefined, payload?: unknown): Promise<Reply> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { ...headers(key, token), Prefer: "return=representation" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
}

const asServer = {
  get: (path: string) => call("GET", path, serviceKey, undefined),
  patch: (path: string, payload: unknown) => call("PATCH", path, serviceKey, undefined, payload),
  rpc: (name: string, payload: unknown) => call("POST", `rpc/${name}`, serviceKey, undefined, payload),
};

const stamp = Date.now();
const users = {
  a: { email: `tujuan-a-${stamp}@example.com`, id: "", token: "" },
  b: { email: `tujuan-b-${stamp}@example.com`, id: "", token: "" },
  c: { email: `tujuan-c-${stamp}@example.com`, id: "", token: "" },
};
const password = "RahasiaUji123!";

async function makeUser(user: { email: string; id: string; token: string }): Promise<void> {
  const created = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: headers(serviceKey),
    body: JSON.stringify({ email: user.email, password, email_confirm: true }),
  });

  if (!created.ok) {
    throw new Error(`Gagal membuat user uji: ${created.status}`);
  }

  user.id = ((await created.json()) as { id: string }).id;

  const signedIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: headers(anonKey),
    body: JSON.stringify({ email: user.email, password }),
  });

  user.token = ((await signedIn.json()) as { access_token: string }).access_token;
}

const designerSteps = [
  { id: null, title: "Selesaikan kursus Figma dasar", target_count: null },
  { id: null, title: "Portofolio 3 studi kasus", target_count: 3 },
  { id: null, title: "Kirim 20 lamaran", target_count: 20 },
];

function saveGoal(
  userId: string,
  goal: string | null,
  title: string,
  steps: unknown[],
  extra: { p_target_month?: string | null; p_resolution_year?: number | null } = {},
): Promise<Reply> {
  return asServer.rpc("save_goal", {
    p_user: userId,
    p_goal: goal,
    p_title: title,
    p_why: null,
    p_target_month: null,
    p_steps: steps,
    ...extra,
  });
}

type StepRow = { id: string; position: number; title: string; target_count: number | null; current_count: number; done_at: string | null };

async function stepsOf(goalId: string): Promise<StepRow[]> {
  const { body } = await asServer.get(
    `goal_steps?select=id,position,title,target_count,current_count,done_at&goal_id=eq.${goalId}&order=position`,
  );
  return body as StepRow[];
}

describe.skipIf(!stackIsUp)("Tujuan di database sungguhan (GOAL)", () => {
  let goalA = "";

  beforeAll(async () => {
    await makeUser(users.a);
    await makeUser(users.b);
    await makeUser(users.c);
  });

  afterAll(async () => {
    for (const user of [users.a, users.b, users.c]) {
      if (user.id) {
        await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: headers(serviceKey) });
      }
    }
  });

  it("user tidak bisa menulis tujuan, langkah, atau jejak sendiri; semua lewat server (GOAL-11)", async () => {
    const goal = await call("POST", "goals", anonKey, users.a.token, { user_id: users.a.id, title: "Langsung dari browser" });
    expect(goal.status).toBeGreaterThanOrEqual(400);

    const saved = await saveGoal(users.a.id, null, "Jadi UI designer di startup", designerSteps);
    expect(saved.status).toBe(200);
    goalA = saved.body as string;

    const step = await call("POST", "goal_steps", anonKey, users.a.token, {
      goal_id: goalA,
      user_id: users.a.id,
      position: 4,
      title: "Langkah selundupan",
    });
    expect(step.status).toBeGreaterThanOrEqual(400);

    const day = await call("POST", "goal_days", anonKey, users.a.token, {
      goal_id: goalA,
      user_id: users.a.id,
      date: "2026-11-29",
      evidence: "Bukti karangan",
    });
    expect(day.status).toBeGreaterThanOrEqual(400);

    const [first] = await stepsOf(goalA);
    const raise = await call("PATCH", `goal_steps?id=eq.${first.id}`, anonKey, users.a.token, { current_count: 99 });
    expect(raise.status === 200 ? raise.body : []).toEqual([]);
  });

  it("pemilik membaca tujuannya, user lain tidak melihat apa pun (uji ganti ID)", async () => {
    const own = await call("GET", `goals?select=id,title&id=eq.${goalA}`, anonKey, users.a.token);
    expect(own.body).toEqual([{ id: goalA, title: "Jadi UI designer di startup" }]);
    expect((await call("GET", `goal_steps?select=id&goal_id=eq.${goalA}`, anonKey, users.a.token)).body).toHaveLength(3);

    expect((await call("GET", `goals?select=id&id=eq.${goalA}`, anonKey, users.b.token)).body).toEqual([]);
    expect((await call("GET", `goal_steps?select=id&goal_id=eq.${goalA}`, anonKey, users.b.token)).body).toEqual([]);
    expect((await call("GET", `goals?select=id&id=eq.${goalA}`, anonKey, undefined)).status).toBeGreaterThanOrEqual(400);
  });

  it("gratis 1 tujuan aktif, arsip tidak memakai slot, premium sampai 5 (GOAL-9)", async () => {
    const second = await saveGoal(users.a.id, null, "Lari 10K tanpa berhenti", [{ id: null, title: "Lari 5K", target_count: null }]);
    expect(second.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(second.body)).toContain("goal_limit_reached");

    // User B fills the free slot, archives it, and makes another; bringing the first back is refused.
    const first = (await saveGoal(users.b.id, null, "Tujuan pertama", [{ id: null, title: "Langkah", target_count: null }])).body as string;
    await asServer.patch(`goals?id=eq.${first}`, { archived_at: new Date().toISOString() });
    const replacement = await saveGoal(users.b.id, null, "Tujuan pengganti", [{ id: null, title: "Langkah", target_count: null }]);
    expect(replacement.status).toBe(200);
    const restore = await asServer.patch(`goals?id=eq.${first}`, { archived_at: null });
    expect(JSON.stringify(restore.body)).toContain("goal_limit_reached");

    await asServer.patch(`profiles?id=eq.${users.b.id}`, { plan: "premium" });
    expect((await asServer.patch(`goals?id=eq.${first}`, { archived_at: null })).status).toBe(200);

    for (const title of ["Tiga", "Empat", "Lima"]) {
      expect((await saveGoal(users.b.id, null, title, [{ id: null, title: "Langkah", target_count: null }])).status).toBe(200);
    }

    const sixth = await saveGoal(users.b.id, null, "Enam", [{ id: null, title: "Langkah", target_count: null }]);
    expect(JSON.stringify(sixth.body)).toContain("goal_limit_reached");
  });

  it("menyimpan ulang tujuan menghapus, mengurutkan, dan menambah langkah dalam satu langkah (GOAL-2)", async () => {
    const [kursus, portofolio, lamaran] = await stepsOf(goalA);

    const saved = await saveGoal(users.a.id, goalA, "Jadi UI designer di startup", [
      { id: lamaran.id, title: "Kirim 20 lamaran", target_count: 20 },
      { id: kursus.id, title: "Selesaikan kursus Figma", target_count: null },
      { id: null, title: "Lolos interview pertama", target_count: null },
    ]);
    expect(saved.status).toBe(200);

    expect((await stepsOf(goalA)).map((step) => [step.position, step.title])).toEqual([
      [1, "Kirim 20 lamaran"],
      [2, "Selesaikan kursus Figma"],
      [3, "Lolos interview pertama"],
    ]);
    expect((await asServer.get(`goal_steps?select=id&id=eq.${portofolio.id}`)).body).toEqual([]);
  });

  it("menolak langkah milik tujuan lain, tujuan user lain, hitungan di bawah kemajuan, dan lebih dari 10 langkah", async () => {
    const [lamaran] = await stepsOf(goalA);
    await asServer.patch(`goal_steps?id=eq.${lamaran.id}`, { current_count: 9 });

    const lowered = await saveGoal(users.a.id, goalA, "Jadi UI designer di startup", [
      { id: lamaran.id, title: "Kirim 5 lamaran", target_count: 5 },
    ]);
    expect(JSON.stringify(lowered.body)).toContain("goal_step_below_progress");
    // Refused as a whole: nothing was deleted on the way.
    expect(await stepsOf(goalA)).toHaveLength(3);

    const foreignGoal = await saveGoal(users.b.id, goalA, "Diambil alih", [{ id: null, title: "x", target_count: null }]);
    expect(JSON.stringify(foreignGoal.body)).toContain("goal_missing");

    const { body: bGoals } = await asServer.get(`goals?select=id&user_id=eq.${users.b.id}&archived_at=is.null&limit=1`);
    const bGoal = (bGoals as { id: string }[])[0].id;
    const foreignStep = await saveGoal(users.b.id, bGoal, "Mencuri langkah", [
      { id: lamaran.id, title: "Langkah orang lain", target_count: 20 },
    ]);
    expect(JSON.stringify(foreignStep.body)).toContain("goal_step_missing");

    const tooMany = await saveGoal(
      users.a.id,
      goalA,
      "Jadi UI designer di startup",
      Array.from({ length: 11 }, (_, index) => ({ id: null, title: `Langkah ${index + 1}`, target_count: null })),
    );
    expect(JSON.stringify(tooMany.body)).toContain("goal_steps_invalid");
  });

  it("langkah berhitungan selesai tepat saat hitungannya tercapai, dan tujuan tercapai saat semua selesai (GOAL-4)", async () => {
    const [lamaran, kursus, interview] = await stepsOf(goalA);

    await asServer.patch(`goal_steps?id=eq.${lamaran.id}`, { current_count: 20 });
    expect((await stepsOf(goalA))[0].done_at).not.toBeNull();

    await asServer.patch(`goal_steps?id=eq.${kursus.id}`, { done_at: new Date().toISOString() });
    await asServer.patch(`goal_steps?id=eq.${interview.id}`, { done_at: new Date().toISOString() });
    const achieved = (await asServer.get(`goals?select=achieved_at&id=eq.${goalA}`)).body as { achieved_at: string | null }[];
    expect(achieved[0].achieved_at).not.toBeNull();

    // Reopening one step takes the goal back, and a counted step below its count is open again.
    await asServer.patch(`goal_steps?id=eq.${lamaran.id}`, { current_count: 19 });
    expect((await stepsOf(goalA))[0].done_at).toBeNull();
    const reopened = (await asServer.get(`goals?select=achieved_at&id=eq.${goalA}`)).body as { achieved_at: string | null }[];
    expect(reopened[0].achieved_at).toBeNull();

    // A checked step never carries a count.
    await asServer.patch(`goal_steps?id=eq.${kursus.id}`, { current_count: 3 });
    expect((await stepsOf(goalA))[1].current_count).toBe(0);
  });

  it("jejak hari: analisa ulang menimpa, tetapi usulan yang sudah ditandai tetap ada (GOAL-5, GOAL-6)", async () => {
    const [lamaran, kursus, interview] = await stepsOf(goalA);
    await asServer.patch(`goal_steps?id=eq.${lamaran.id}`, { current_count: 7 });
    await asServer.patch(`goal_steps?id=eq.${kursus.id}`, { done_at: null });
    await asServer.patch(`goal_steps?id=eq.${interview.id}`, { done_at: null });

    const date = "2026-11-29";
    const first = await asServer.rpc("store_goal_days", {
      p_user: users.a.id,
      p_date: date,
      p_days: [
        {
          goal_id: goalA,
          evidence: "Dua lamaran terkirim.",
          suggestions: [
            { step_id: lamaran.id, to_count: 9 },
            { step_id: kursus.id, to_count: 1 },
          ],
        },
      ],
    });
    expect(first.status).toBeLessThan(300);

    const [day] = (await asServer.get(`goal_days?select=id,evidence,suggestions&goal_id=eq.${goalA}&date=eq.${date}`))
      .body as { id: string; suggestions: { step_id: string; applied_at?: string }[] }[];
    expect(day.suggestions).toHaveLength(2);

    // Marking moves the step and stamps the suggestion; the same mark again is refused.
    expect(
      (await asServer.rpc("mark_goal_suggestion", { p_user: users.a.id, p_day: day.id, p_step: lamaran.id, p_to: 9, p_expected: 7 }))
        .status,
    ).toBeLessThan(300);
    expect((await stepsOf(goalA))[0].current_count).toBe(9);

    const again = await asServer.rpc("mark_goal_suggestion", {
      p_user: users.a.id,
      p_day: day.id,
      p_step: lamaran.id,
      p_to: 9,
      p_expected: 9,
    });
    expect(JSON.stringify(again.body)).toContain("goal_suggestion_missing");

    // Another user's day and a stale count change nothing.
    const foreign = await asServer.rpc("mark_goal_suggestion", { p_user: users.b.id, p_day: day.id, p_step: kursus.id, p_to: 1, p_expected: 0 });
    expect(JSON.stringify(foreign.body)).toContain("goal_day_missing");
    const stale = await asServer.rpc("mark_goal_suggestion", { p_user: users.a.id, p_day: day.id, p_step: kursus.id, p_to: 1, p_expected: 5 });
    expect(JSON.stringify(stale.body)).toContain("goal_suggestion_stale");
    expect((await stepsOf(goalA))[1].done_at).toBeNull();

    // A second analysis of the day: new evidence, the open suggestion replaced, the marked one kept.
    await asServer.rpc("store_goal_days", {
      p_user: users.a.id,
      p_date: date,
      p_days: [{ goal_id: goalA, evidence: "Lamaran dan wawancara.", suggestions: [{ step_id: interview.id, to_count: 1 }] }],
    });
    const [redone] = (await asServer.get(`goal_days?select=evidence,suggestions&goal_id=eq.${goalA}&date=eq.${date}`))
      .body as { evidence: string; suggestions: { step_id: string; applied_at?: string }[] }[];
    expect(redone.evidence).toBe("Lamaran dan wawancara.");
    expect(redone.suggestions.map((item) => [item.step_id, Boolean(item.applied_at)])).toEqual([
      [lamaran.id, true],
      [interview.id, false],
    ]);

    // An analysis that no longer sees the goal keeps the day, because it holds marked progress.
    await asServer.rpc("store_goal_days", { p_user: users.a.id, p_date: date, p_days: [] });
    expect((await asServer.get(`goal_days?select=id&goal_id=eq.${goalA}&date=eq.${date}`)).body).toHaveLength(1);

    // A day without marked progress goes, and a goal of another user is never stored.
    await asServer.rpc("store_goal_days", {
      p_user: users.a.id,
      p_date: "2026-11-28",
      p_days: [{ goal_id: goalA, evidence: "Riset kompetitor.", suggestions: [] }],
    });
    await asServer.rpc("store_goal_days", { p_user: users.a.id, p_date: "2026-11-28", p_days: [] });
    expect((await asServer.get(`goal_days?select=id&goal_id=eq.${goalA}&date=eq.2026-11-28`)).body).toEqual([]);

    await asServer.rpc("store_goal_days", {
      p_user: users.b.id,
      p_date: date,
      p_days: [{ goal_id: goalA, evidence: "Bukan tujuanku.", suggestions: [] }],
    });
    expect((await asServer.get(`goal_days?select=id&user_id=eq.${users.b.id}`)).body).toEqual([]);

    // The owner reads the trail; the other user does not.
    expect((await call("GET", `goal_days?select=id&goal_id=eq.${goalA}`, anonKey, users.a.token)).body).toHaveLength(1);
    expect((await call("GET", `goal_days?select=id&goal_id=eq.${goalA}`, anonKey, users.b.token)).body).toEqual([]);
  });

  it("kebiasaan hanya bisa dikaitkan ke tujuan milik sendiri (GOAL-8)", async () => {
    const habit = await call("POST", "habits", anonKey, users.a.token, { user_id: users.a.id, name: "Latihan Figma" });
    const habitId = (habit.body as { id: string }[])[0].id;

    const linked = await call("PATCH", `habits?id=eq.${habitId}`, anonKey, users.a.token, { goal_id: goalA });
    expect(linked.status).toBe(200);

    const { body: bGoals } = await asServer.get(`goals?select=id&user_id=eq.${users.b.id}&limit=1`);
    const foreign = await call("PATCH", `habits?id=eq.${habitId}`, anonKey, users.a.token, {
      goal_id: (bGoals as { id: string }[])[0].id,
    });
    expect(foreign.status).toBeGreaterThanOrEqual(400);
  });

  it("resolusi: target selalu Desember tahunnya, tahun tersimpan bertahan, bisa dilepas, dan ikut batas plan (GOAL-12)", async () => {
    const run = [{ id: null, title: "Lari 5K tanpa berhenti", target_count: null }];
    const made = await saveGoal(users.c.id, null, "Lari 10K", run, { p_target_month: "2027-03-01", p_resolution_year: 2027 });
    expect(made.status).toBe(200);
    const id = made.body as string;
    const stored = async () => (await asServer.get(`goals?select=resolution_year,target_month&id=eq.${id}`)).body;
    expect(await stored()).toEqual([{ resolution_year: 2027, target_month: "2027-12-01" }]);

    // Saved again while still a resolution: the stored year stays.
    const [step] = await stepsOf(id);
    const kept = [{ id: step.id, title: step.title, target_count: null }];
    expect((await saveGoal(users.c.id, id, "Lari 10K", kept, { p_resolution_year: 2028 })).status).toBe(200);
    expect(await stored()).toEqual([{ resolution_year: 2027, target_month: "2027-12-01" }]);

    // Let go: a plain goal with the target that was sent.
    expect((await saveGoal(users.c.id, id, "Lari 10K", kept, { p_resolution_year: null })).status).toBe(200);
    expect(await stored()).toEqual([{ resolution_year: null, target_month: null }]);

    // The table refuses a resolution whose target is not December of its year.
    const wrong = await asServer.patch(`goals?id=eq.${id}`, { resolution_year: 2027, target_month: "2027-06-01" });
    expect(wrong.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(wrong.body)).toContain("goals_resolution_year");

    // A resolution is an active goal: the free slot is already used.
    const second = await saveGoal(users.c.id, null, "Baca 12 buku", run, { p_resolution_year: 2027 });
    expect(JSON.stringify(second.body)).toContain("goal_limit_reached");
  });

  it("menghapus akun ikut menghapus tujuan, langkah, dan jejaknya (GOAL-11)", async () => {
    await fetch(`${url}/auth/v1/admin/users/${users.a.id}`, { method: "DELETE", headers: headers(serviceKey) });
    users.a.id = "";

    expect((await asServer.get(`goals?select=id&id=eq.${goalA}`)).body).toEqual([]);
    expect((await asServer.get(`goal_steps?select=id&goal_id=eq.${goalA}`)).body).toEqual([]);
    expect((await asServer.get(`goal_days?select=id&goal_id=eq.${goalA}`)).body).toEqual([]);
  });
});
