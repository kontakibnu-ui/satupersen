import type { SupabaseClient } from "@supabase/supabase-js";
import { affiliateLink } from "@/lib/affiliate/code";
import type { CommissionRow, CommissionStatus } from "@/lib/affiliate/commission";
import { fetchAllRows } from "@/lib/paging";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * What the Afiliasi screen shows (PRD.md AFF-4). Server only. The code and the
 * commissions are read with the user's own session, so row level security
 * decides; the two counts need tables no user may read, so they are counted with
 * the service role and only the numbers leave this function (AFF-6).
 */

export type ScreenCommission = CommissionRow & { id: string; planMonths: number };

export type AffiliateScreen =
  | { joined: false }
  | {
      joined: true;
      status: "active" | "paused";
      link: string;
      signedUp: number;
      premium: number;
      /** Every commission, newest first. */
      commissions: ScreenCommission[];
    };

type CommissionRecord = { id: string; plan_months: number; amount: number; status: CommissionStatus; created_at: string };

export async function loadAffiliateScreen(supabase: SupabaseClient, userId: string): Promise<AffiliateScreen> {
  const { data: affiliate, error } = await supabase
    .from("affiliates")
    .select("id, code, status")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error("Data afiliasi tidak bisa dibaca");
  }

  if (!affiliate) {
    return { joined: false };
  }

  const affiliateId = affiliate.id as string;
  const admin = createSupabaseAdminClient();

  const [commissions, signedUp, payers] = await Promise.all([
    fetchAllRows<CommissionRecord>(
      (from, to) =>
        supabase
          .from("affiliate_commissions")
          .select("id, plan_months, amount, status, created_at")
          .eq("affiliate_id", affiliateId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to) as never,
      "Komisi tidak bisa dibaca",
    ),
    admin
      .from("referrals")
      .select("user_id", { count: "exact", head: true })
      .eq("affiliate_id", affiliateId)
      .then(({ count, error: countError }) => {
        if (countError) {
          throw new Error("Jumlah akun yang diajak tidak bisa dibaca");
        }

        return count ?? 0;
      }),
    fetchAllRows<{ referred_user_id: string }>(
      (from, to) =>
        admin
          .from("affiliate_commissions")
          .select("referred_user_id")
          .eq("affiliate_id", affiliateId)
          .neq("status", "void")
          .not("referred_user_id", "is", null)
          .order("id", { ascending: true })
          .range(from, to) as never,
      "Jumlah akun premium tidak bisa dibaca",
    ),
  ]);

  return {
    joined: true,
    status: affiliate.status === "paused" ? "paused" : "active",
    link: affiliateLink(process.env.NEXT_PUBLIC_APP_URL ?? "", affiliate.code as string),
    signedUp,
    // Invited accounts that paid at least once; who they are never leaves the server.
    premium: new Set(payers.map((row) => row.referred_user_id)).size,
    commissions: commissions.map((row) => ({
      id: row.id,
      planMonths: row.plan_months,
      amount: row.amount,
      status: row.status,
      createdAt: row.created_at,
    })),
  };
}
