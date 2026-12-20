import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Rencana hari ini in the real database (PRD.md PLAN-1, PLAN-4, PLAN-7): the
 * table only the server writes, the limit of 3 a day, the slot reuse, and the
 * pointer to a goal step of the same user only.
 *
 * Runs only against the local Supabase stack, like src/lib/goals/goals-db.test.ts:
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
  del: (path: string) => call("DELETE", path, serviceKey, undefined),
  rpc: (name: string, payload: unknown) => call("POST", `rpc/${name}`, serviceKey, undefined, payload),
};

const stamp = Date.now();
const users = {
  a: { email: `rencana-a-${stamp}@example.com`, id: "", token: "" },
  b: { email: `rencana-b-${stamp}@example.com`, id: "", token: "" },
};
const password = "RahasiaUji123!";
const day = "2026-12-11";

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

function addPlan(
  userId: string,
  title: string,
  extra: { p_date?: string; p_goal_step?: string | null; p_source?: string; p_carried_from?: string | null } = {},
): Promise<Reply> {
  return asServer.rpc("add_daily_plan", {
    p_user: userId,
    p_date: day,
    p_title: title,
    p_goal_step: null,
    p_source: "manual",
    p_carried_from: null,
    ...extra,
  });
}

type PlanRow = { id: string; position: number; title: string; goal_step_id: string | null; carried_from: string | null };

async function plansOf(userId: string, date = day): Promise<PlanRow[]> {
  const { body } = await asServer.get(
    `daily_plans?select=id,position,title,goal_step_id,carried_from&user_id=eq.${userId}&date=eq.${date}&order=position`,
  );
  return body as PlanRow[];
}

describe.skipIf(!stackIsUp)("Rencana hari ini di database sungguhan (PLAN)", () => {
  beforeAll(async () => {
    await makeUser(users.a);
    await makeUser(users.b);
  });

  afterAll(async () => {
    for (const user of [users.a, users.b]) {
      if (user.id) {
        await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: headers(serviceKey) });
      }
    }
  });

  it("user tidak bisa menulis rencana sendiri; semua lewat server (PLAN-1)", async () => {
    const direct = await call("POST", "daily_plans", anonKey, users.a.token, {
      user_id: users.a.id,
      date: day,
      position: 1,
      title: "Langsung dari browser",
    });
    expect(direct.status).toBeGreaterThanOrEqual(400);

    const viaFunction = await call("POST", "rpc/add_daily_plan", anonKey, users.a.token, {
      p_user: users.a.id,
      p_date: day,
      p_title: "Lewat fungsi",
      p_goal_step: null,
      p_source: "manual",
      p_carried_from: null,
    });
    expect(viaFunction.status).toBeGreaterThanOrEqual(400);
    expect(await plansOf(users.a.id)).toEqual([]);
  });

  it("paling banyak 3 rencana sehari, yang keempat ditolak (PLAN-1)", async () => {
    for (const title of ["Satu", "Dua", "Tiga"]) {
      expect((await addPlan(users.a.id, title)).status).toBe(200);
    }

    const fourth = await addPlan(users.a.id, "Empat");
    expect(fourth.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(fourth.body)).toContain("plan_limit_reached");
    expect((await plansOf(users.a.id)).map((plan) => plan.position)).toEqual([1, 2, 3]);

    // Hari lain tidak ikut terhitung.
    expect((await addPlan(users.a.id, "Besok", { p_date: "2026-12-12" })).status).toBe(200);
  });

  it("database juga menolak slot ke-4 dan judul kosong atau terlalu panjang bila ditulis langsung", async () => {
    const slot = await call("POST", "daily_plans", serviceKey, undefined, {
      user_id: users.a.id,
      date: day,
      position: 4,
      title: "Slot empat",
    });
    expect(slot.status).toBeGreaterThanOrEqual(400);

    const empty = await call("POST", "daily_plans", serviceKey, undefined, {
      user_id: users.b.id,
      date: day,
      position: 1,
      title: "",
    });
    expect(empty.status).toBeGreaterThanOrEqual(400);

    const long = await call("POST", "daily_plans", serviceKey, undefined, {
      user_id: users.b.id,
      date: day,
      position: 1,
      title: "x".repeat(121),
    });
    expect(long.status).toBeGreaterThanOrEqual(400);
  });

  it("dua permintaan serentak tidak melewati batas 3", async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) => addPlan(users.b.id, `Serentak ${index}`)),
    );

    expect(results.filter((reply) => reply.status === 200)).toHaveLength(3);
    expect(await plansOf(users.b.id)).toHaveLength(3);
  });

  it("rencana yang dihapus melepas slotnya, rencana baru memakai slot terendah yang kosong", async () => {
    const [first, second] = await plansOf(users.a.id);
    expect((await asServer.del(`daily_plans?id=eq.${first.id}`)).status).toBe(200);

    const added = await addPlan(users.a.id, "Pengganti");
    expect(added.status).toBe(200);

    const after = await plansOf(users.a.id);
    expect(after).toHaveLength(3);
    expect(after.find((plan) => plan.title === "Pengganti")?.position).toBe(first.position);
    expect(after.find((plan) => plan.id === second.id)).toBeDefined();
  });

  it("pemilik membaca rencananya, user lain tidak melihat apa pun (uji ganti ID)", async () => {
    const own = await call("GET", `daily_plans?select=id,title&user_id=eq.${users.a.id}&date=eq.${day}`, anonKey, users.a.token);
    expect((own.body as unknown[]).length).toBe(3);

    const other = await call("GET", `daily_plans?select=id,title&user_id=eq.${users.a.id}`, anonKey, users.b.token);
    expect(other.body).toEqual([]);

    const anonymous = await call("GET", `daily_plans?select=id`, anonKey, undefined);
    expect(anonymous.status === 200 ? anonymous.body : []).toEqual([]);
  });

  it("rencana hanya bisa menunjuk langkah tujuan milik user yang sama (PLAN-4)", async () => {
    const goal = await asServer.rpc("save_goal", {
      p_user: users.a.id,
      p_goal: null,
      p_title: "Tujuan uji rencana",
      p_why: null,
      p_target_month: null,
      p_steps: [
        { id: null, title: "Langkah satu", target_count: null },
        { id: null, title: "Langkah dua", target_count: 3 },
      ],
    });
    expect(goal.status).toBe(200);

    const steps = (
      await asServer.get(`goal_steps?select=id,position&goal_id=eq.${goal.body as string}&order=position`)
    ).body as { id: string; position: number }[];

    // Milik user lain: ditolak oleh kunci asing gabungan.
    const foreign = await addPlan(users.b.id, "Menunjuk langkah orang", { p_date: "2026-12-13", p_goal_step: steps[0].id });
    expect(foreign.status).toBeGreaterThanOrEqual(400);

    const own = await addPlan(users.a.id, "Menunjuk langkah sendiri", { p_date: "2026-12-13", p_goal_step: steps[0].id });
    expect(own.status).toBe(200);

    // Mencentang rencana tidak mengubah langkah (PLAN-4).
    expect(
      (await asServer.patch(`daily_plans?id=eq.${own.body as string}`, { done_at: new Date().toISOString() })).status,
    ).toBe(200);
    const stepNow = (await asServer.get(`goal_steps?select=done_at,current_count&id=eq.${steps[0].id}`)).body as {
      done_at: string | null;
    }[];
    expect(stepNow[0].done_at).toBeNull();

    // Langkah dihapus (simpan tujuan tanpa langkah itu): tautan lepas, rencana tetap.
    const rest = await asServer.rpc("save_goal", {
      p_user: users.a.id,
      p_goal: goal.body as string,
      p_title: "Tujuan uji rencana",
      p_why: null,
      p_target_month: null,
      p_steps: [{ id: steps[1].id, title: "Langkah dua", target_count: 3 }],
    });
    expect(rest.status).toBe(200);

    const kept = await plansOf(users.a.id, "2026-12-13");
    expect(kept).toHaveLength(1);
    expect(kept[0].goal_step_id).toBeNull();
  });

  it("rencana yang disalin menyimpan asalnya, dan asal yang terhapus hanya melepas tautan (PLAN-3)", async () => {
    const origin = await addPlan(users.a.id, "Asal", { p_date: "2026-12-14" });
    const copy = await addPlan(users.a.id, "Asal", {
      p_date: "2026-12-15",
      p_source: "carried",
      p_carried_from: origin.body as string,
    });
    expect(copy.status).toBe(200);

    const bad = await addPlan(users.b.id, "Menyalin milik orang", {
      p_date: "2026-12-15",
      p_source: "carried",
      p_carried_from: origin.body as string,
    });
    expect(bad.status).toBeGreaterThanOrEqual(400);

    expect((await asServer.del(`daily_plans?id=eq.${origin.body as string}`)).status).toBe(200);
    const [after] = await plansOf(users.a.id, "2026-12-15");
    expect(after.carried_from).toBeNull();
  });

  it("menghapus akun ikut menghapus rencananya (PLAN-7)", async () => {
    const doomed = { email: `rencana-hapus-${stamp}@example.com`, id: "", token: "" };
    await makeUser(doomed);
    expect((await addPlan(doomed.id, "Akan hilang")).status).toBe(200);

    const removed = await fetch(`${url}/auth/v1/admin/users/${doomed.id}`, { method: "DELETE", headers: headers(serviceKey) });
    expect(removed.ok).toBe(true);
    expect(await plansOf(doomed.id)).toEqual([]);
  });
});
