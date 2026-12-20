import { expect, test, type Page } from "@playwright/test";
import {
  applyColorScheme,
  colorSchemes,
  expectNoHorizontalScroll,
  expectNoSeriousAxeViolations,
  expectTouchTargetsAtLeast44,
  viewports,
} from "./support/layout-checks";
import {
  createTestUser,
  deleteTestUser,
  localStackIsRunning,
  readRows,
  seedPushDevice,
  signIn,
  type TestUser,
} from "./support/test-users";

/**
 * Notifikasi (PRD.md NOTIF-1, NOTIF-2, NOTIF-6, NOTIF-8, DESIGN.md §22) through
 * the real screen, service worker, server actions, and database. Only the
 * browser's push service is a stand-in: a test browser has no Google or Apple
 * push service behind it, so PushManager hands out a made-up subscription in
 * the push service's format. Sending is proven by src/lib/push/*.test.ts.
 *
 * The server needs VAPID keys (NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 * VAPID_SUBJECT). Without them only "Segera dibuka" is checked.
 */

const pushConfigured = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
const p256dh = Buffer.alloc(65, 4).toString("base64url");
const auth = Buffer.alloc(16, 7).toString("base64url");
let stackUp = false;
const created: TestUser[] = [];

test.beforeAll(async () => {
  stackUp = await localStackIsRunning();
});

test.afterAll(async () => {
  await Promise.all(created.map(deleteTestUser));
});

async function newUser(label: string): Promise<TestUser> {
  const user = await createTestUser(label, true);
  created.push(user);
  return user;
}

type BrowserKind = "push" | "denied" | "iphone-tab" | "unsupported";

/** Makes the browser answer like one of the cases of NOTIF-6, with a stand-in push service. */
async function prepareBrowser(page: Page, kind: BrowserKind): Promise<string> {
  const endpoint = `https://fcm.googleapis.com/fcm/send/uji-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

  if (kind === "push") {
    await page.context().grantPermissions(["notifications"]);
  }

  await page.addInitScript(
    ({ kind, endpoint, p256dh, auth }) => {
      if (kind === "iphone-tab") {
        Object.defineProperty(navigator, "userAgent", {
          get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Version/18.5 Mobile/15E148 Safari/604.1",
        });
        Object.defineProperty(navigator, "platform", { get: () => "iPhone" });
      }

      if (kind === "iphone-tab" || kind === "unsupported") {
        // Safari in a tab and older browsers have no push at all.
        delete (window as { PushManager?: unknown }).PushManager;
        return;
      }

      // Headless Chromium answers "denied" for Notification.permission even when the permission is granted,
      // so the answer is made here: "default" until it is asked for, then "granted" (or "denied" for that case).
      // A grant is kept across reloads, like in a real browser.
      let permission = kind === "denied" ? "denied" : localStorage.getItem("uji-izin") ?? "default";
      Object.defineProperty(Notification, "permission", { get: () => permission });
      Notification.requestPermission = async () => {
        permission = permission === "denied" ? "denied" : "granted";
        localStorage.setItem("uji-izin", permission);
        return permission as NotificationPermission;
      };

      const saved = "uji-langganan";
      const subscription = () => ({
        endpoint,
        options: { applicationServerKey: null },
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
        unsubscribe: async () => {
          localStorage.removeItem(saved);
          return true;
        },
      });

      PushManager.prototype.subscribe = async function subscribe() {
        localStorage.setItem(saved, "1");
        return subscription() as unknown as PushSubscription;
      };
      PushManager.prototype.getSubscription = async function getSubscription() {
        return (localStorage.getItem(saved) ? subscription() : null) as unknown as PushSubscription | null;
      };
    },
    { kind, endpoint, p256dh, auth },
  );

  return endpoint;
}

async function open(page: Page, user: TestUser, width = 360, height = 740): Promise<void> {
  await signIn(page.context(), user);
  await page.setViewportSize({ width, height });
  await page.goto("/settings/notifications");
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
}

const dayLine = (page: Page) => page.getByRole("region", { name: "Dalam sehari", exact: true });

test("belum dikonfigurasi: Segera dibuka, tanpa tombol", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.skip(pushConfigured, "Server ini sudah punya kunci VAPID");

  const user = await newUser("notif-belum");
  await open(page, user);

  await expect(page.getByRole("heading", { name: "Segera dibuka" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nyalakan notifikasi" })).toHaveCount(0);
});

test("nyalakan, atur sakelar, muat ulang, lalu matikan di perangkat ini (NOTIF-1, NOTIF-2)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.skip(!pushConfigured, "Kunci VAPID belum diisi untuk server uji");

  const user = await newUser("notif-nyala");
  const endpoint = await prepareBrowser(page, "push");
  await open(page, user);

  // Off until the user turns it on; nothing was asked when the page opened.
  await expect(page.getByRole("heading", { name: "Biar nggak kelewat" })).toBeVisible();
  expect(await readRows("push_subscriptions", `user_id=eq.${user.id}`)).toEqual([]);

  await page.getByRole("button", { name: "Nyalakan notifikasi" }).click();
  await expect(dayLine(page)).toBeVisible({ timeout: 15_000 });

  const switches = dayLine(page).getByRole("switch");
  await expect(switches).toHaveCount(3);
  for (const name of ["Rencana pagi", "Menulis malam", "Hasil siap"]) {
    await expect(dayLine(page).getByRole("switch", { name })).toBeChecked();
  }
  // Without WhatsApp the result of the day comes with Monday's report.
  await expect(dayLine(page).getByText("Senin")).toBeVisible();

  expect(await readRows("push_subscriptions", `user_id=eq.${user.id}&select=endpoint`)).toEqual([{ endpoint }]);
  expect(
    await readRows("push_settings", `user_id=eq.${user.id}&select=results,plan_morning,write_evening`),
  ).toEqual([{ results: true, plan_morning: true, write_evening: true }]);

  await Promise.all([
    page.waitForResponse((response) => response.request().method() === "POST"),
    dayLine(page).getByRole("switch", { name: "Rencana pagi" }).click(),
  ]);
  await expect(dayLine(page).getByRole("switch", { name: "Rencana pagi" })).not.toBeChecked();
  await expect
    .poll(async () => (await readRows<{ plan_morning: boolean }>("push_settings", `user_id=eq.${user.id}`))[0].plan_morning)
    .toBe(false);

  await page.reload();
  await expect(dayLine(page).getByRole("switch", { name: "Rencana pagi" })).not.toBeChecked({ timeout: 15_000 });
  await expect(dayLine(page).getByRole("switch", { name: "Menulis malam" })).toBeChecked();

  // Akun says how many devices get notifications.
  await page.goto("/settings");
  await expect(page.getByRole("link", { name: /Notifikasi/ })).toContainText("1 perangkat");

  await page.goto("/settings/notifications");
  await page.getByRole("button", { name: "Matikan di perangkat ini" }).click();
  await expect(page.getByRole("heading", { name: "Biar nggak kelewat" })).toBeVisible({ timeout: 15_000 });
  expect(await readRows("push_subscriptions", `user_id=eq.${user.id}`)).toEqual([]);

  await page.goto("/settings");
  await expect(page.getByRole("link", { name: /Notifikasi/ })).toContainText("Mati");
});

test("perangkat lain yang sudah nyala disebut, perangkat ini tetap mati", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.skip(!pushConfigured, "Kunci VAPID belum diisi untuk server uji");

  const user = await newUser("notif-lain");
  await seedPushDevice(user);
  await prepareBrowser(page, "push");
  await open(page, user);

  await expect(page.getByRole("heading", { name: "Biar nggak kelewat" })).toBeVisible();
  await expect(page.getByText("Sudah nyala di 1 perangkat lain.")).toBeVisible();
});

test("keluar dari akun mematikan notifikasi di browser ini (NOTIF-1)", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.skip(!pushConfigured, "Kunci VAPID belum diisi untuk server uji");

  const user = await newUser("notif-keluar");
  await prepareBrowser(page, "push");
  await open(page, user);
  await page.getByRole("button", { name: "Nyalakan notifikasi" }).click();
  await expect(dayLine(page)).toBeVisible({ timeout: 15_000 });
  expect(await readRows("push_subscriptions", `user_id=eq.${user.id}`)).toHaveLength(1);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });

  expect(await readRows("push_subscriptions", `user_id=eq.${user.id}`)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem("uji-langganan"))).toBeNull();
});

test("alasan yang jelas saat notifikasi tidak bisa dipakai (NOTIF-6)", async ({ browser }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.skip(!pushConfigured, "Kunci VAPID belum diisi untuk server uji");

  const user = await newUser("notif-alasan");
  const cases: [BrowserKind, string][] = [
    ["denied", "Notifikasi diblokir"],
    ["iphone-tab", "Pasang Satu Persen dulu"],
    ["unsupported", "Belum bisa di browser ini"],
  ];

  for (const [kind, heading] of cases) {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
    const page = await context.newPage();
    await prepareBrowser(page, kind);
    await open(page, user);

    await expect(page.getByRole("heading", { name: heading }), kind).toBeVisible();
    await expect(page.getByRole("button", { name: "Nyalakan notifikasi" }), kind).toHaveCount(0);
    await context.close();
  }
});

test("service worker bisa diambil tanpa masuk dan tanpa pengalihan (NOTIF-7)", async ({ request }) => {
  const response = await request.get("/sw.js", { maxRedirects: 0 });

  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("javascript");
  const body = await response.text();
  expect(body).toContain('addEventListener("push"');
  expect(body).not.toContain('addEventListener("fetch"');
});

test("layout Notifikasi: mati dan nyala, 3 lebar, terang dan gelap", async ({ page }) => {
  test.skip(!stackUp, "Supabase lokal belum jalan (npx supabase start)");
  test.skip(!pushConfigured, "Kunci VAPID belum diisi untuk server uji");
  test.setTimeout(240_000);

  const user = await newUser("notif-layout");
  await prepareBrowser(page, "push");
  await open(page, user);

  for (const state of ["mati", "nyala"] as const) {
    if (state === "nyala") {
      await page.getByRole("button", { name: "Nyalakan notifikasi" }).click();
      await expect(dayLine(page)).toBeVisible({ timeout: 15_000 });
    }

    for (const viewport of viewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });

      for (const scheme of colorSchemes) {
        await applyColorScheme(page, scheme);
        await expectNoHorizontalScroll(page);
        await expectNoSeriousAxeViolations(page);
        await expectTouchTargetsAtLeast44(page);
      }
    }
  }
});
