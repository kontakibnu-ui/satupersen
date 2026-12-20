import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendNotification = vi.hoisted(() => vi.fn());

vi.mock("web-push", async (original) => ({ ...(await original<typeof import("web-push")>()), sendNotification }));

import { WebPushError } from "web-push";
import { PUSH_MESSAGES } from "@/lib/push/messages";
import { pushPublicKey, sendPush } from "@/lib/push/send";

const device = { id: "perangkat-1", endpoint: "https://fcm.googleapis.com/fcm/send/rahasia", p256dh: "kunci", auth: "auth" };

const answer = (statusCode: number) => new WebPushError("ditolak", statusCode, {}, "isi", device.endpoint);

describe("mengirim satu notifikasi (NOTIF-3, NOTIF-5)", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});

  beforeEach(() => {
    sendNotification.mockReset();
    log.mockClear();
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "publik");
    vi.stubEnv("VAPID_PRIVATE_KEY", "privat");
    vi.stubEnv("VAPID_SUBJECT", "https://satupersen.example");
  });

  afterEach(() => vi.unstubAllEnvs());

  it("mengirim teks tetap dengan kunci VAPID dan batas waktu", async () => {
    sendNotification.mockResolvedValue({ statusCode: 201 });

    expect(await sendPush(device, "write_evening")).toBe("sent");
    expect(sendNotification).toHaveBeenCalledWith(
      { endpoint: device.endpoint, keys: { p256dh: "kunci", auth: "auth" } },
      JSON.stringify(PUSH_MESSAGES.write_evening),
      expect.objectContaining({ TTL: 7200, timeout: 10_000 }),
    );
  });

  it.each([404, 410])("jawaban %i berarti langganan sudah berakhir", async (status) => {
    sendNotification.mockRejectedValue(answer(status));

    expect(await sendPush(device, "report")).toBe("gone");
    expect(log).not.toHaveBeenCalled();
  });

  it("kegagalan lain dicatat dengan ID dan status saja, tanpa alamat", async () => {
    sendNotification.mockRejectedValueOnce(answer(500)).mockRejectedValueOnce(new Error("putus"));

    expect(await sendPush(device, "report")).toBe("failed");
    expect(await sendPush(device, "report")).toBe("failed");
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).toContain("perangkat-1");
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/rahasia|fcm\.googleapis/);
  });

  it("belum dikonfigurasi: kunci null, dan mengirim ditolak dengan jelas", async () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "");

    expect(pushPublicKey()).toBeNull();
    await expect(sendPush(device, "report")).rejects.toThrow("VAPID");
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
