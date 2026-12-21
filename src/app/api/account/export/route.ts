import { NextResponse } from "next/server";
import { todayKey } from "@/lib/dates";
import { fetchAllRows } from "@/lib/paging";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * GET /api/account/export: everything the signed in user has stored, as one JSON
 * file (PRD.md §7: export is for every plan, with no condition).
 *
 * Several tables are server only, so the read uses the service role; every query
 * filters by the user id taken from the session, never from the request, so one
 * user can only ever download their own data. Derived data is left out on
 * purpose (the word index and the vectors of Tanya diary-mu, ASK-14), and so are values the
 * user has no use for: the payment provider's reference and the link codes.
 * Notification devices come without their address and keys (NOTIF-8), and
 * affiliate commissions without who paid them (AFF-8).
 */

const TABLES = [
  { key: "entries", table: "entries", columns: "date, content, mood, energy, updated_at", order: "date" },
  { key: "habits", table: "habits", columns: "id, name, identity, goal_id, archived_at, created_at", order: "created_at" },
  { key: "habit_logs", table: "habit_logs", columns: "habit_id, date", order: "date" },
  { key: "expenses", table: "expenses", columns: "date, type, amount, category, note, wallet_id, recurring_id, created_at", order: "date" },
  { key: "budgets", table: "budgets", columns: "month, amount", order: "month" },
  // Dompet, kategori sendiri, budget per kategori, target tabungan, and transaksi
  // rutin (EXP-12 to EXP-16). Ids are kept so entries can be matched to them; an
  // own category is written as "custom:" and its id in `expenses.category`.
  { key: "wallets", table: "wallets", columns: "id, name, opening_balance, archived_at, created_at", order: "created_at" },
  {
    key: "wallet_transfers",
    table: "wallet_transfers",
    columns: "from_wallet, to_wallet, amount, date, created_at",
    order: "created_at",
  },
  {
    key: "money_categories",
    table: "money_categories",
    columns: "id, type, name, archived_at, created_at",
    order: "created_at",
  },
  { key: "category_budgets", table: "category_budgets", columns: "category, month, amount", order: "month" },
  {
    key: "savings_goals",
    table: "savings_goals",
    columns: "id, name, target_amount, target_date, archived_at, created_at",
    order: "created_at",
  },
  { key: "savings_moves", table: "savings_moves", columns: "goal_id, date, amount, created_at", order: "created_at" },
  {
    key: "recurring_rules",
    table: "recurring_rules",
    columns: "id, type, amount, category, note, wallet_id, frequency, next_date, ends_on, paused_at, created_at",
    order: "created_at",
  },
  // Analisa uang (EXP-10): the stored reading of each month.
  {
    key: "money_analyses",
    table: "money_analyses",
    columns: "month, paragraphs, next_month, through_date, generated_on, created_at, updated_at",
    order: "month",
  },
  {
    key: "daily_summaries",
    table: "daily_summaries",
    columns:
      "date, status, summary, strengths, improvements, tomorrow_tip, ai_dimension_score, score, score_dimensions, delta_pct, score_reason, risk_flag, regen_count",
    order: "date",
  },
  { key: "reports", table: "reports", columns: "type, period_start, period_end, content, created_at", order: "period_start" },
  { key: "whatsapp_messages", table: "wa_messages", columns: "direction, kind, body, created_at", order: "created_at" },
  {
    key: "ai_usage",
    table: "ai_usage",
    columns: "feature, model, prompt_tokens, completion_tokens, created_at",
    order: "created_at",
  },
  // Belajar (LEARN-8). Ids are kept so questions and reviews can be matched to
  // their material; the quota rows (study_checks) and rate limit counts are
  // bookkeeping, not the user's data, and stay out.
  {
    key: "study_materials",
    table: "study_materials",
    columns: "id, title, source, explanation, feedback, status, created_at, activated_at",
    order: "created_at",
  },
  {
    key: "study_questions",
    table: "study_questions",
    columns: "id, material_id, position, prompt, answer, kind, step, due_date, created_at",
    order: "created_at",
  },
  {
    key: "study_reviews",
    table: "study_reviews",
    columns: "material_id, question_id, reviewed_on, answer, rating, feedback, created_at",
    order: "created_at",
  },
  // Ruang baca (READ-10): the list of books and where the user is in each. The
  // files themselves stay out; the user downloaded them in the first place.
  {
    key: "books",
    table: "books",
    columns: "title, format, size_bytes, status, location, progress, created_at, ready_at, opened_at",
    order: "created_at",
  },
  // Tujuan (GOAL-11): goals with their steps and trail. Ids are kept so steps,
  // days, and habits can be matched to their goal.
  {
    key: "goals",
    table: "goals",
    columns: "id, title, why, target_month, resolution_year, achieved_at, archived_at, created_at, updated_at",
    order: "created_at",
  },
  {
    key: "goal_steps",
    table: "goal_steps",
    columns: "id, goal_id, position, title, target_count, current_count, done_at",
    order: "created_at",
  },
  { key: "goal_days", table: "goal_days", columns: "goal_id, date, evidence, suggestions", order: "date" },
  // Rencana hari ini (PLAN-7). The step id matches goal_steps above.
  {
    key: "daily_plans",
    table: "daily_plans",
    columns: "date, title, done_at, goal_step_id, source, created_at",
    order: "created_at",
  },
  // Hutang & piutang (EXP-11). Ids are kept so payments can be matched to their
  // debt; the cash book rows they wrote are already under expenses.
  {
    key: "debts",
    table: "debts",
    columns: "id, direction, person_name, amount, date, due_date, note, settled_on, created_at",
    order: "created_at",
  },
  { key: "debt_payments", table: "debt_payments", columns: "debt_id, date, amount, created_at", order: "created_at" },
  // Notifikasi (NOTIF-8): the switches, and when each device was turned on.
  {
    key: "push_settings",
    table: "push_settings",
    columns: "results, plan_morning, write_evening, plan_morning_sent_on, write_evening_sent_on, updated_at",
    order: "updated_at",
  },
  { key: "push_devices", table: "push_subscriptions", columns: "created_at, last_sent_at", order: "created_at" },
  // Afiliasi (AFF-8): the code; its commissions follow below.
  { key: "affiliate", table: "affiliates", columns: "code, status, created_at", order: "created_at" },
] as const;

/** Tables where many rows share the first sort column, so pages of them need a second one to stay stable. */
const SECOND_ORDER: Record<string, string> = { habit_logs: "habit_id", category_budgets: "category" };

/** The commissions of the user's own code, without who paid and without the provider's reference (AFF-8). */
async function affiliateCommissions(admin: ReturnType<typeof createSupabaseAdminClient>, userId: string) {
  const { data: affiliate, error } = await admin.from("affiliates").select("id").eq("user_id", userId).maybeSingle();

  if (error) {
    throw new Error("Data afiliasi tidak bisa dibaca");
  }

  if (!affiliate) {
    return [];
  }

  return fetchAllRows<Record<string, unknown>>(
    (from, to) =>
      admin
        .from("affiliate_commissions")
        .select("plan_months, base_amount, amount, status, requested_at, paid_at, created_at")
        .eq("affiliate_id", affiliate.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to) as never,
    "Komisi tidak bisa dibaca",
  );
}

export async function GET() {
  const context = await getActionContext();

  if (!context) {
    return NextResponse.json({ message: "Sesi kamu sudah berakhir. Masuk lagi dulu." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { userId } = context;

  try {
    const [profile, whatsapp, subscriptions, commissions, ...tables] = await Promise.all([
      admin
        .from("profiles")
        .select("name, timezone, plan, premium_until, consented_at, created_at")
        .eq("id", userId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) {
            throw new Error("Profil tidak bisa dibaca");
          }

          return data;
        }),
      admin
        .from("whatsapp_links")
        .select("phone, verified_at, opted_in, reminder_time")
        .eq("user_id", userId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (error) {
            throw new Error("Data WhatsApp tidak bisa dibaca");
          }

          return data;
        }),
      admin
        .from("subscriptions")
        .select("provider, plan, status, current_period_end")
        .eq("user_id", userId)
        .then(({ data, error }) => {
          if (error) {
            throw new Error("Langganan tidak bisa dibaca");
          }

          return data ?? [];
        }),
      affiliateCommissions(admin, userId),
      ...TABLES.map(({ table, columns, order }) =>
        fetchAllRows<Record<string, unknown>>(
          (from, to) =>
            admin
              .from(table)
              .select(columns)
              .eq("user_id", userId)
              .order(order, { ascending: true })
              .order(SECOND_ORDER[table] ?? order, { ascending: true })
              .range(from, to) as never,
          `Data ${table} tidak bisa dibaca`,
        ),
      ),
    ]);

    const body = {
      exported_at: new Date().toISOString(),
      note: "Semua data MyProgres milikmu. Analisa dan skor dibuat oleh AI dari tulisanmu.",
      profile,
      whatsapp,
      subscriptions,
      ...Object.fromEntries(TABLES.map((entry, index) => [entry.key, tables[index]])),
      affiliate_commissions: commissions,
    };

    return new NextResponse(JSON.stringify(body, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="myprogres-data-${todayKey(context.timeZone)}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("export failed", { userId, kind: (error as Error).name });

    return NextResponse.json({ message: "Data belum bisa diekspor. Coba lagi sebentar lagi." }, { status: 500 });
  }
}
