import type { DateKey } from "@/lib/dates";

/**
 * Resolusi tahunan (PRD.md GOAL-12, DESIGN.md §17.6). A resolution is a goal
 * marked for one year, so everything else about goals still holds; this file
 * only knows which year is offered, how resolutions are grouped, and the one
 * sentence that sums a year up. The numbers come from code, never from the AI.
 */

/** The year a new resolution is for: this year, or next year from 1 December (`today` is the user's local day). */
export function resolutionYearFor(today: DateKey): number {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  return month === 12 ? year + 1 : year;
}

/** A resolution's target month, stored as its first day: December of its year. */
export function resolutionTargetMonth(year: number): DateKey {
  return `${year}-12-01`;
}

export type ResolutionGroup<T> = { year: number; goals: T[] };

/**
 * Splits goals into resolutions, one group per year with the newest year first,
 * and the other goals. Order inside each part is kept.
 */
export function groupByResolution<T extends { resolutionYear: number | null }>(
  goals: readonly T[],
): { resolutions: ResolutionGroup<T>[]; others: T[] } {
  const byYear = new Map<number, T[]>();
  const others: T[] = [];

  for (const goal of goals) {
    if (goal.resolutionYear === null) {
      others.push(goal);
      continue;
    }

    const group = byYear.get(goal.resolutionYear);

    if (group) {
      group.push(goal);
    } else {
      byYear.set(goal.resolutionYear, [goal]);
    }
  }

  const resolutions = [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, group]) => ({ year, goals: group }));

  return { resolutions, others };
}

/**
 * The sentence under "Resolusi {tahun}": "1 dari 3 tercapai, 47 hari bergerak".
 * A day counts once even when it moved several resolutions of the year.
 */
export function resolutionSummary(
  goals: readonly { achievedOn: DateKey | null }[],
  movedDates: readonly DateKey[],
): string {
  const achieved = goals.filter((goal) => goal.achievedOn !== null).length;
  const reached =
    goals.length === 1 ? (achieved === 1 ? "Tercapai" : "Belum tercapai") : `${achieved} dari ${goals.length} tercapai`;
  const days = new Set(movedDates).size;
  const moved = days === 0 ? "belum ada hari bergerak" : `${days} hari bergerak`;

  return `${reached}, ${moved}`;
}
