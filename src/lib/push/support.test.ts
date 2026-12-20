import { describe, expect, it } from "vitest";
import { pushSupport, type BrowserFacts } from "@/lib/push/support";

const chrome: BrowserFacts = {
  hasServiceWorker: true,
  hasPushManager: true,
  permission: "default",
  userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/143 Mobile Safari/537.36",
  platform: "Linux armv81",
  maxTouchPoints: 5,
  isStandalone: false,
};

const iphoneTab: BrowserFacts = {
  ...chrome,
  hasPushManager: false,
  permission: null,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Version/18.5 Mobile Safari/604.1",
  platform: "iPhone",
};

describe("bisa tidaknya notifikasi di browser ini (NOTIF-6)", () => {
  it("bisa, sebelum dan sesudah diizinkan", () => {
    expect(pushSupport(chrome)).toBe("supported");
    expect(pushSupport({ ...chrome, permission: "granted" })).toBe("supported");
  });

  it("izin ditolak", () => {
    expect(pushSupport({ ...chrome, permission: "denied" })).toBe("denied");
  });

  it("iPhone di tab Safari: pasang dulu", () => {
    expect(pushSupport(iphoneTab)).toBe("needs_install");
  });

  it("iPad yang mengaku Mac: pasang dulu", () => {
    expect(
      pushSupport({ ...iphoneTab, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel" }),
    ).toBe("needs_install");
  });

  it("iPhone dari layar utama: bisa, dan iOS lama yang terpasang tetap tidak didukung", () => {
    expect(
      pushSupport({ ...iphoneTab, isStandalone: true, hasPushManager: true, permission: "default" }),
    ).toBe("supported");
    expect(pushSupport({ ...iphoneTab, isStandalone: true })).toBe("unsupported");
  });

  it("Mac sungguhan dan browser tanpa push: tidak didukung", () => {
    expect(pushSupport({ ...iphoneTab, userAgent: "Macintosh", platform: "MacIntel", maxTouchPoints: 0 })).toBe(
      "unsupported",
    );
    expect(pushSupport({ ...chrome, hasServiceWorker: false })).toBe("unsupported");
  });
});
