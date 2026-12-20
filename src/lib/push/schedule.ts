import type { DateKey } from "@/lib/dates";
import type { LocalMoment } from "@/lib/reports/period";

/**
 * Which notification a user gets in one tick (PRD.md NOTIF-2, NOTIF-3). Pure, so
 * the hours, the window, and the order are tested without a clock or a database.
 */

export type ReminderKind = "plan_morning" | "write_evening";
/** Something the same tick has just finished for the user. */
export type ReadyKind = "analysis" | "report";
export type PushKind = ReminderKind | ReadyKind;

export type PushSettings = {
  results: boolean;
  planMorning: boolean;
  writeEvening: boolean;
  /** The last local date each reminder was sent, or null when it never was. */
  planMorningSentOn: DateKey | null;
  writeEveningSentOn: DateKey | null;
};

/** The hours are fixed in this version (NOTIF-2), in minutes after local midnight. */
export const REMINDER_MINUTE: Record<ReminderKind, number> = {
  plan_morning: 7 * 60,
  write_evening: 20 * 60,
};

/** A reminder that is more than 2 hours late is dropped for that day (NOTIF-3). */
export const REMINDER_WINDOW_MINUTES = 2 * 60;

export function isReminderWindowOpen(kind: ReminderKind, minuteOfDay: number): boolean {
  const from = REMINDER_MINUTE[kind];

  return minuteOfDay >= from && minuteOfDay <= from + REMINDER_WINDOW_MINUTES;
}

/**
 * The reminder that may go out now, or null. Whether the day still needs it (no
 * plans yet, nothing written yet) is a question for the database, asked after this.
 */
export function dueReminder(moment: LocalMoment, settings: PushSettings): ReminderKind | null {
  const candidates = [
    { kind: "plan_morning", on: settings.planMorning, sentOn: settings.planMorningSentOn },
    { kind: "write_evening", on: settings.writeEvening, sentOn: settings.writeEveningSentOn },
  ] as const;

  const due = candidates.find(
    ({ kind, on, sentOn }) =>
      // A later date than today appears when the user moved their zone west: that local day already had its reminder.
      on && isReminderWindowOpen(kind, moment.minuteOfDay) && (sentOn === null || sentOn < moment.day),
  );

  return due?.kind ?? null;
}

/**
 * At most one notification per user per tick, and a finished result goes first;
 * the reminder keeps its turn for the next tick (NOTIF-3).
 */
export function choosePush(input: {
  moment: LocalMoment;
  settings: PushSettings;
  ready: ReadyKind | null;
}): PushKind | null {
  if (input.ready !== null && input.settings.results) {
    return input.ready;
  }

  return dueReminder(input.moment, input.settings);
}
