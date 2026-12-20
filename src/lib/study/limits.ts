import { limitReached, PLAN_LIMITS, type Plan } from "@/config/plans";

/**
 * Plan rules of Belajar (PRD.md LEARN-5), read from src/config/plans.ts so a
 * number changes in one place. The server decides with these; screens only
 * show the result.
 */

/** Whether the account may make another material, given how many it has ever made. */
export function canAddMaterial(plan: Plan, materialsEverMade: number): boolean {
  return !limitReached(PLAN_LIMITS[plan].studyMaterials, materialsEverMade);
}

/**
 * AI checks still open today. `accountToday` counts every check the user made
 * today; `materialToday` counts the ones on this material. The plan says which
 * of the two its allowance counts.
 */
export function checksLeftToday(
  plan: Plan,
  used: { accountToday: number; materialToday: number },
): number {
  const { scope, perDay } = PLAN_LIMITS[plan].studyChecks;
  const spent = scope === "account" ? used.accountToday : used.materialToday;

  return Math.max(0, perDay - spent);
}

/** The sentence shown when no check is left today. */
export function checksUsedUpMessage(plan: Plan): string {
  const { perDay } = PLAN_LIMITS[plan].studyChecks;

  return plan === "premium"
    ? `Pemeriksaan AI hari ini sudah ${perDay} kali. Besok bisa lagi.`
    : `Pemeriksaan AI hari ini sudah terpakai. Paket gratis mendapat ${perDay}x sehari, besok bisa lagi.`;
}
