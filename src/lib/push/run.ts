import type { SupabaseClient } from "@supabase/supabase-js";
import { isValidTimeZone, type DateKey } from "@/lib/dates";
import {
  choosePush,
  type PushKind,
  type PushSettings,
  type ReadyKind,
  type ReminderKind,
} from "@/lib/push/schedule";
import type { PushDevice, SendOutcome } from "@/lib/push/send";
import { localMoment } from "@/lib/reports/period";

/**
 * The notification part of the scheduled tick (PRD.md NOTIF-2 to NOTIF-5).
 *
 * Idempotent without any memory of its own. A reminder is claimed by moving its
 * `*_sent_on` date forward before it is sent, and only one run can move it, so a
 * repeated or overlapping tick finds it already sent. A result has no date: the
 * caller names the users whose result was made in this very tick, and a result
 * is made once.
 *
 * The clock and the sender are passed in, as in the report runner, so tests can
 * pin them. Nothing a user wrote is read here: whether the day has writing is
 * answered by the database as a yes or no.
 */

export type RunPushOptions = {
  /** Service role client: the tick has no user session. */
  admin: SupabaseClient;
  now: Date;
  /** Users whose analysis or report was finished in this tick, never one with a crisis day. */
  ready: ReadonlyMap<string, ReadyKind>;
  send: (device: PushDevice, kind: PushKind) => Promise<SendOutcome>;
  /** True when the server sends the WhatsApp reminder, which replaces the evening one (NOTIF-2). */
  whatsAppReminders: boolean;
  /** Most reminders in one run, so one tick stays inside the request time limit; the rest wait for the next. */
  maxReminders?: number;
};

export type RunPushSummary = { notified: number; sent: number; failed: number; removed: number };

const DEFAULT_MAX_REMINDERS = 200;
const PARALLEL_USERS = 10;
const PAGE = 500;
/** Ids travel in the address of the request, so a lookup takes them in smaller groups. */
const LOOKUP_CHUNK = 150;

type SettingsRow = {
  user_id: string;
  results: boolean;
  plan_morning: boolean;
  write_evening: boolean;
  plan_morning_sent_on: DateKey | null;
  write_evening_sent_on: DateKey | null;
};

type Candidate = { userId: string; day: DateKey; kind: PushKind };

const SENT_ON_COLUMN: Record<ReminderKind, "plan_morning_sent_on" | "write_evening_sent_on"> = {
  plan_morning: "plan_morning_sent_on",
  write_evening: "write_evening_sent_on",
};

const isReminder = (kind: PushKind): kind is ReminderKind => kind in SENT_ON_COLUMN;

export async function runPush(options: RunPushOptions): Promise<RunPushSummary> {
  const { admin } = options;
  const summary: RunPushSummary = { notified: 0, sent: 0, failed: 0, removed: 0 };

  const candidates = await findCandidates(options);
  const results = candidates.filter((candidate) => !isReminder(candidate.kind));
  const reminders = await keepNeeded(options, candidates.filter((candidate) => isReminder(candidate.kind)));
  const devices = await loadDevices(admin, [...results, ...reminders].map((candidate) => candidate.userId));

  const hasDevice = (candidate: Candidate) => devices.has(candidate.userId);

  // Results first, and they are never held back by the limit: they have no later tick to wait for.
  const work = [
    ...results.filter(hasDevice),
    ...reminders.filter(hasDevice).slice(0, options.maxReminders ?? DEFAULT_MAX_REMINDERS),
  ];

  for (let start = 0; start < work.length; start += PARALLEL_USERS) {
    await Promise.all(
      work.slice(start, start + PARALLEL_USERS).map(async (candidate) => {
        if (isReminder(candidate.kind) && !(await claim(admin, candidate.userId, candidate.kind, candidate.day))) {
          return;
        }

        summary.notified += 1;
        await notify(options, candidate, devices.get(candidate.userId) ?? [], summary);
      }),
    );
  }

  return summary;
}

/** Everyone who turned notifications on and has something due at their own hour, one kind each. */
async function findCandidates({ admin, now, ready }: RunPushOptions): Promise<Candidate[]> {
  const candidates: Candidate[] = [];

  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("push_settings")
      .select("user_id, results, plan_morning, write_evening, plan_morning_sent_on, write_evening_sent_on")
      .order("user_id", { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) {
      throw new Error("Pengaturan notifikasi tidak bisa dibaca");
    }

    const rows = (data ?? []) as SettingsRow[];
    const zones = await loadTimeZones(admin, rows.map((row) => row.user_id));

    for (const row of rows) {
      const timeZone = zones.get(row.user_id);

      if (!timeZone || !isValidTimeZone(timeZone)) {
        continue;
      }

      const moment = localMoment(now, timeZone);
      const settings: PushSettings = {
        results: row.results,
        planMorning: row.plan_morning,
        writeEvening: row.write_evening,
        planMorningSentOn: row.plan_morning_sent_on,
        writeEveningSentOn: row.write_evening_sent_on,
      };
      const kind = choosePush({ moment, settings, ready: ready.get(row.user_id) ?? null });

      if (kind) {
        candidates.push({ userId: row.user_id, day: moment.day, kind });
      }
    }

    if (rows.length < PAGE) {
      return candidates;
    }
  }
}

async function loadTimeZones(admin: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const zones = new Map<string, string>();

  for (const ids of chunks(userIds)) {
    const { data, error } = await admin.from("profiles").select("id, timezone").in("id", ids);

    if (error) {
      throw new Error("Profil tidak bisa dibaca");
    }

    for (const profile of data ?? []) {
      zones.set(profile.id as string, profile.timezone as string);
    }
  }

  return zones;
}

/** Drops the reminders the day no longer needs: plans exist, something is written, or WhatsApp already asks. */
async function keepNeeded(options: RunPushOptions, reminders: Candidate[]): Promise<Candidate[]> {
  const { admin, whatsAppReminders } = options;
  const groups = new Map<string, { kind: ReminderKind; day: DateKey; userIds: string[] }>();

  for (const { userId, day, kind } of reminders) {
    const key = `${kind}|${day}`;
    const group = groups.get(key) ?? { kind: kind as ReminderKind, day, userIds: [] };
    group.userIds.push(userId);
    groups.set(key, group);
  }

  const needed: Candidate[] = [];

  for (const { kind, day, userIds } of groups.values()) {
    for (const ids of chunks(userIds)) {
      const done = new Set<string>();

      if (kind === "plan_morning") {
        const { data, error } = await admin.from("daily_plans").select("user_id").eq("date", day).in("user_id", ids);
        collect(done, data, error, "Rencana tidak bisa dibaca");
      } else {
        // A row may exist for the mood alone; only something other than spaces counts as writing.
        const { data, error } = await admin
          .from("entries")
          .select("user_id")
          .eq("date", day)
          .in("user_id", ids)
          .filter("content", "match", "\\S");
        collect(done, data, error, "Tulisan tidak bisa diperiksa");

        if (whatsAppReminders) {
          const { data: links, error: linkError } = await admin
            .from("whatsapp_links")
            .select("user_id")
            .eq("opted_in", true)
            .not("verified_at", "is", null)
            .in("user_id", ids);
          collect(done, links, linkError, "Nomor WhatsApp tidak bisa dibaca");
        }
      }

      needed.push(...ids.filter((id) => !done.has(id)).map((userId) => ({ userId, day, kind })));
    }
  }

  return needed;
}

function collect(into: Set<string>, rows: { user_id: string }[] | null, error: unknown, message: string): void {
  if (error) {
    throw new Error(message);
  }

  for (const row of rows ?? []) {
    into.add(row.user_id);
  }
}

async function loadDevices(admin: SupabaseClient, userIds: string[]): Promise<Map<string, PushDevice[]>> {
  const devices = new Map<string, PushDevice[]>();

  for (const ids of chunks(userIds)) {
    const { data, error } = await admin
      .from("push_subscriptions")
      .select("id, user_id, endpoint, p256dh, auth")
      .in("user_id", ids);

    if (error) {
      throw new Error("Langganan notifikasi tidak bisa dibaca");
    }

    for (const { user_id, ...device } of (data ?? []) as (PushDevice & { user_id: string })[]) {
      devices.set(user_id, [...(devices.get(user_id) ?? []), device]);
    }
  }

  return devices;
}

/** Takes the right to send this reminder today. Only one run can move the date forward. */
async function claim(admin: SupabaseClient, userId: string, kind: ReminderKind, day: DateKey): Promise<boolean> {
  const column = SENT_ON_COLUMN[kind];
  const { data, error } = await admin
    .from("push_settings")
    .update({ [column]: day })
    .eq("user_id", userId)
    .or(`${column}.is.null,${column}.lt.${day}`)
    .select("user_id");

  if (error) {
    console.error("claiming a reminder failed", { userId, kind });
  }

  return !error && (data?.length ?? 0) > 0;
}

/** Sends to every device of one user. There is no second try: the next reminder is tomorrow (NOTIF-5). */
async function notify(
  { admin, now, send }: RunPushOptions,
  { userId, kind }: Candidate,
  devices: PushDevice[],
  summary: RunPushSummary,
): Promise<void> {
  const outcomes = await Promise.all(devices.map(async (device) => ({ id: device.id, outcome: await send(device, kind) })));
  const idsOf = (wanted: SendOutcome) => outcomes.filter(({ outcome }) => outcome === wanted).map(({ id }) => id);
  const sent = idsOf("sent");
  const gone = idsOf("gone");

  summary.sent += sent.length;
  summary.failed += idsOf("failed").length;

  if (sent.length > 0) {
    const { error } = await admin.from("push_subscriptions").update({ last_sent_at: now.toISOString() }).in("id", sent);

    if (error) {
      console.error("saving the time of a notification failed", { userId });
    }
  }

  if (gone.length > 0) {
    const { error } = await admin.from("push_subscriptions").delete().in("id", gone);

    if (error) {
      console.error("deleting ended subscriptions failed", { userId });
    } else {
      summary.removed += gone.length;
    }
  }
}

function chunks(ids: string[]): string[][] {
  return Array.from({ length: Math.ceil(ids.length / LOOKUP_CHUNK) }, (_, index) =>
    ids.slice(index * LOOKUP_CHUNK, (index + 1) * LOOKUP_CHUNK),
  );
}
