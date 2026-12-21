import { createServerClient } from "@supabase/ssr";
import type { BrowserContext } from "@playwright/test";

/**
 * Test users for the signed in pages, made through the Supabase Admin API in
 * the test setup (AGENTS.md §4). Nothing here exists in the app itself, so no
 * new way to sign in reaches production.
 *
 * The session cookies are produced by @supabase/ssr's own server client, the
 * same library the app reads them with, so the cookie format is never guessed.
 * Only the local stack is ever touched: the URL must be 127.0.0.1 or localhost.
 * localhost is accepted because another program on a machine can hold
 * 127.0.0.1:54321 while Docker's Supabase still answers on ::1 (seen 2026-11-14).
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const PASSWORD = "RahasiaUji123!";

export const BASE_URL = "http://127.0.0.1:3000";

const isLocal = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url);

export async function localStackIsRunning(): Promise<boolean> {
  if (!isLocal || !anonKey || !serviceKey) {
    return false;
  }

  try {
    const response = await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    // Unreachable means the stack is off; the tests that need it skip themselves.
    return false;
  }
}

const serviceHeaders = () => ({
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  "Content-Type": "application/json",
});

async function rest(path: string, method: string, payload?: unknown): Promise<void> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: serviceHeaders(),
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Seeding ${method} ${path} failed with ${response.status}`);
  }
}

export type TestUser = { id: string; email: string };

/** A confirmed user; `consented` also records the onboarding consent (AUTH-4). */
export async function createTestUser(label: string, consented: boolean): Promise<TestUser> {
  const email = `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({ email, password: PASSWORD, email_confirm: true }),
  });

  if (!response.ok) {
    throw new Error(`Creating the test user failed with ${response.status}`);
  }

  const { id } = (await response.json()) as { id: string };

  if (consented) {
    await rest(`profiles?id=eq.${id}`, "PATCH", { consented_at: new Date().toISOString() });
  }

  return { id, email };
}

export async function deleteTestUser(user: TestUser | undefined): Promise<void> {
  if (!user) {
    return;
  }

  await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: serviceHeaders() });
}

/** Signs the user in through @supabase/ssr and hands its cookies to the browser. */
export async function signIn(context: BrowserContext, user: TestUser): Promise<void> {
  const jar = new Map<string, string>();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => jar.set(name, value));
      },
    },
  });

  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: PASSWORD });

  if (error) {
    throw new Error(`Signing the test user in failed: ${error.message}`);
  }

  if (jar.size === 0) {
    throw new Error("@supabase/ssr produced no session cookie");
  }

  await context.addCookies(
    Array.from(jar, ([name, value]) => ({ name, value, url: BASE_URL, sameSite: "Lax" as const })),
  );
}

/** Today in Asia/Jakarta, the default profile zone, as a "yyyy-MM-dd" key. */
export function jakartaToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function seedEntry(user: TestUser, date: string, content: string): Promise<void> {
  await rest("entries", "POST", { user_id: user.id, date, content });
}

/** The stored text of one day, read with the service role; null when that day has no row. */
export async function readEntryContent(user: TestUser, date: string): Promise<string | null> {
  const response = await fetch(`${url}/rest/v1/entries?select=content&user_id=eq.${user.id}&date=eq.${date}`, {
    headers: serviceHeaders(),
  });

  if (!response.ok) {
    throw new Error(`Reading the entry failed with ${response.status}`);
  }

  const rows = (await response.json()) as { content: string }[];
  return rows[0]?.content ?? null;
}

/** A finished summary row, written the way the server writes it (service role). */
export async function seedSummary(
  user: TestUser,
  date: string,
  fields: Record<string, unknown>,
): Promise<void> {
  await rest("daily_summaries", "POST", { user_id: user.id, date, status: "done", ...fields });
}

/** A habit made the way the server would, so a test can start from a known list. */
export async function seedHabit(
  user: TestUser,
  name: string,
  identity?: string,
): Promise<string> {
  const response = await fetch(`${url}/rest/v1/habits`, {
    method: "POST",
    headers: { ...serviceHeaders(), Prefer: "return=representation" },
    body: JSON.stringify({ user_id: user.id, name, identity: identity ?? null }),
  });

  if (!response.ok) {
    throw new Error(`Seeding a habit failed with ${response.status}`);
  }

  const rows = (await response.json()) as { id: string }[];
  return rows[0].id;
}

export async function seedHabitLog(user: TestUser, habitId: string, date: string): Promise<void> {
  await rest("habit_logs", "POST", { habit_id: habitId, user_id: user.id, date });
}

/** Plan changes belong to the payment webhook in production; tests set it directly. */
export async function setPlan(user: TestUser, plan: "free" | "premium"): Promise<void> {
  await rest(`profiles?id=eq.${user.id}`, "PATCH", { plan });
}

/** Onboarding stores the browser's zone; tests set one directly to stage a mismatch. */
export async function setTimezone(user: TestUser, timezone: string): Promise<void> {
  await rest(`profiles?id=eq.${user.id}`, "PATCH", { timezone });
}

/** A day with a finished score, for the Progres screen. */
export async function seedScoredDay(
  user: TestUser,
  date: string,
  score: number,
  dimensions: { name: string; value: number; weight: number }[] = [],
): Promise<void> {
  await rest("daily_summaries", "POST", {
    user_id: user.id,
    date,
    status: "done",
    score,
    score_dimensions: dimensions,
    summary: "ringkasan uji",
    strengths: [],
    improvements: [],
    tomorrow_tip: "tip uji",
    ai_dimension_score: Math.round(score / 10),
    score_reason: "alasan uji",
    risk_flag: false,
    regen_count: 0,
  });
}

export async function seedExpense(
  user: TestUser,
  date: string,
  amount: number,
  category: string,
  note?: string,
): Promise<void> {
  await rest("expenses", "POST", { user_id: user.id, date, amount, category, note: note ?? null });
}

/** An income entry: the same table as an expense, with `type` set to income (EXP-5). */
export async function seedIncome(
  user: TestUser,
  date: string,
  amount: number,
  category: string,
  note?: string,
): Promise<void> {
  await rest("expenses", "POST", {
    user_id: user.id,
    date,
    type: "income",
    amount,
    category,
    note: note ?? null,
  });
}

/** A budget row, written the way the server writes it (service role). */
export async function seedBudget(user: TestUser, month: string, amount: number): Promise<void> {
  await rest("budgets", "POST", { user_id: user.id, month, amount });
}

/** A report row, written the way the tick writes it (service role). */
export async function seedReport(
  user: TestUser,
  type: "weekly" | "monthly" | "yearly",
  periodStart: string,
  periodEnd: string,
  content: Record<string, unknown>,
): Promise<void> {
  await rest("reports", "POST", {
    user_id: user.id,
    type,
    period_start: periodStart,
    period_end: periodEnd,
    content,
  });
}

/** Mood and energy for a day, without any diary text. */
export async function seedMood(
  user: TestUser,
  date: string,
  mood: number | null,
  energy: number | null,
): Promise<void> {
  await rest("entries", "POST", { user_id: user.id, date, mood, energy });
}

/** Whole days before `date`, as a "yyyy-MM-dd" key. */
export function daysBefore(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

/** Many scored days in one request, newest first by offset: offset 0 is `endDate`. */
export async function seedScoreHistory(
  user: TestUser,
  endDate: string,
  scoreForOffset: (offset: number) => number,
  days: number,
  dimensions: { name: string; value: number; weight: number }[] = [],
): Promise<void> {
  const rows = Array.from({ length: days }, (_, offset) => ({
    user_id: user.id,
    date: daysBefore(endDate, offset),
    status: "done",
    score: scoreForOffset(offset),
    score_dimensions: dimensions,
    summary: "ringkasan uji",
    strengths: [],
    improvements: [],
    tomorrow_tip: "tip uji",
    ai_dimension_score: 5,
    score_reason: "alasan uji",
    risk_flag: false,
    regen_count: 0,
  }));

  await rest("daily_summaries", "POST", rows);
}

/** A verified WhatsApp link, written the way the webhook writes it (service role). */
export async function seedWhatsAppLink(
  user: TestUser,
  phone: string,
  options: { optedIn?: boolean } = {},
): Promise<void> {
  await rest("whatsapp_links", "POST", {
    user_id: user.id,
    phone,
    verified_at: new Date().toISOString(),
    opted_in: options.optedIn ?? true,
  });
}

/** Rows of a table filtered the PostgREST way, read with the service role. */
export async function readRows<T>(table: string, filter: string): Promise<T[]> {
  const response = await fetch(`${url}/rest/v1/${table}?${filter}`, { headers: serviceHeaders() });

  if (!response.ok) {
    throw new Error(`Reading ${table} failed with ${response.status}`);
  }

  return (await response.json()) as T[];
}

/** Removes a user made through the real sign-in flow, found by the email it used. */
export async function deleteUserByEmail(email: string): Promise<void> {
  const response = await fetch(`${url}/auth/v1/admin/users?per_page=1000`, { headers: serviceHeaders() });

  if (!response.ok) {
    throw new Error(`Listing users failed with ${response.status}`);
  }

  const { users } = (await response.json()) as { users: { id: string; email?: string }[] };
  const match = users.find((candidate) => candidate.email === email);

  if (match) {
    await deleteTestUser({ id: match.id, email });
  }
}

/** One metered AI call, written the way src/lib/ai/usage.ts writes it (service role). */
/** A stored "Analisa uang" (EXP-10), as the server writes it after the model answered. */
export async function seedMoneyAnalysis(
  user: TestUser,
  month: string,
  generatedOn: string,
  paragraphs: string[] = ["Makan paling besar bulan ini, dan kebanyakan di akhir pekan."],
  nextMonth = "Coba jatah makan di luar per minggu.",
): Promise<void> {
  await rest("money_analyses", "POST", {
    user_id: user.id,
    month: `${month}-01`,
    paragraphs,
    next_month: nextMonth,
    through_date: generatedOn,
    generated_on: generatedOn,
    model: "uji",
  });
}

export async function seedAiUsage(user: TestUser, promptTokens: number, completionTokens = 0): Promise<void> {
  await rest("ai_usage", "POST", {
    user_id: user.id,
    feature: "daily",
    model: "uji",
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
  });
}

async function restReturning<T>(path: string, payload: unknown): Promise<T[]> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method: "POST",
    headers: { ...serviceHeaders(), Prefer: "return=representation" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`Seeding POST ${path} failed with ${response.status}`);
  }

  return (await response.json()) as T[];
}

/**
 * A Belajar material (LEARN-1). The insert trigger always starts it as a draft
 * and counts it against the free limit, exactly as for a real user; an active
 * material is then set the way the server sets it after the first check.
 */
export async function seedStudyMaterial(
  user: TestUser,
  fields: { title: string; source: string; active?: boolean; explanation?: string; feedback?: Record<string, unknown> },
): Promise<string> {
  const [row] = await restReturning<{ id: string }>("study_materials", {
    user_id: user.id,
    title: fields.title,
    source: fields.source,
  });

  if (fields.active || fields.explanation !== undefined || fields.feedback !== undefined) {
    await rest(`study_materials?id=eq.${row.id}`, "PATCH", {
      ...(fields.active ? { status: "active", activated_at: new Date().toISOString() } : {}),
      ...(fields.explanation !== undefined ? { explanation: fields.explanation } : {}),
      ...(fields.feedback !== undefined ? { feedback: fields.feedback } : {}),
    });
  }

  return row.id;
}

/** A review question, written the way the server writes it after a check (LEARN-2, LEARN-3). */
export async function seedStudyQuestion(
  user: TestUser,
  materialId: string,
  fields: {
    position: number;
    prompt: string;
    answer: string;
    kind?: "recall" | "elaboration";
    step?: number;
    dueDate: string | null;
  },
): Promise<string> {
  const [row] = await restReturning<{ id: string }>("study_questions", {
    material_id: materialId,
    user_id: user.id,
    position: fields.position,
    prompt: fields.prompt,
    answer: fields.answer,
    kind: fields.kind ?? "recall",
    step: fields.step ?? 0,
    due_date: fields.dueDate,
  });

  return row.id;
}

/** A stored review of one question on one day (LEARN-4). */
export async function seedStudyReview(
  user: TestUser,
  materialId: string,
  questionId: string,
  fields: { reviewedOn: string; answer: string; rating: "forgot" | "unsure" | "remembered"; feedback?: string },
): Promise<void> {
  await rest("study_reviews", "POST", {
    user_id: user.id,
    material_id: materialId,
    question_id: questionId,
    reviewed_on: fields.reviewedOn,
    answer: fields.answer,
    rating: fields.rating,
    feedback: fields.feedback ?? null,
  });
}

/**
 * A book row on the shelf of Ruang baca (READ-1), without a file in Storage:
 * enough for /learn, which lists books and never opens them. Tests that open
 * the reader upload a real file instead (e2e/reader.spec.ts).
 */
export async function seedShelfBook(
  user: TestUser,
  fields: { title: string; format: "pdf" | "epub" | "docx" | "txt"; sizeBytes: number; progress?: number; openedAt?: string },
): Promise<string> {
  // The table insists the path is "<user>/<book id>", so the id is chosen here.
  const id = crypto.randomUUID();
  const [row] = await restReturning<{ id: string }>("books", {
    id,
    user_id: user.id,
    title: fields.title,
    format: fields.format,
    size_bytes: fields.sizeBytes,
    storage_path: `${user.id}/${id}`,
    status: "ready",
    ready_at: new Date().toISOString(),
    progress: fields.progress ?? null,
    opened_at: fields.openedAt ?? null,
  });

  return row.id;
}

/** An AI check already used on `date`, so a test can stand at the quota without calling the model (LEARN-5). */
export async function seedStudyCheck(
  user: TestUser,
  materialId: string,
  date: string,
  kind: "explanation" | "review" = "review",
): Promise<void> {
  await rest("study_checks", "POST", { user_id: user.id, material_id: materialId, date, kind });
}

/** A goal with its steps, made through the same database function the server uses (GOAL-2). */
export async function seedGoal(
  user: TestUser,
  title: string,
  steps: { title: string; targetCount?: number | null }[],
  why: string | null = null,
  /** A resolution for this year (GOAL-12); the database sets its December target. */
  resolutionYear: number | null = null,
): Promise<{ goalId: string; stepIds: string[] }> {
  const response = await fetch(`${url}/rest/v1/rpc/save_goal`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({
      p_user: user.id,
      p_goal: null,
      p_title: title,
      p_why: why,
      p_target_month: null,
      p_steps: steps.map((step) => ({ id: null, title: step.title, target_count: step.targetCount ?? null })),
      p_resolution_year: resolutionYear,
    }),
  });

  if (!response.ok) {
    throw new Error(`Seeding a goal failed with ${response.status}`);
  }

  const goalId = (await response.json()) as string;
  const rows = await readRows<{ id: string }>("goal_steps", `select=id&goal_id=eq.${goalId}&order=position`);

  return { goalId, stepIds: rows.map((row) => row.id) };
}

/** Sets where a step stands, as the server would after a change by hand. */
export async function setGoalStep(stepId: string, fields: { current_count?: number; done_at?: string | null }): Promise<void> {
  await rest(`goal_steps?id=eq.${stepId}`, "PATCH", fields);
}

/** One day the analysis saw a goal move, stored the way the analysis stores it (GOAL-5). */
export async function seedGoalDay(
  user: TestUser,
  goalId: string,
  date: string,
  evidence: string,
  suggestions: { stepId: string; toCount: number }[] = [],
): Promise<void> {
  await rest("rpc/store_goal_days", "POST", {
    p_user: user.id,
    p_date: date,
    p_days: [
      {
        goal_id: goalId,
        evidence,
        suggestions: suggestions.map((item) => ({ step_id: item.stepId, to_count: item.toCount })),
      },
    ],
  });
}

/** A debt made through the same database function the server uses (EXP-11). The account must be premium. */
export async function seedDebt(
  user: TestUser,
  debt: {
    direction: "lent" | "borrowed";
    personName: string;
    amount: number;
    date: string;
    dueDate?: string | null;
    note?: string | null;
    record?: boolean;
  },
): Promise<string> {
  const response = await fetch(`${url}/rest/v1/rpc/create_debt`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({
      p_user: user.id,
      p_direction: debt.direction,
      p_person: debt.personName,
      p_amount: debt.amount,
      p_date: debt.date,
      p_due: debt.dueDate ?? null,
      p_note: debt.note ?? null,
      p_record: debt.record ?? true,
    }),
  });

  if (!response.ok) {
    throw new Error(`Seeding a debt failed with ${response.status}`);
  }

  return (await response.json()) as string;
}

/** One payment on a debt, through the server's database function (EXP-11). */
export async function seedDebtPayment(
  user: TestUser,
  debtId: string,
  amount: number,
  date: string,
  record = true,
): Promise<void> {
  await rest("rpc/add_debt_payment", "POST", {
    p_user: user.id,
    p_debt: debtId,
    p_amount: amount,
    p_date: date,
    p_record: record,
  });
}

/** A plan of one day, written the way the server writes it (add_daily_plan); `done` also checks it. */
export async function seedDailyPlan(
  user: TestUser,
  date: string,
  title: string,
  options: { done?: boolean } = {},
): Promise<string> {
  const response = await fetch(`${url}/rest/v1/rpc/add_daily_plan`, {
    method: "POST",
    headers: serviceHeaders(),
    body: JSON.stringify({
      p_user: user.id,
      p_date: date,
      p_title: title,
      p_goal_step: null,
      p_source: "manual",
      p_carried_from: null,
    }),
  });

  if (!response.ok) {
    throw new Error(`Seeding a plan failed with ${response.status}`);
  }

  const id = (await response.json()) as string;

  if (options.done) {
    await rest(`daily_plans?id=eq.${id}`, "PATCH", { done_at: new Date().toISOString() });
  }

  return id;
}

/** One day's count of "Tanya diary-mu" questions, written the way the server writes it (service role). */
export async function seedAskUsage(user: TestUser, date: string, count: number): Promise<void> {
  await rest("ask_usage", "POST", { user_id: user.id, date, count });
}

/** A day's text with how it felt (mood and energy, 1 to 5), written the way the server writes it. */
export async function seedFeltEntry(
  user: TestUser,
  date: string,
  content: string,
  mood: number | null,
  energy: number | null,
): Promise<void> {
  await rest("entries", "POST", { user_id: user.id, date, content, mood, energy });
}

/** A device with notifications on, saved the way the server saves it (save_push_subscription). Answers its endpoint. */
export async function seedPushDevice(user: TestUser, endpoint?: string): Promise<string> {
  const address = endpoint ?? `https://fcm.googleapis.com/fcm/send/uji-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  await rest("rpc/save_push_subscription", "POST", {
    p_user: user.id,
    p_endpoint: address,
    p_p256dh: "kunci-uji",
    p_auth: "auth-uji",
  });

  return address;
}

/** An affiliate code, written the way the server writes it. Answers the affiliate id. */
export async function seedAffiliate(
  user: TestUser,
  code: string,
  status: "active" | "paused" = "active",
): Promise<string> {
  const [row] = await restReturning<{ id: string }>("affiliates", { user_id: user.id, code, status });
  return row.id;
}

/** Records that `invited` signed up through the code (record_referral). */
export async function seedReferral(invited: TestUser, code: string): Promise<void> {
  await rest("rpc/record_referral", "POST", { p_user: invited.id, p_code: code });
}

/** One commission of an affiliate, as the payment webhook will write it, at a chosen moment. */
export async function seedCommission(
  affiliateId: string,
  fields: {
    referredUserId: string | null;
    months: number;
    baseAmount: number;
    amount: number;
    createdAt: string;
    status?: "earned" | "requested" | "paid" | "void";
  },
): Promise<void> {
  const status = fields.status ?? "earned";

  await rest("affiliate_commissions", "POST", {
    affiliate_id: affiliateId,
    referred_user_id: fields.referredUserId,
    provider_ref: `uji-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
    plan_months: fields.months,
    base_amount: fields.baseAmount,
    amount: fields.amount,
    status,
    requested_at: status === "requested" || status === "paid" ? fields.createdAt : null,
    paid_at: status === "paid" ? fields.createdAt : null,
    created_at: fields.createdAt,
  });
}

/** A valid affiliate code nobody else has: 8 characters without 0, 1, i, l, or o. */
export function freshAffiliateCode(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

/** Inserts one row with the service role and returns it; for tables that need nothing but their columns. */
export async function insertRow<T>(table: string, row: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${url}/rest/v1/${table}`, {
    method: "POST",
    headers: { ...serviceHeaders(), Prefer: "return=representation" },
    body: JSON.stringify(row),
  });

  if (!response.ok) {
    throw new Error(`Seeding ${table} failed with ${response.status}`);
  }

  return ((await response.json()) as T[])[0];
}

/** Money put into or taken out of a savings goal, through the server's database function (EXP-15). */
export async function seedSavingsMove(user: TestUser, goalId: string, amount: number, date: string): Promise<void> {
  await rest("rpc/add_savings_move", "POST", { p_user: user.id, p_goal: goalId, p_amount: amount, p_date: date });
}
