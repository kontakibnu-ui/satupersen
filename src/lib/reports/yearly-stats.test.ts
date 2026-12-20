import { describe, expect, it } from "vitest";
import {
  bestMonth,
  bestMonthLine,
  buildMonthRows,
  MAX_DAY_SAMPLES,
  MAX_SAMPLE_CHARS,
  pickDaySamples,
  resolutionLine,
} from "@/lib/reports/yearly-stats";

const scoreOn = (date: string, score: number) => ({ date, score });

describe("buildMonthRows (REPORT-6)", () => {
  it("menghitung rata-rata skor dan mood, centang, dan pengeluaran per bulan, urut dari yang paling lama", () => {
    const rows = buildMonthRows(2026, {
      scores: [scoreOn("2026-03-02", 70), scoreOn("2026-03-03", 75), scoreOn("2026-01-10", 50)],
      moods: [
        { date: "2026-03-02", mood: 4 },
        { date: "2026-03-03", mood: 3 },
        { date: "2026-03-04", mood: null },
      ],
      checks: [{ date: "2026-03-02" }, { date: "2026-03-02" }, { date: "2026-01-10" }],
      spending: [
        { date: "2026-03-02", amount: 25_000 },
        { date: "2026-03-03", amount: 10_000 },
      ],
    });

    expect(rows).toEqual([
      { month: "2026-01", scoredDays: 1, averageScore: 50, averageMood: null, habitChecks: 1, spent: null },
      { month: "2026-03", scoredDays: 2, averageScore: 72.5, averageMood: 3.5, habitChecks: 2, spent: 35_000 },
    ]);
  });

  it("mengabaikan baris di luar tahun itu", () => {
    const rows = buildMonthRows(2026, {
      scores: [scoreOn("2025-12-31", 90), scoreOn("2027-01-01", 90), scoreOn("2026-06-15", 60)],
      moods: [],
      checks: [{ date: "2025-12-31" }],
      spending: [{ date: "2027-01-01", amount: 5000 }],
    });

    expect(rows.map((row) => row.month)).toEqual(["2026-06"]);
  });

  it("kosong bila tidak ada data sama sekali", () => {
    expect(buildMonthRows(2026, { scores: [], moods: [], checks: [], spending: [] })).toEqual([]);
  });
});

describe("bestMonth", () => {
  const row = (month: string, scoredDays: number, averageScore: number | null) => ({
    month,
    scoredDays,
    averageScore,
    averageMood: null,
    habitChecks: 0,
    spent: null,
  });

  it("bulan dengan rata-rata tertinggi di antara bulan yang punya cukup hari", () => {
    expect(bestMonth([row("2026-01", 10, 60), row("2026-02", 12, 74.4), row("2026-03", 9, 70)])).toEqual({
      month: "2026-02",
      average: 74.4,
    });
  });

  it("bulan dengan kurang dari 3 hari berskor tidak bisa jadi yang terbaik", () => {
    expect(bestMonth([row("2026-01", 10, 60), row("2026-02", 2, 99)])).toEqual({ month: "2026-01", average: 60 });
  });

  it("seri: yang lebih banyak harinya menang, lalu yang lebih awal", () => {
    expect(bestMonth([row("2026-01", 5, 70), row("2026-02", 9, 70), row("2026-03", 9, 70)])).toEqual({
      month: "2026-02",
      average: 70,
    });
  });

  it("null bila tidak ada bulan yang cukup", () => {
    expect(bestMonth([row("2026-01", 2, 80)])).toBeNull();
    expect(bestMonth([])).toBeNull();
  });
});

describe("pickDaySamples (REPORT-6)", () => {
  const day = (date: string, score: number, summary = `ringkasan ${date}`) => ({ date, score, summary });

  it("mengambil hari tertinggi dan terendah tiap bulan, bukan hanya hari baik", () => {
    const picked = pickDaySamples([
      day("2026-01-01", 50),
      day("2026-01-02", 90),
      day("2026-01-03", 30),
      day("2026-02-01", 60),
    ]);

    expect(picked.map((item) => item.date)).toEqual(["2026-01-02", "2026-01-03", "2026-02-01"]);
  });

  it("paling banyak 24, urut dari yang paling lama, dan tidak memotong akhir tahun", () => {
    const days = Array.from({ length: 12 }, (_, index) => {
      const month = String(index + 1).padStart(2, "0");

      return [day(`2026-${month}-01`, 40), day(`2026-${month}-02`, 80), day(`2026-${month}-03`, 60)];
    }).flat();
    const picked = pickDaySamples(days);

    expect(picked).toHaveLength(MAX_DAY_SAMPLES);
    expect(picked.map((item) => item.date)).toEqual([...picked.map((item) => item.date)].sort());
    expect(picked.at(-1)?.date.startsWith("2026-12")).toBe(true);
  });

  it("melewati ringkasan kosong dan memotong ringkasan yang panjang", () => {
    const picked = pickDaySamples([day("2026-05-01", 70, "   "), day("2026-05-02", 60, `a${" b".repeat(400)}`)]);

    expect(picked).toHaveLength(1);
    expect(picked[0].date).toBe("2026-05-02");
    expect(picked[0].summary.length).toBeLessThanOrEqual(MAX_SAMPLE_CHARS + 3);
    expect(picked[0].summary.endsWith("...")).toBe(true);
  });

  it("kosong bila tidak ada ringkasan", () => {
    expect(pickDaySamples([])).toEqual([]);
  });
});

describe("kalimat tahunan (DESIGN.md §21.3)", () => {
  it("resolusi: satu, beberapa, atau tidak ada", () => {
    expect(resolutionLine(null)).toBeNull();
    expect(resolutionLine({ total: 0, achieved: 0 })).toBeNull();
    expect(resolutionLine({ total: 1, achieved: 1 })).toBe("Tercapai");
    expect(resolutionLine({ total: 1, achieved: 0 })).toBe("Belum tercapai");
    expect(resolutionLine({ total: 3, achieved: 2 })).toBe("2 dari 3 tercapai");
  });

  it("bulan terbaik ditulis dengan nama bulan dan rata-rata bulat", () => {
    expect(bestMonthLine({ month: "2026-03", average: 74.4 })).toBe("Maret · rata-rata 74");
  });
});
