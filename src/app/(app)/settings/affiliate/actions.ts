"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { AFFILIATE } from "@/config/affiliate";
import { makeAffiliateCode } from "@/lib/affiliate/code";
import { formatRupiah } from "@/lib/format";
import { AFFILIATE_RATE_LIMIT, rateLimitMessage, takeRateLimit } from "@/lib/rate-limit";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Joining the programme and asking for a payout (PRD.md AFF-1, AFF-5, AFF-6).
 * Neither takes input from the browser: the user comes from the session, the
 * code from the server's random source, and every amount from the database and
 * src/config/affiliate.ts. Both are rate limited (RATE-1).
 */

export type AffiliateActionResult = { ok: true } | { ok: false; message: string };
export type PayoutResult = { ok: true; total: number } | { ok: false; message: string };

const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";
const TRY_LATER = "Belum berhasil. Coba lagi sebentar lagi.";

/** Postgres' "unique violation". */
const UNIQUE_VIOLATION = "23505";

export async function joinAffiliate(): Promise<AffiliateActionResult> {
  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const wait = await takeRateLimit(context.userId, AFFILIATE_RATE_LIMIT);

  if (wait > 0) {
    return { ok: false, message: rateLimitMessage(wait) };
  }

  const admin = createSupabaseAdminClient();

  // A code that is already taken is drawn again; a second tap that wins the race leaves the first code in place.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { error } = await admin
      .from("affiliates")
      .insert({ user_id: context.userId, code: makeAffiliateCode(randomInt) });

    if (!error || (error.code === UNIQUE_VIOLATION && error.message.includes("user_id"))) {
      revalidatePath("/settings/affiliate");
      return { ok: true };
    }

    if (error.code !== UNIQUE_VIOLATION) {
      console.error("joining the affiliate programme failed", { userId: context.userId, code: error.code });
      return { ok: false, message: TRY_LATER };
    }
  }

  return { ok: false, message: TRY_LATER };
}

export async function requestPayout(): Promise<PayoutResult> {
  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const wait = await takeRateLimit(context.userId, AFFILIATE_RATE_LIMIT);

  if (wait > 0) {
    return { ok: false, message: rateLimitMessage(wait) };
  }

  const { data, error } = await createSupabaseAdminClient().rpc("request_affiliate_payout", {
    p_user: context.userId,
    p_minimum: AFFILIATE.minimumPayout,
    p_hold_days: AFFILIATE.holdDays,
  });

  if (error) {
    if (error.message.includes("below_minimum")) {
      return { ok: false, message: `Bisa dicairkan mulai ${formatRupiah(AFFILIATE.minimumPayout)}.` };
    }

    console.error("asking for a payout failed", { userId: context.userId, code: error.code });
    return { ok: false, message: TRY_LATER };
  }

  revalidatePath("/settings/affiliate");
  return { ok: true, total: Number(data) };
}
