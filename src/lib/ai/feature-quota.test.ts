import { describe, expect, it } from "vitest";
import { MONTHLY_TOKEN_SOFT_CAP, PLAN_LIMITS } from "@/config/plans";
import { featureAllowance } from "@/lib/ai/feature-quota";

describe("jatah fitur AI (PRD §8)", () => {
  it("screenshot dihitung per hari, e-statement dan analisa uang per bulan lokal", () => {
    expect(featureAllowance("premium", "receipt", "2026-12-19")).toEqual({ limit: 2, from: "2026-12-19" });
    expect(featureAllowance("premium", "statement", "2026-12-19")).toEqual({ limit: 4, from: "2026-12-01" });
    expect(featureAllowance("premium", "money", "2026-12-19")).toEqual({ limit: 4, from: "2026-12-01" });
    expect(featureAllowance("free", "statement", "2026-12-19").limit).toBe(0);
    expect(featureAllowance("free", "money", "2026-12-19").limit).toBe(0);
  });

  it("jatah premium yang dihabiskan sebulan masih di bawah batas token pengaman", () => {
    const limits = PLAN_LIMITS.premium;
    // Rough tokens per use (PRD §8); only the daily analysis has been measured.
    const month =
      30 * (1 + limits.reanalysesPerDay) * 3_000 +
      30 * limits.askPerDay * 3_000 +
      30 * limits.studyChecks.perDay * 5_000 +
      30 * limits.receiptReadsPerDay * 2_000 +
      limits.statementsPerMonth * 40_000 +
      limits.moneyAnalysesPerMonth * 10_000;

    expect(month).toBeLessThanOrEqual(MONTHLY_TOKEN_SOFT_CAP.premium);
  });
});
