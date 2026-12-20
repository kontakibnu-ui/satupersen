import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AFFILIATE } from "@/config/affiliate";
import { commissionFor } from "@/lib/affiliate/commission";

/**
 * Afiliasi in the real local database (PRD.md AFF-2, AFF-3, AFF-5 to AFF-8): who
 * may read and write the three tables, one inviter per account, one commission
 * per payment, the payout lock, and what account deletion leaves behind.
 *
 * Runs only against the local Supabase stack, like src/lib/push/push-db.test.ts.
 */

const url = process.env.LOCAL_SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY as string;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY as string;

async function isReachable(): Promise<boolean> {
  if (!url || !anonKey || !serviceKey) {
    return false;
  }

  try {
    const response = await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}

const stackIsUp = await isReachable();
const password = "RahasiaUji123!";
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const DAY_MS = 24 * 60 * 60 * 1000;

describe.skipIf(!stackIsUp)("Afiliasi di database sungguhan (AFF)", () => {
  let admin: SupabaseClient;
  const created: string[] = [];
  let counter = 0;

  async function must<T extends { error: { message: string } | null }>(query: PromiseLike<T>): Promise<T> {
    const result = await query;

    if (result.error) {
      throw new Error(result.error.message);
    }

    return result;
  }

  async function makeUser(label: string): Promise<{ id: string; client: SupabaseClient }> {
    const email = `afiliasi-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });

    if (error || !data.user) {
      throw new Error(`Gagal membuat user uji: ${error?.message}`);
    }

    created.push(data.user.id);
    const client = createClient(url as string, anonKey, options);
    await must(client.auth.signInWithPassword({ email, password }));

    return { id: data.user.id, client };
  }

  /** A fresh valid code: the alphabet has no 0, 1, i, l, or o. */
  function newCode(): string {
    const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
    let value = Date.now() * 1000 + (counter += 1);
    let code = "";

    for (let index = 0; index < 8; index += 1) {
      code += alphabet[value % alphabet.length];
      value = Math.floor(value / alphabet.length) + index * 7;
    }

    return code;
  }

  async function makeAffiliate(userId: string, status: "active" | "paused" = "active") {
    const { data } = await must(admin.from("affiliates").insert({ user_id: userId, code: newCode(), status }).select("id, code").single());
    return data as { id: string; code: string };
  }

  const refer = async (userId: string, code: string) =>
    (await must(admin.rpc("record_referral", { p_user: userId, p_code: code }))).data as boolean;

  const pay = async (payer: string, months: number, price: number, ref = `pay-${Date.now()}-${(counter += 1)}`) =>
    (
      await must(
        admin.rpc("record_affiliate_commission", {
          p_payer: payer,
          p_provider_ref: ref,
          p_plan_months: months,
          p_base_amount: price,
          p_amount: commissionFor(price),
        }),
      )
    ).data as string | null;

  const commissionsOf = async (affiliateId: string) =>
    (await must(admin.from("affiliate_commissions").select("*").eq("affiliate_id", affiliateId).order("created_at")))
      .data as { id: string; amount: number; status: string; referred_user_id: string | null; created_at: string }[];

  /** Moves a commission back in time, so the 14 day hold is behind it. */
  const age = async (commissionId: string, days: number) =>
    must(
      admin
        .from("affiliate_commissions")
        .update({ created_at: new Date(Date.now() - days * DAY_MS).toISOString() })
        .eq("id", commissionId),
    );

  const payout = (userId: string) =>
    admin.rpc("request_affiliate_payout", {
      p_user: userId,
      p_minimum: AFFILIATE.minimumPayout,
      p_hold_days: AFFILIATE.holdDays,
    });

  beforeAll(() => {
    admin = createClient(url as string, serviceKey, options);
  });

  afterAll(async () => {
    for (const id of created) {
      await admin.auth.admin.deleteUser(id);
    }
  });

  it("kode harus 8 karakter dari alfabet tanpa karakter mirip; satu kode per akun (AFF-1)", async () => {
    const a = await makeUser("kode");

    for (const code of ["abcd234", "abcd2340", "ABCD2345", "abcdo345", "abcd1345"]) {
      expect((await admin.from("affiliates").insert({ user_id: a.id, code })).error, code).not.toBeNull();
    }

    await makeAffiliate(a.id);
    expect((await admin.from("affiliates").insert({ user_id: a.id, code: newCode() })).error).not.toBeNull();
  });

  it("asal akun: sekali, hanya kode aktif, tidak untuk diri sendiri (AFF-2, AFF-7)", async () => {
    const inviter = await makeUser("pengajak");
    const other = await makeUser("pengajak-lain");
    const paused = await makeUser("dijeda");
    const invited = await makeUser("diajak");
    const [code, otherCode, pausedCode] = [
      await makeAffiliate(inviter.id),
      await makeAffiliate(other.id),
      await makeAffiliate(paused.id, "paused"),
    ];

    expect(await refer(inviter.id, code.code)).toBe(false);
    expect(await refer(invited.id, "zzzz2222")).toBe(false);
    expect(await refer(invited.id, pausedCode.code)).toBe(false);
    expect(await refer(invited.id, code.code)).toBe(true);
    expect(await refer(invited.id, otherCode.code)).toBe(false);

    const rows = (await must(admin.from("referrals").select("affiliate_id").eq("user_id", invited.id))).data;
    expect(rows).toEqual([{ affiliate_id: code.id }]);
    expect((await must(admin.from("referrals").select("user_id").eq("user_id", inviter.id))).data).toEqual([]);
  });

  it("komisi 20% sekali per pembayaran, termasuk perpanjangan; tanpa pengajak tanpa komisi (AFF-3)", async () => {
    const inviter = await makeUser("komisi");
    const invited = await makeUser("pembayar");
    const stranger = await makeUser("tanpa-pengajak");
    const code = await makeAffiliate(inviter.id);
    await refer(invited.id, code.code);

    const ref = `pay-ulang-${Date.now()}`;
    expect(await pay(invited.id, 6, 129_000, ref)).not.toBeNull();
    // The provider repeats its webhook: nothing new.
    expect(await pay(invited.id, 6, 129_000, ref)).toBeNull();
    expect(await pay(invited.id, 1, 29_000)).not.toBeNull();
    expect(await pay(stranger.id, 12, 199_000)).toBeNull();

    const rows = await commissionsOf(code.id);
    expect(rows.map((row) => [row.amount, row.status])).toEqual([
      [25_800, "earned"],
      [5_800, "earned"],
    ]);

    // Paused later: the invited account's renewals still count (AFF-1).
    await must(admin.from("affiliates").update({ status: "paused" }).eq("id", code.id));
    expect(await pay(invited.id, 3, 74_000)).not.toBeNull();
  });

  it("database menolak jumlah yang lebih besar dari harganya dan paket yang tidak ada", async () => {
    const inviter = await makeUser("cek");
    const invited = await makeUser("cek-bayar");
    const code = await makeAffiliate(inviter.id);
    await refer(invited.id, code.code);

    const tooMuch = await admin.rpc("record_affiliate_commission", {
      p_payer: invited.id,
      p_provider_ref: `besar-${Date.now()}`,
      p_plan_months: 1,
      p_base_amount: 29_000,
      p_amount: 29_001,
    });
    const noPackage = await admin.rpc("record_affiliate_commission", {
      p_payer: invited.id,
      p_provider_ref: `paket-${Date.now()}`,
      p_plan_months: 2,
      p_base_amount: 29_000,
      p_amount: 5_800,
    });

    expect(tooMuch.error).not.toBeNull();
    expect(noPackage.error).not.toBeNull();
  });

  it("pengembalian dana membatalkan komisi yang belum dibayar (AFF-3)", async () => {
    const inviter = await makeUser("batal");
    const invited = await makeUser("batal-bayar");
    const code = await makeAffiliate(inviter.id);
    await refer(invited.id, code.code);
    const ref = `refund-${Date.now()}`;
    await pay(invited.id, 6, 129_000, ref);

    expect((await must(admin.rpc("void_affiliate_commission", { p_provider_ref: ref }))).data).toBe(true);
    expect((await must(admin.rpc("void_affiliate_commission", { p_provider_ref: ref }))).data).toBe(false);
    expect((await commissionsOf(code.id))[0].status).toBe("void");
  });

  it("pencairan: minimum, masa tahan, satu permintaan walau diketuk bersamaan (AFF-5)", async () => {
    const inviter = await makeUser("cair");
    const invited = await makeUser("cair-bayar");
    const code = await makeAffiliate(inviter.id);
    await refer(invited.id, code.code);

    const big = (await pay(invited.id, 12, 199_000)) as string;
    const small = (await pay(invited.id, 6, 129_000)) as string;
    const fresh = (await pay(invited.id, 1, 29_000)) as string;

    // 39.800 past the hold is under the minimum.
    await age(big, AFFILIATE.holdDays + 1);
    expect((await payout(inviter.id)).error?.message).toContain("below_minimum");

    await age(small, AFFILIATE.holdDays);
    const taps = await Promise.all([payout(inviter.id), payout(inviter.id), payout(inviter.id)]);
    expect(taps.filter((tap) => tap.error === null).map((tap) => tap.data)).toEqual([39_800 + 25_800]);
    expect(taps.filter((tap) => tap.error?.message.includes("below_minimum"))).toHaveLength(2);

    const rows = await commissionsOf(code.id);
    expect(Object.fromEntries(rows.map((row) => [row.id, row.status]))).toEqual({
      [big]: "requested",
      [small]: "requested",
      [fresh]: "earned",
    });

    const stranger = await makeUser("bukan-afiliator");
    expect((await payout(stranger.id)).error?.message).toContain("not_affiliate");
  });

  it("pengajak hanya membaca kode dan komisinya, tanpa identitas pembayar; asal akun tertutup (AFF-6)", async () => {
    const inviter = await makeUser("baca");
    const invited = await makeUser("baca-bayar");
    const code = await makeAffiliate(inviter.id);
    await refer(invited.id, code.code);
    await pay(invited.id, 3, 74_000);

    expect((await must(inviter.client.from("affiliates").select("code"))).data).toEqual([{ code: code.code }]);
    expect(
      (await must(inviter.client.from("affiliate_commissions").select("plan_months, amount, status"))).data,
    ).toEqual([{ plan_months: 3, amount: 14_800, status: "earned" }]);

    for (const column of ["referred_user_id", "provider_ref", "*"]) {
      expect((await inviter.client.from("affiliate_commissions").select(column)).error, column).not.toBeNull();
    }

    // Nobody reads who invited whom, not even the two people involved.
    for (const client of [inviter.client, invited.client]) {
      const { data, error } = await client.from("referrals").select("user_id");
      expect(error !== null || (data ?? []).length === 0).toBe(true);
    }

    // The invited account sees nothing of the inviter.
    expect((await must(invited.client.from("affiliates").select("code"))).data).toEqual([]);
    expect((await must(invited.client.from("affiliate_commissions").select("amount"))).data).toEqual([]);
  });

  it("user tidak bisa menulis tabel afiliasi atau memanggil fungsinya (AFF-6)", async () => {
    const a = await makeUser("tulis");
    const b = await makeUser("tulis-lain");
    const code = await makeAffiliate(b.id);

    const attempts = await Promise.all([
      a.client.from("affiliates").insert({ user_id: a.id, code: newCode() }),
      a.client.from("referrals").insert({ user_id: a.id, affiliate_id: code.id }),
      a.client.from("affiliate_commissions").insert({
        affiliate_id: code.id,
        provider_ref: "palsu",
        plan_months: 12,
        base_amount: 199_000,
        amount: 199_000,
      }),
      b.client.from("affiliates").update({ status: "active" }).eq("id", code.id).select("id"),
      a.client.rpc("record_referral", { p_user: a.id, p_code: code.code }),
      b.client.rpc("request_affiliate_payout", { p_user: b.id, p_minimum: 0, p_hold_days: 0 }),
      a.client.rpc("record_affiliate_commission", {
        p_payer: a.id,
        p_provider_ref: "palsu",
        p_plan_months: 12,
        p_base_amount: 199_000,
        p_amount: 39_800,
      }),
    ]);

    attempts.forEach((attempt, index) => {
      const refused = attempt.error !== null || ((attempt.data as unknown[] | null) ?? []).length === 0;
      expect(refused, `percobaan ${index}`).toBe(true);
    });
    expect((await must(admin.from("affiliates").select("id").eq("user_id", a.id))).data).toEqual([]);
    expect((await must(admin.from("referrals").select("user_id").eq("user_id", a.id))).data).toEqual([]);
  });

  it("akun yang diajak dihapus: komisinya tetap tanpa identitas; pengajak dihapus: semuanya ikut hangus (AFF-8)", async () => {
    const inviter = await makeUser("hapus-pengajak");
    const invited = await makeUser("hapus-diajak");
    const code = await makeAffiliate(inviter.id);
    await refer(invited.id, code.code);
    await pay(invited.id, 6, 129_000);

    await must(admin.auth.admin.deleteUser(invited.id));
    const kept = await commissionsOf(code.id);
    expect(kept.map((row) => [row.amount, row.referred_user_id])).toEqual([[25_800, null]]);

    await must(admin.auth.admin.deleteUser(inviter.id));
    expect((await must(admin.from("affiliates").select("id").eq("id", code.id))).data).toEqual([]);
    expect(await commissionsOf(code.id)).toEqual([]);
    expect((await must(admin.from("referrals").select("user_id").eq("affiliate_id", code.id))).data).toEqual([]);
  });
});
