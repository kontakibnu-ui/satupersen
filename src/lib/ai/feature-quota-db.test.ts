import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * The allowance counter in the real local database (PRD.md §8): the limit holds
 * under taps at the same moment, a month adds up its days, a failed read is
 * given back, and users cannot touch it. Runs only against the local stack.
 */

const url = process.env.LOCAL_SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY as string;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY as string;

async function isReachable(): Promise<boolean> {
  if (!url || !anonKey || !serviceKey) {
    return false;
  }

  try {
    return (await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

const stackIsUp = await isReachable();
const password = "RahasiaUji123!";
const options = { auth: { persistSession: false, autoRefreshToken: false } };

describe.skipIf(!stackIsUp)("jatah fitur AI di database sungguhan", () => {
  let admin: SupabaseClient;
  let client: SupabaseClient;
  let userId = "";

  const reserve = async (date: string, from: string, limit: number) =>
    (
      await admin.rpc("reserve_feature_use", {
        p_user: userId,
        p_feature: "statement",
        p_from: from,
        p_date: date,
        p_limit: limit,
      })
    ).data as boolean;

  beforeAll(async () => {
    admin = createClient(url as string, serviceKey, options);
    const email = `jatah-${Date.now()}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });

    if (error || !data.user) {
      throw new Error("Gagal membuat user uji");
    }

    userId = data.user.id;
    client = createClient(url as string, anonKey, options);
    await client.auth.signInWithPassword({ email, password });
  });

  afterAll(async () => {
    await admin.auth.admin.deleteUser(userId);
  });

  it("batas sebulan dihitung dari semua harinya, juga saat diketuk bersamaan; bulan baru mulai lagi", async () => {
    expect(await reserve("2026-12-02", "2026-12-01", 3)).toBe(true);
    const taps = await Promise.all([1, 2, 3, 4].map(() => reserve("2026-12-19", "2026-12-01", 3)));
    expect(taps.filter(Boolean)).toHaveLength(2);
    expect(await reserve("2027-01-01", "2027-01-01", 3)).toBe(true);
  });

  it("yang gagal dikembalikan, dan nol berarti tidak ada jatah", async () => {
    await admin.rpc("release_feature_use", { p_user: userId, p_feature: "statement", p_date: "2026-12-19" });
    expect(await reserve("2026-12-19", "2026-12-01", 3)).toBe(true);
    expect(await reserve("2027-02-01", "2027-02-01", 0)).toBe(false);
  });

  it("user tidak bisa membaca, menulis, atau memanggil fungsinya", async () => {
    expect((await client.from("feature_uses").select("count")).error).not.toBeNull();
    expect((await client.from("feature_uses").delete().eq("user_id", userId)).error).not.toBeNull();
    expect(
      (await client.rpc("release_feature_use", { p_user: userId, p_feature: "statement", p_date: "2026-12-19" })).error,
    ).not.toBeNull();
  });
});
