import type { SupabaseClient } from "@supabase/supabase-js";
import type { YearlyPromptInput } from "@/lib/ai/prompts";
import { fetchAllRows } from "@/lib/paging";
import { periodDeltaPct, windowAverage } from "@/lib/progress";
import { crossAreaInsightsAllowed } from "@/lib/reports/data";
import { periodBefore, periodLength, type ReportPeriod } from "@/lib/reports/period";
import {
  bestMonth,
  buildMonthRows,
  MIN_SCORED_DAYS_FOR_YEARLY,
  pickDaySamples,
} from "@/lib/reports/yearly-stats";

/**
 * What the yearly report is built from (PRD.md REPORT-5, REPORT-6): a row per
 * month and a small sample of day summaries for the model, and the figures the
 * screen shows, all counted here. The tick has no user session, so every read
 * uses the service role and filters by `user_id` itself, and one user's report
 * can never include another user's rows.
 */

export type YearlyMaterial = {
  prompt: YearlyPromptInput;
  /** Stored in `reports.content` next to the words (REPORT-6, DESIGN.md §21.3). */
  numbers: {
    average_score: number;
    previous_average_score: number | null;
    delta_pct: number | null;
    scored_days: number;
    period_days: number;
    written_days: number;
    best_month: { month: string; average: number } | null;
    resolutions: { total: number; achieved: number } | null;
  };
  /** False when the year has too few scored days to write a report (REPORT-6). */
  enoughData: boolean;
  crossAreaAllowed: boolean;
};

type SummaryRow = { date: string; score: number; summary: string | null };

export async function collectYearlyMaterial(
  admin: SupabaseClient,
  input: { userId: string; period: ReportPeriod },
): Promise<YearlyMaterial> {
  const { userId, period } = input;
  const previous = periodBefore("yearly", period);
  const year = Number(period.start.slice(0, 4));

  const summaries = await fetchAllRows<SummaryRow>(
    (from, to) =>
      admin
        .from("daily_summaries")
        .select("date, score, summary")
        .eq("user_id", userId)
        .eq("status", "done")
        .not("score", "is", null)
        .gte("date", period.start)
        .lte("date", period.end)
        .order("date", { ascending: true })
        .range(from, to),
    "Ringkasan harian tidak bisa dibaca",
  );

  const previousScores = await fetchAllRows<{ date: string; score: number }>(
    (from, to) =>
      admin
        .from("daily_summaries")
        .select("date, score")
        .eq("user_id", userId)
        .eq("status", "done")
        .not("score", "is", null)
        .gte("date", previous.start)
        .lte("date", previous.end)
        .order("date", { ascending: true })
        .range(from, to),
    "Ringkasan tahun sebelumnya tidak bisa dibaca",
  );

  const written = await fetchAllRows<{ date: string }>(
    (from, to) =>
      admin
        .from("entries")
        .select("date")
        .eq("user_id", userId)
        .neq("content", "")
        .gte("date", period.start)
        .lte("date", period.end)
        .order("date", { ascending: true })
        .range(from, to),
    "Hari menulis tidak bisa dibaca",
  );

  const moods = await fetchAllRows<{ date: string; mood: number | null }>(
    (from, to) =>
      admin
        .from("entries")
        .select("date, mood")
        .eq("user_id", userId)
        .not("mood", "is", null)
        .gte("date", period.start)
        .lte("date", period.end)
        .order("date", { ascending: true })
        .range(from, to),
    "Mood tidak bisa dibaca",
  );

  const checks = await fetchAllRows<{ date: string }>(
    (from, to) =>
      admin
        .from("habit_logs")
        .select("date")
        .eq("user_id", userId)
        .gte("date", period.start)
        .lte("date", period.end)
        .order("date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    "Centang kebiasaan tidak bisa dibaca",
  );

  const spending = await fetchAllRows<{ date: string; amount: number }>(
    (from, to) =>
      admin
        .from("expenses")
        .select("date, amount")
        .eq("user_id", userId)
        .eq("type", "expense")
        .gte("date", period.start)
        .lte("date", period.end)
        .order("date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    "Pengeluaran tidak bisa dibaca",
  );

  const { data: goalRows, error: goalError } = await admin
    .from("goals")
    .select("title, achieved_at, archived_at")
    .eq("user_id", userId)
    .eq("resolution_year", year)
    .order("created_at", { ascending: true });

  if (goalError) {
    throw new Error("Resolusi tidak bisa dibaca");
  }

  // A resolution that was archived without being reached was given up, so it is left out of the tally.
  const resolutions = ((goalRows ?? []) as { title: string; achieved_at: string | null; archived_at: string | null }[])
    .filter((goal) => goal.archived_at === null || goal.achieved_at !== null)
    .map((goal) => ({ title: goal.title, achieved: goal.achieved_at !== null }));

  const scored = summaries.map((row) => ({ date: row.date, score: row.score }));
  const current = windowAverage(scored, period.end, periodLength(period));
  const before = windowAverage(previousScores, previous.end, periodLength(previous));
  const deltaPct = periodDeltaPct(current, before);

  const months = buildMonthRows(year, { scores: scored, moods, checks, spending });
  const best = bestMonth(months);
  const spendDays = new Set(spending.map((row) => row.date)).size;
  const crossAreaAllowed = crossAreaInsightsAllowed(moods.length, spendDays);
  const writtenDays = new Set(written.map((row) => row.date)).size;

  return {
    prompt: {
      year,
      numbers: {
        averageScore: current.average ?? 0,
        previousAverageScore: before.average,
        deltaPct,
        scoredDays: current.scoredDays,
        writtenDays,
        periodDays: periodLength(period),
      },
      months,
      samples: pickDaySamples(summaries.map((row) => ({ date: row.date, score: row.score, summary: row.summary ?? "" }))),
      resolutions,
      crossAreaInsightsAllowed: crossAreaAllowed,
    },
    numbers: {
      average_score: current.average === null ? 0 : Math.round(current.average * 10) / 10,
      previous_average_score: before.average === null ? null : Math.round(before.average * 10) / 10,
      delta_pct: deltaPct,
      scored_days: current.scoredDays,
      period_days: periodLength(period),
      written_days: writtenDays,
      best_month: best,
      resolutions:
        resolutions.length === 0
          ? null
          : { total: resolutions.length, achieved: resolutions.filter((resolution) => resolution.achieved).length },
    },
    enoughData: current.scoredDays >= MIN_SCORED_DAYS_FOR_YEARLY,
    crossAreaAllowed,
  };
}
