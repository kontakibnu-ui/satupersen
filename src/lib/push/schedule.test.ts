import { describe, expect, it } from "vitest";
import {
  choosePush,
  dueReminder,
  isReminderWindowOpen,
  type PushSettings,
  type ReadyKind,
} from "@/lib/push/schedule";

const day = "2026-12-19";
const at = (clock: string) => {
  const [hours, minutes] = clock.split(":").map(Number);
  return { day, minuteOfDay: hours * 60 + minutes };
};

const allOn: PushSettings = {
  results: true,
  planMorning: true,
  writeEvening: true,
  planMorningSentOn: null,
  writeEveningSentOn: null,
};

describe("jendela pengingat (NOTIF-3)", () => {
  it.each([
    ["plan_morning", "06:59", false],
    ["plan_morning", "07:00", true],
    ["plan_morning", "07:15", true],
    ["plan_morning", "09:00", true],
    ["plan_morning", "09:01", false],
    ["write_evening", "19:59", false],
    ["write_evening", "20:00", true],
    ["write_evening", "22:00", true],
    ["write_evening", "22:01", false],
    ["write_evening", "07:30", false],
  ] as const)("%s pukul %s: %s", (kind, clock, open) => {
    expect(isReminderWindowOpen(kind, at(clock).minuteOfDay)).toBe(open);
  });
});

describe("pengingat yang jatuh sekarang (NOTIF-2, NOTIF-3)", () => {
  it("memilih menurut jam lokal", () => {
    expect(dueReminder(at("07:15"), allOn)).toBe("plan_morning");
    expect(dueReminder(at("20:30"), allOn)).toBe("write_evening");
    expect(dueReminder(at("12:00"), allOn)).toBeNull();
  });

  it("paling banyak sekali per tanggal lokal", () => {
    expect(dueReminder(at("07:15"), { ...allOn, planMorningSentOn: day })).toBeNull();
    expect(dueReminder(at("20:15"), { ...allOn, writeEveningSentOn: day })).toBeNull();
    expect(dueReminder(at("07:15"), { ...allOn, planMorningSentOn: "2026-12-18" })).toBe("plan_morning");
  });

  it("tidak mengulang saat zona pindah ke barat dan tanggal lokalnya mundur", () => {
    expect(dueReminder(at("07:15"), { ...allOn, planMorningSentOn: "2026-12-20" })).toBeNull();
  });

  it("menghormati sakelar masing-masing", () => {
    expect(dueReminder(at("07:15"), { ...allOn, planMorning: false })).toBeNull();
    expect(dueReminder(at("20:15"), { ...allOn, writeEvening: false })).toBeNull();
    expect(dueReminder(at("20:15"), { ...allOn, planMorning: false })).toBe("write_evening");
  });
});

describe("satu notifikasi per tick, hasil siap didahulukan (NOTIF-3)", () => {
  const choose = (clock: string, settings: PushSettings, ready: ReadyKind | null) =>
    choosePush({ moment: at(clock), settings, ready });

  it("laporan Senin 07:00 mendahului rencana pagi, lalu rencana pagi di tick berikutnya", () => {
    expect(choose("07:00", allOn, "report")).toBe("report");
    expect(choose("07:15", allOn, null)).toBe("plan_morning");
  });

  it("hasil siap yang dimatikan tidak menahan pengingat", () => {
    expect(choose("07:00", { ...allOn, results: false }, "report")).toBe("plan_morning");
    expect(choose("22:15", { ...allOn, results: false }, "analysis")).toBeNull();
  });

  it("tidak ada apa-apa, tidak ada notifikasi", () => {
    expect(choose("12:00", allOn, null)).toBeNull();
  });
});
