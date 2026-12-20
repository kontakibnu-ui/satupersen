import { describe, expect, it } from "vitest";
import { isPushServiceEndpoint, subscriptionSchema } from "@/lib/push/endpoint";

const p256dh = Buffer.alloc(65, 4).toString("base64url");
const auth = Buffer.alloc(16, 7).toString("base64url");

describe("alamat layanan push", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc:APA91b",
    "https://fcm.googleapis.com/wp/abc",
    "https://jmt17.google.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/QGabc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
  ])("menerima %s", (endpoint) => {
    expect(isPushServiceEndpoint(endpoint)).toBe(true);
  });

  it.each([
    ["alamat dalam jaringan server", "https://169.254.169.254/latest/meta-data"],
    ["localhost", "https://localhost/push"],
    ["tanpa HTTPS", "http://fcm.googleapis.com/fcm/send/abc"],
    ["port lain", "https://fcm.googleapis.com:8443/fcm/send/abc"],
    ["nama user di alamat", "https://fcm.googleapis.com@evil.example/x"],
    ["nama yang dibuat mirip", "https://fcm.googleapis.com.evil.example/x"],
    ["akhiran yang dibuat mirip", "https://evilpush.apple.com/x"],
    ["akhiran tanpa titik", "https://evilnotify.windows.com/x"],
    ["bukan alamat", "bukan alamat"],
    ["skema lain", "file:///etc/passwd"],
  ])("menolak %s", (_label, endpoint) => {
    expect(isPushServiceEndpoint(endpoint)).toBe(false);
  });
});

describe("langganan dari browser", () => {
  const endpoint = "https://fcm.googleapis.com/fcm/send/abc";

  it("menerima kunci dengan panjang yang benar dan membuang isian lain", () => {
    const parsed = subscriptionSchema.parse({ endpoint, expirationTime: null, keys: { p256dh, auth } });

    expect(parsed).toEqual({ endpoint, keys: { p256dh, auth } });
  });

  it.each([
    ["p256dh terlalu pendek", { p256dh: auth, auth }],
    ["auth terlalu panjang", { p256dh, auth: p256dh }],
    ["bukan base64url", { p256dh: "!".repeat(88), auth }],
    ["kunci kosong", { p256dh: "", auth: "" }],
  ])("menolak %s", (_label, keys) => {
    expect(subscriptionSchema.safeParse({ endpoint, keys }).success).toBe(false);
  });

  it("menolak alamat yang terlalu panjang", () => {
    expect(subscriptionSchema.safeParse({ endpoint: `${endpoint}${"a".repeat(2000)}`, keys: { p256dh, auth } }).success).toBe(
      false,
    );
  });
});
