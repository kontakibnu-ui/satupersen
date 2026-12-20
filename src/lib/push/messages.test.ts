import { describe, expect, it } from "vitest";
import { PUSH_MESSAGES, PUSH_TTL_SECONDS } from "@/lib/push/messages";
import { REMINDER_WINDOW_MINUTES } from "@/lib/push/schedule";

const kinds = Object.keys(PUSH_MESSAGES) as (keyof typeof PUSH_MESSAGES)[];

describe("teks notifikasi (NOTIF-4)", () => {
  it.each(kinds)("%s: tetap, pendek, tanpa angka, emoji, atau isian", (kind) => {
    const { title, body } = PUSH_MESSAGES[kind];

    for (const text of [title, body]) {
      expect(text.length).toBeGreaterThan(0);
      expect(text.length).toBeLessThanOrEqual(40);
      // Scores and money are numbers; a placeholder would be a way in for personal text.
      expect(text).not.toMatch(/\d|%|Rp|\{|\$/);
      expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("membuka layar yang terkait", () => {
    expect(PUSH_MESSAGES.plan_morning.url).toBe("/today");
    expect(PUSH_MESSAGES.write_evening.url).toBe("/today");
    expect(PUSH_MESSAGES.analysis.url).toBe("/today");
    expect(PUSH_MESSAGES.report.url).toBe("/reports");
  });

  it("pengingat tidak sampai lagi setelah jendelanya lewat", () => {
    expect(PUSH_TTL_SECONDS.plan_morning).toBeLessThanOrEqual(REMINDER_WINDOW_MINUTES * 60);
    expect(PUSH_TTL_SECONDS.write_evening).toBeLessThanOrEqual(REMINDER_WINDOW_MINUTES * 60);
  });
});
