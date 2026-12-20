import { formatMonthLabel, type DateKey } from "@/lib/dates";

/**
 * The numbers and the picks behind the yearly report (PRD.md REPORT-5, REPORT-6).
 * Everything here is pure: the figures are counted by code and the model only
 * writes the words around them. `yearly.ts` reads the rows and calls these.
 */

/** A year with fewer scored days than this has too little to say anything about. */
export const MIN_SCORED_DAYS_FOR_YEARLY = 14;

/** A month needs this many scored days before it can be called the best one. */
export const MIN_SCORED_DAYS_FOR_BEST_MONTH = 3;

/** The model sees at most this many day summaries, never the whole year (REPORT-6). */
export const MAX_DAY_SAMPLES = 24;

/** One day summary is cut to this many characters before it is sent. */
export const MAX_SAMPLE_CHARS = 240;

export type MonthRow = {
  /** "2026-03" */
  month: string;
  scoredDays: number;
  /** Rounded to one decimal, or null for a month without a scored day. */
  averageScore: number | null;
  /** Average mood of the days that have one, rounded to one decimal. */
  averageMood: number | null;
  habitChecks: number;
  /** Rupiah spent in the month, or null when nothing was logged. */
  spent: number | null;
};

const monthOf = (date: DateKey): string => date.slice(0, 7);
const roundOne = (value: number): number => Math.round(value * 10) / 10;

/**
 * One row per month of the year that has any scored day, mood, habit check, or
 * spending, oldest first. Rows outside `year` are ignored.
 */
export function buildMonthRows(
  year: number,
  input: {
    scores: { date: DateKey; score: number }[];
    moods: { date: DateKey; mood: number | null }[];
    checks: { date: DateKey }[];
    spending: { date: DateKey; amount: number }[];
  },
): MonthRow[] {
  const inYear = (date: DateKey) => date.startsWith(`${year}-`);
  const months = new Map<string, { scores: number[]; moods: number[]; checks: number; spent: number; spentRows: number }>();

  const bucket = (date: DateKey) => {
    const key = monthOf(date);
    const existing = months.get(key);

    if (existing) {
      return existing;
    }

    const created = { scores: [], moods: [], checks: 0, spent: 0, spentRows: 0 };
    months.set(key, created);
    return created;
  };

  for (const row of input.scores.filter((item) => inYear(item.date))) {
    bucket(row.date).scores.push(row.score);
  }

  for (const row of input.moods.filter((item) => inYear(item.date) && item.mood !== null)) {
    bucket(row.date).moods.push(row.mood as number);
  }

  for (const row of input.checks.filter((item) => inYear(item.date))) {
    bucket(row.date).checks += 1;
  }

  for (const row of input.spending.filter((item) => inYear(item.date))) {
    const target = bucket(row.date);
    target.spent += row.amount;
    target.spentRows += 1;
  }

  const average = (values: number[]) =>
    values.length === 0 ? null : roundOne(values.reduce((sum, value) => sum + value, 0) / values.length);

  return [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => ({
      month,
      scoredDays: data.scores.length,
      averageScore: average(data.scores),
      averageMood: average(data.moods),
      habitChecks: data.checks,
      spent: data.spentRows === 0 ? null : data.spent,
    }));
}

/**
 * The month with the highest average score, among months with enough scored
 * days. A tie goes to the month with more scored days, then to the earlier one.
 */
export function bestMonth(rows: MonthRow[]): { month: string; average: number } | null {
  const candidates = rows.filter(
    (row) => row.averageScore !== null && row.scoredDays >= MIN_SCORED_DAYS_FOR_BEST_MONTH,
  );

  if (candidates.length === 0) {
    return null;
  }

  const best = candidates.reduce((top, row) => {
    const topAverage = top.averageScore as number;
    const average = row.averageScore as number;

    if (average > topAverage || (average === topAverage && row.scoredDays > top.scoredDays)) {
      return row;
    }

    return top;
  });

  return { month: best.month, average: best.averageScore as number };
}

export type DaySummary = { date: DateKey; score: number; summary: string };

/**
 * The day summaries the model may read: from each month the day with the
 * highest score and the day with the lowest, so the sample shows both ends and
 * not only good days. A month with one scored day gives that one. When there
 * are more than `MAX_DAY_SAMPLES`, the months are thinned evenly rather than
 * cutting off the end of the year. Each text is cut short; oldest first.
 */
export function pickDaySamples(days: DaySummary[]): DaySummary[] {
  const byMonth = new Map<string, DaySummary[]>();

  for (const day of days) {
    if (day.summary.trim() === "") {
      continue;
    }

    byMonth.set(monthOf(day.date), [...(byMonth.get(monthOf(day.date)) ?? []), day]);
  }

  const months = [...byMonth.keys()].sort();
  const keepMonths = Math.max(1, Math.floor(MAX_DAY_SAMPLES / 2));
  const chosenMonths =
    months.length <= keepMonths
      ? months
      : Array.from({ length: keepMonths }, (_, index) => months[Math.round((index * (months.length - 1)) / (keepMonths - 1))]);

  const picked: DaySummary[] = [];

  for (const month of new Set(chosenMonths)) {
    const inMonth = byMonth.get(month) ?? [];
    const highest = inMonth.reduce((top, day) => (day.score > top.score ? day : top));
    const lowest = inMonth.reduce((bottom, day) => (day.score < bottom.score ? day : bottom));

    picked.push(highest);

    if (lowest.date !== highest.date) {
      picked.push(lowest);
    }
  }

  return picked
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, MAX_DAY_SAMPLES)
    .map((day) => ({ ...day, summary: cut(day.summary) }));
}

function cut(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();

  return flat.length > MAX_SAMPLE_CHARS ? `${flat.slice(0, MAX_SAMPLE_CHARS).trimEnd()}...` : flat;
}

export type YearResolution = { title: string; achieved: boolean };

/**
 * "2 dari 3 tercapai" for the resolutions of the year, or "Tercapai" and "Belum
 * tercapai" when there is only one; null when the year had none (DESIGN.md §21.3).
 */
export function resolutionLine(resolutions: { total: number; achieved: number } | null): string | null {
  if (resolutions === null || resolutions.total === 0) {
    return null;
  }

  if (resolutions.total === 1) {
    return resolutions.achieved === 1 ? "Tercapai" : "Belum tercapai";
  }

  return `${resolutions.achieved} dari ${resolutions.total} tercapai`;
}

/** "Maret · rata-rata 74", the line of the best month. */
export function bestMonthLine(best: { month: string; average: number }): string {
  const [name] = formatMonthLabel(`${best.month}-01`).split(" ");

  return `${name} · rata-rata ${Math.round(best.average)}`;
}
