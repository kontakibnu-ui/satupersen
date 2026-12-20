import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runPush, type RunPushOptions } from "@/lib/push/run";
import type { PushKind, ReadyKind } from "@/lib/push/schedule";
import type { SendOutcome } from "@/lib/push/send";

/**
 * Notifications in the real local database (PRD.md NOTIF-1 to NOTIF-5, NOTIF-8):
 * who may read and write the two tables, how a device is saved, and who gets
 * what in a tick. Only the push service is a stand-in.
 *
 * Runs only against the local Supabase stack, like src/lib/reports/run.test.ts.
 * Other test files share the database, so a tick is only judged by what it did
 * for the users of this file.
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

/** 19 December 2026 in Asia/Jakarta, at the given local time. */
const jakarta = (clock: string) => new Date(`2026-12-19T${clock}:00+07:00`);
const day = "2026-12-19";

describe.skipIf(!stackIsUp)("Notifikasi di database sungguhan (NOTIF)", () => {
  let admin: SupabaseClient;
  const created: string[] = [];
  const mine = new Set<string>();
  let counter = 0;

  async function makeUser(label: string, timezone = "Asia/Jakarta"): Promise<{ id: string; client: SupabaseClient }> {
    const email = `notif-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });

    if (error || !data.user) {
      throw new Error(`Gagal membuat user uji: ${error?.message}`);
    }

    created.push(data.user.id);
    mine.add(data.user.id);
    await must(admin.from("profiles").update({ timezone }).eq("id", data.user.id));

    const client = createClient(url as string, anonKey, options);
    await must(client.auth.signInWithPassword({ email, password }));

    return { id: data.user.id, client };
  }

  async function must<T extends { error: { message: string } | null }>(query: PromiseLike<T>): Promise<T> {
    const result = await query;

    if (result.error) {
      throw new Error(result.error.message);
    }

    return result;
  }

  async function addDevice(userId: string, endpoint = `https://fcm.googleapis.com/fcm/send/uji-${Date.now()}-${(counter += 1)}`) {
    await must(
      admin.rpc("save_push_subscription", { p_user: userId, p_endpoint: endpoint, p_p256dh: "kunci", p_auth: "auth" }),
    );
    return endpoint;
  }

  const devicesOf = async (userId: string) =>
    (await must(admin.from("push_subscriptions").select("id, endpoint, created_at, last_sent_at").eq("user_id", userId)))
      .data as { id: string; endpoint: string; created_at: string; last_sent_at: string | null }[];

  /** One tick. Returns what was sent to the users of this file, by endpoint. */
  async function tick(
    now: Date,
    extra: { ready?: [string, ReadyKind][]; whatsAppReminders?: boolean; answer?: (endpoint: string) => SendOutcome } = {},
  ) {
    const sent: { endpoint: string; kind: PushKind }[] = [];
    const ready: RunPushOptions["ready"] = new Map(extra.ready ?? []);

    const summary = await runPush({
      admin,
      now,
      ready,
      whatsAppReminders: extra.whatsAppReminders ?? false,
      send: async (device, kind) => {
        sent.push({ endpoint: device.endpoint, kind });
        return extra.answer?.(device.endpoint) ?? "sent";
      },
    });

    return { summary, kindsFor: (endpoint: string) => sent.filter((item) => item.endpoint === endpoint).map((item) => item.kind) };
  }

  beforeAll(() => {
    admin = createClient(url as string, serviceKey, options);
  });

  // Earlier tests of this file would otherwise stay due in the next one.
  beforeEach(async () => {
    if (mine.size > 0) {
      await must(admin.from("push_settings").delete().in("user_id", [...mine]));
      await must(admin.from("push_subscriptions").delete().in("user_id", [...mine]));
    }
  });

  afterAll(async () => {
    for (const id of created) {
      await admin.auth.admin.deleteUser(id);
    }
  });

  it("user hanya membaca tanggal perangkatnya sendiri; alamat dan kunci tertutup (NOTIF-8)", async () => {
    const a = await makeUser("rls-a");
    const b = await makeUser("rls-b");
    await addDevice(a.id);

    const own = await must(a.client.from("push_subscriptions").select("id, created_at, last_sent_at"));
    expect(own.data).toHaveLength(1);
    expect((await b.client.from("push_subscriptions").select("id")).data).toEqual([]);
    expect((await b.client.from("push_settings").select("results")).data).toEqual([]);
    expect((await must(a.client.from("push_settings").select("results, plan_morning, write_evening"))).data).toEqual([
      { results: true, plan_morning: true, write_evening: true },
    ]);

    for (const column of ["endpoint", "p256dh", "auth", "*"]) {
      expect((await a.client.from("push_subscriptions").select(column)).error, column).not.toBeNull();
    }
  });

  it("user tidak bisa menulis kedua tabel atau memanggil fungsinya (NOTIF-1)", async () => {
    const a = await makeUser("tulis");
    await addDevice(a.id);
    const before = await devicesOf(a.id);

    const attempts = await Promise.all([
      a.client.from("push_subscriptions").insert({ user_id: a.id, endpoint: "https://evil.example", p256dh: "x", auth: "x" }),
      a.client.from("push_subscriptions").delete().eq("user_id", a.id),
      a.client.from("push_settings").update({ results: false }).eq("user_id", a.id),
      a.client.rpc("save_push_subscription", { p_user: a.id, p_endpoint: "https://evil.example", p_p256dh: "x", p_auth: "x" }),
    ]);

    expect(attempts.every((attempt) => attempt.error !== null)).toBe(true);
    expect(await devicesOf(a.id)).toEqual(before);
  });

  it("menyimpan ulang browser yang sama tidak menambah perangkat; akun lain mengambil alih browsernya", async () => {
    const a = await makeUser("pindah-a");
    const b = await makeUser("pindah-b");
    const endpoint = await addDevice(a.id);
    const [first] = await devicesOf(a.id);

    await addDevice(a.id, endpoint);
    expect((await devicesOf(a.id)).map((device) => [device.id, device.created_at])).toEqual([[first.id, first.created_at]]);

    await addDevice(b.id, endpoint);
    expect(await devicesOf(a.id)).toEqual([]);
    expect(await devicesOf(b.id)).toHaveLength(1);
  });

  it("paling banyak 10 perangkat, yang terlama dilepas; sakelar yang sudah dipilih tidak berubah", async () => {
    const a = await makeUser("sepuluh");
    const first = await addDevice(a.id);
    await must(admin.from("push_settings").update({ plan_morning: false }).eq("user_id", a.id));

    for (let index = 0; index < 10; index += 1) {
      await addDevice(a.id);
    }

    const devices = await devicesOf(a.id);
    expect(devices).toHaveLength(10);
    expect(devices.some((device) => device.endpoint === first)).toBe(false);

    const settings = await must(admin.from("push_settings").select("plan_morning").eq("user_id", a.id).single());
    expect(settings.data).toEqual({ plan_morning: false });
  });

  it("rencana pagi: sekali sehari walau tick dipanggil berkali-kali dan bersamaan (NOTIF-3)", async () => {
    const a = await makeUser("pagi");
    const endpoint = await addDevice(a.id);

    expect((await tick(jakarta("06:59"))).kindsFor(endpoint)).toEqual([]);

    const together = await Promise.all([tick(jakarta("07:00")), tick(jakarta("07:00")), tick(jakarta("07:00"))]);
    expect(together.flatMap((run) => run.kindsFor(endpoint))).toEqual(["plan_morning"]);

    for (const clock of ["07:15", "08:00", "09:00"]) {
      expect((await tick(jakarta(clock))).kindsFor(endpoint), clock).toEqual([]);
    }

    expect((await devicesOf(a.id))[0].last_sent_at).not.toBeNull();
    const nextDay = await tick(new Date(jakarta("07:00").getTime() + 24 * 60 * 60 * 1000));
    expect(nextDay.kindsFor(endpoint)).toEqual(["plan_morning"]);
  });

  it("rencana pagi tidak dikirim bila rencana sudah ada, dan lewat 2 jam dilewati (NOTIF-2, NOTIF-3)", async () => {
    const a = await makeUser("punya-rencana");
    const endpoint = await addDevice(a.id);
    await must(admin.from("daily_plans").insert({ user_id: a.id, date: day, position: 1, title: "Sudah ada" }));
    expect((await tick(jakarta("07:15"))).kindsFor(endpoint)).toEqual([]);

    await must(admin.from("daily_plans").delete().eq("user_id", a.id));
    expect((await tick(jakarta("09:15"))).kindsFor(endpoint)).toEqual([]);
    expect((await tick(jakarta("08:45"))).kindsFor(endpoint)).toEqual(["plan_morning"]);
  });

  it("menulis malam: hanya bila belum ada tulisan; mood saja atau spasi saja belum dihitung menulis (NOTIF-2)", async () => {
    const moodOnly = await makeUser("mood");
    const written = await makeUser("menulis");
    const [moodDevice, writtenDevice] = [await addDevice(moodOnly.id), await addDevice(written.id)];

    await must(admin.from("entries").insert({ user_id: moodOnly.id, date: day, mood: 4, content: "  \n " }));
    await must(admin.from("entries").insert({ user_id: written.id, date: day, content: "Hari ini tenang." }));

    const run = await tick(jakarta("20:00"));
    expect(run.kindsFor(moodDevice)).toEqual(["write_evening"]);
    expect(run.kindsFor(writtenDevice)).toEqual([]);
  });

  it("menulis malam mengalah pada pengingat WhatsApp yang aktif (NOTIF-2)", async () => {
    const linked = await makeUser("wa-aktif");
    const stopped = await makeUser("wa-berhenti");
    const [linkedDevice, stoppedDevice] = [await addDevice(linked.id), await addDevice(stopped.id)];
    const phone = () => `62811${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

    for (const [user, optedIn] of [
      [linked, true],
      [stopped, false],
    ] as const) {
      await must(
        admin.from("whatsapp_links").insert({
          user_id: user.id,
          phone: phone(),
          verified_at: new Date().toISOString(),
          opted_in: optedIn,
        }),
      );
    }

    const withReminders = await tick(jakarta("20:00"), { whatsAppReminders: true });
    expect(withReminders.kindsFor(linkedDevice)).toEqual([]);
    expect(withReminders.kindsFor(stoppedDevice)).toEqual(["write_evening"]);

    // The server has no WhatsApp reminder yet: then nobody would be asked, so push does it.
    expect((await tick(jakarta("20:15"))).kindsFor(linkedDevice)).toEqual(["write_evening"]);
  });

  it("hasil siap mendahului rencana pagi, yang menunggu tick berikutnya (NOTIF-3)", async () => {
    const a = await makeUser("hasil");
    const endpoint = await addDevice(a.id);

    expect((await tick(jakarta("07:00"), { ready: [[a.id, "report"]] })).kindsFor(endpoint)).toEqual(["report"]);
    expect((await tick(jakarta("07:15"))).kindsFor(endpoint)).toEqual(["plan_morning"]);
    expect((await tick(jakarta("22:15"), { ready: [[a.id, "analysis"]] })).kindsFor(endpoint)).toEqual(["analysis"]);
  });

  it("sakelar yang mati tidak mengirim jenis itu (NOTIF-2)", async () => {
    const a = await makeUser("sakelar");
    const endpoint = await addDevice(a.id);
    await must(
      admin
        .from("push_settings")
        .update({ results: false, plan_morning: false, write_evening: false })
        .eq("user_id", a.id),
    );

    expect((await tick(jakarta("07:00"), { ready: [[a.id, "report"]] })).kindsFor(endpoint)).toEqual([]);
    expect((await tick(jakarta("20:00"))).kindsFor(endpoint)).toEqual([]);
  });

  it("mengikuti zona waktu profil", async () => {
    const wit = await makeUser("wit", "Asia/Jayapura");
    const endpoint = await addDevice(wit.id);

    // 05:00 in Jakarta is 07:00 in Jayapura.
    expect((await tick(jakarta("04:45"))).kindsFor(endpoint)).toEqual([]);
    expect((await tick(jakarta("05:00"))).kindsFor(endpoint)).toEqual(["plan_morning"]);
  });

  it("langganan yang berakhir dihapus, yang gagal disimpan tanpa percobaan ulang (NOTIF-5)", async () => {
    const a = await makeUser("akhir");
    const [gone, broken, fine] = [await addDevice(a.id), await addDevice(a.id), await addDevice(a.id)];
    const answer = (endpoint: string): SendOutcome => (endpoint === gone ? "gone" : endpoint === broken ? "failed" : "sent");

    const run = await tick(jakarta("07:00"), { answer });
    expect([gone, broken, fine].map((endpoint) => run.kindsFor(endpoint).length)).toEqual([1, 1, 1]);

    const left = await devicesOf(a.id);
    expect(left.map((device) => device.endpoint).sort()).toEqual([broken, fine].sort());
    expect(left.find((device) => device.endpoint === broken)?.last_sent_at).toBeNull();
    expect((await tick(jakarta("07:15"))).kindsFor(broken)).toEqual([]);
  });

  it("menghapus akun menghapus perangkat dan pengaturannya (NOTIF-8)", async () => {
    const a = await makeUser("hapus");
    const endpoint = await addDevice(a.id);
    await must(admin.auth.admin.deleteUser(a.id));

    expect((await must(admin.from("push_subscriptions").select("id").eq("endpoint", endpoint))).data).toEqual([]);
    expect((await must(admin.from("push_settings").select("user_id").eq("user_id", a.id))).data).toEqual([]);
  });
});
