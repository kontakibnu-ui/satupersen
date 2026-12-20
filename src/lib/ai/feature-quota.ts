import { PLAN_LIMITS, type Plan } from "@/config/plans";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { startOfMonthKey, type DateKey } from "@/lib/dates";

/**
 * The allowances of reading a screenshot, reading an e-statement, and the money
 * analysis (PRD.md §8). Server only. A use is taken before the model is called
 * and given back when the model gave nothing.
 */

export type QuotaFeature = "receipt" | "statement" | "money";

/** How many uses a plan gets, and over which days they are counted. */
export function featureAllowance(plan: Plan, feature: QuotaFeature, today: DateKey): { limit: number; from: DateKey } {
  const limits = PLAN_LIMITS[plan];

  if (feature === "receipt") {
    return { limit: limits.receiptReadsPerDay, from: today };
  }

  const limit = feature === "statement" ? limits.statementsPerMonth : limits.moneyAnalysesPerMonth;

  return { limit, from: startOfMonthKey(today) };
}

const USED_UP: Record<QuotaFeature, (limit: number) => string> = {
  receipt: (limit) => `Baca screenshot hari ini sudah ${limit} kali. Isi manual dulu, besok bisa lagi.`,
  statement: (limit) => `Bulan ini sudah ${limit} e-statement. Isi manual dulu, bisa lagi tanggal 1.`,
  money: (limit) => `Analisa uang bulan ini sudah ${limit} kali. Bisa lagi tanggal 1.`,
};

export async function reserveFeatureUse(input: {
  userId: string;
  plan: Plan;
  feature: QuotaFeature;
  today: DateKey;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const { limit, from } = featureAllowance(input.plan, input.feature, input.today);
  const { data, error } = await createSupabaseAdminClient().rpc("reserve_feature_use", {
    p_user: input.userId,
    p_feature: input.feature,
    p_from: from,
    p_date: input.today,
    p_limit: limit,
  });

  if (error) {
    console.error("reserving a feature use failed", { userId: input.userId, feature: input.feature, code: error.code });
    return { ok: false, message: "Belum bisa dimulai. Coba lagi sebentar lagi." };
  }

  return data === true ? { ok: true } : { ok: false, message: USED_UP[input.feature](limit) };
}

export async function releaseFeatureUse(userId: string, feature: QuotaFeature, today: DateKey): Promise<void> {
  const { error } = await createSupabaseAdminClient().rpc("release_feature_use", {
    p_user: userId,
    p_feature: feature,
    p_date: today,
  });

  if (error) {
    console.error("giving a feature use back failed", { userId, feature, code: error.code });
  }
}
