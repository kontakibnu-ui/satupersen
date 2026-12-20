import type { PushKind } from "@/lib/push/schedule";

/**
 * The words of every notification (PRD.md NOTIF-4, DESIGN.md §22.3). They are
 * fixed here on purpose: a notification shows on a locked screen and travels
 * through the browser maker's push service, so nothing about the user may ever
 * be put in it. Do not add a parameter to this file.
 */

export type PushMessage = {
  title: string;
  body: string;
  /** The screen a tap opens. Only paths of this site. */
  url: "/today" | "/reports";
  /** A newer notification of the same kind replaces the older one on the device. */
  tag: string;
};

export const PUSH_MESSAGES: Record<PushKind, PushMessage> = {
  plan_morning: {
    title: "Mau fokus ke apa hari ini?",
    body: "Tulis paling banyak tiga rencana.",
    url: "/today",
    tag: "plan-morning",
  },
  write_evening: {
    title: "Gimana harimu?",
    body: "Satu kalimat juga cukup.",
    url: "/today",
    tag: "write-evening",
  },
  analysis: {
    title: "Analisa harimu sudah jadi",
    body: "Ada satu hal kecil untuk besok.",
    url: "/today",
    tag: "results",
  },
  report: {
    title: "Laporanmu sudah jadi",
    body: "Ada satu fokus untuk ke depan.",
    url: "/reports",
    tag: "results",
  },
};

/**
 * How long the push service keeps trying to reach a device that is offline, in
 * seconds. A reminder is worthless after its window; a result still is the next morning.
 */
export const PUSH_TTL_SECONDS: Record<PushKind, number> = {
  plan_morning: 2 * 60 * 60,
  write_evening: 2 * 60 * 60,
  analysis: 12 * 60 * 60,
  report: 12 * 60 * 60,
};
