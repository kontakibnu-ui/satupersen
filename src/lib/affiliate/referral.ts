import { cookies } from "next/headers";
import { AFFILIATE } from "@/config/affiliate";
import { isAffiliateCode } from "@/lib/affiliate/code";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Records who invited a new account (PRD.md AFF-2). Server only, called once
 * from the consent step of onboarding, which every new account passes after it
 * is created, whether by email and password or by Google. The cookie goes
 * afterwards in every case: used, unknown, or the account's own code.
 *
 * A failure here must never stop someone from starting to use the app, so it is
 * logged with the user id and the account carries on without an origin.
 */
export async function recordReferralFromCookie(userId: string): Promise<void> {
  const store = await cookies();
  const code = store.get(AFFILIATE.cookieName)?.value;

  if (code === undefined) {
    return;
  }

  store.delete(AFFILIATE.cookieName);

  if (!isAffiliateCode(code)) {
    return;
  }

  const { error } = await createSupabaseAdminClient().rpc("record_referral", { p_user: userId, p_code: code });

  if (error) {
    console.error("recording who invited an account failed", { userId, code: error.code });
  }
}
