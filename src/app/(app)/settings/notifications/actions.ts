"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { endpointSchema, subscriptionSchema, type PushSubscriptionInput } from "@/lib/push/endpoint";
import { pushPublicKey } from "@/lib/push/send";
import { rateLimitMessage, SETTINGS_RATE_LIMIT, takeRateLimit } from "@/lib/rate-limit";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Turning notifications on and off (PRD.md NOTIF-1, NOTIF-2). The tables are
 * written with the service role only, so every action takes the user from the
 * session and puts that id in the query itself.
 */

export type PushActionResult = { ok: true } | { ok: false; message: string };
export type DeviceStatus = { ok: true; on: boolean } | { ok: false; message: string };

const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";
const NOT_SAVED = "Belum tersimpan. Coba lagi sebentar lagi.";

const deviceSchema = z.object({ endpoint: endpointSchema });
const switchSchema = z.object({
  kind: z.enum(["results", "plan_morning", "write_evening"]),
  on: z.boolean(),
});

export type PushSwitch = z.infer<typeof switchSchema>["kind"];

function refresh(): void {
  revalidatePath("/settings/notifications");
  revalidatePath("/settings");
}

/** Whether the browser asking is one this account turned on. Another account may have used it before. */
export async function isDeviceOn(input: { endpoint: string }): Promise<DeviceStatus> {
  const parsed = deviceSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: true, on: false };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  // The address column is closed to user sessions, so the server looks it up for this user.
  const { data, error } = await createSupabaseAdminClient()
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", context.userId)
    .eq("endpoint", parsed.data.endpoint)
    .maybeSingle();

  return error ? { ok: false, message: "Belum bisa diperiksa. Coba lagi sebentar lagi." } : { ok: true, on: data !== null };
}

export async function turnOnDevice(input: PushSubscriptionInput): Promise<PushActionResult> {
  const parsed = subscriptionSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: "Browser ini belum bisa dipakai untuk notifikasi." };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  if (!pushPublicKey()) {
    return { ok: false, message: "Notifikasi sedang disiapkan." };
  }

  const wait = await takeRateLimit(context.userId, SETTINGS_RATE_LIMIT);

  if (wait > 0) {
    return { ok: false, message: rateLimitMessage(wait) };
  }

  const { error } = await createSupabaseAdminClient().rpc("save_push_subscription", {
    p_user: context.userId,
    p_endpoint: parsed.data.endpoint,
    p_p256dh: parsed.data.keys.p256dh,
    p_auth: parsed.data.keys.auth,
  });

  if (error) {
    console.error("saving a push subscription failed", { userId: context.userId, code: error.code });
    return { ok: false, message: NOT_SAVED };
  }

  refresh();
  return { ok: true };
}

export async function turnOffDevice(input: { endpoint: string }): Promise<PushActionResult> {
  const parsed = deviceSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: NOT_SAVED };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const wait = await takeRateLimit(context.userId, SETTINGS_RATE_LIMIT);

  if (wait > 0) {
    return { ok: false, message: rateLimitMessage(wait) };
  }

  const { error } = await createSupabaseAdminClient()
    .from("push_subscriptions")
    .delete()
    .eq("user_id", context.userId)
    .eq("endpoint", parsed.data.endpoint);

  if (error) {
    console.error("removing a push subscription failed", { userId: context.userId, code: error.code });
    return { ok: false, message: NOT_SAVED };
  }

  refresh();
  return { ok: true };
}

export async function setPushSwitch(input: { kind: PushSwitch; on: boolean }): Promise<PushActionResult> {
  const parsed = switchSchema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: NOT_SAVED };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const wait = await takeRateLimit(context.userId, SETTINGS_RATE_LIMIT);

  if (wait > 0) {
    return { ok: false, message: rateLimitMessage(wait) };
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("push_settings")
    .update({ [parsed.data.kind]: parsed.data.on, updated_at: new Date().toISOString() })
    .eq("user_id", context.userId)
    .select("user_id");

  if (error || (data ?? []).length === 0) {
    return { ok: false, message: NOT_SAVED };
  }

  refresh();
  return { ok: true };
}
