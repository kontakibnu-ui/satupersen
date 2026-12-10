import { describe, expect, it } from "vitest";
import { groupByResolution, resolutionSummary, resolutionTargetMonth, resolutionYearFor } from "./resolution";

describe("resolutionYearFor (GOAL-12)", () => {
  it("menawarkan tahun berjalan dari Januari sampai November", () => {
    expect(resolutionYearFor("2027-01-01")).toBe(2027);
    expect(resolutionYearFor("2027-06-15")).toBe(2027);
    expect(resolutionYearFor("2027-11-30")).toBe(2027);
  });

  it("menawarkan tahun depan mulai 1 Desember", () => {
    expect(resolutionYearFor("2026-12-01")).toBe(2027);
    expect(resolutionYearFor("2026-12-31")).toBe(2027);
  });
});

describe("resolutionTargetMonth", () => {
  it("targetnya Desember tahun itu, disimpan sebagai tanggal 1", () => {
    expect(resolutionTargetMonth(2027)).toBe("2027-12-01");
  });
});

describe("groupByResolution", () => {
  const goal = (id: string, resolutionYear: number | null) => ({ id, resolutionYear });

  it("mengelompokkan resolusi per tahun, tahun terbaru dulu, dan menjaga urutan di dalamnya", () => {
    const { resolutions, others } = groupByResolution([
      goal("a", null),
      goal("b", 2026),
      goal("c", 2027),
      goal("d", 2027),
      goal("e", null),
    ]);

    expect(resolutions.map((group) => [group.year, group.goals.map((item) => item.id)])).toEqual([
      [2027, ["c", "d"]],
      [2026, ["b"]],
    ]);
    expect(others.map((item) => item.id)).toEqual(["a", "e"]);
  });

  it("tanpa resolusi semuanya jadi tujuan lain", () => {
    const { resolutions, others } = groupByResolution([goal("a", null)]);

    expect(resolutions).toEqual([]);
    expect(others).toHaveLength(1);
  });
});

describe("resolutionSummary", () => {
  const open = { achievedOn: null };
  const done = { achievedOn: "2027-05-03" };

  it("menghitung yang tercapai dan hari bergerak, satu hari dihitung sekali", () => {
    expect(resolutionSummary([done, open, open], ["2027-01-02", "2027-01-02", "2027-01-05"])).toBe(
      "1 dari 3 tercapai, 2 hari bergerak",
    );
  });

  it("satu resolusi ditulis tercapai atau belum, bukan 0 dari 1", () => {
    expect(resolutionSummary([open], ["2027-01-02"])).toBe("Belum tercapai, 1 hari bergerak");
    expect(resolutionSummary([done], ["2027-01-02"])).toBe("Tercapai, 1 hari bergerak");
  });

  it("tanpa jejak menulis belum ada hari bergerak", () => {
    expect(resolutionSummary([open, open], [])).toBe("0 dari 2 tercapai, belum ada hari bergerak");
  });
});
