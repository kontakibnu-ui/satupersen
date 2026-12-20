import { pushSupport, type PushSupport } from "@/lib/push/support";

/**
 * The browser's half of notifications (PRD.md NOTIF-1, NOTIF-6). Browser only.
 * Nothing here asks for permission or registers the service worker until the
 * user taps "Nyalakan notifikasi".
 */

const WORKER_URL = "/sw.js";
/** Subscribing talks to the browser maker's service, which some networks block without an answer. */
const SUBSCRIBE_TIMEOUT_MS = 20_000;

export type BrowserSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };

export type SubscribeResult =
  | { ok: true; subscription: BrowserSubscription }
  | { ok: false; reason: "denied" | "dismissed" | "failed" };

export function readPushSupport(): PushSupport {
  return pushSupport({
    hasServiceWorker: "serviceWorker" in navigator,
    hasPushManager: "PushManager" in window,
    permission: "Notification" in window ? Notification.permission : null,
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    maxTouchPoints: navigator.maxTouchPoints,
    isStandalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      // Safari on iPhone and iPad has its own, older answer.
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) {
    return null;
  }

  const registration = await navigator.serviceWorker.getRegistration(WORKER_URL);

  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** The address this browser gets notifications at, or null when it gets none. */
export async function currentEndpoint(): Promise<string | null> {
  return (await currentSubscription())?.endpoint ?? null;
}

/** Asks for permission and subscribes this browser. Call it only from a tap. */
export async function subscribeThisBrowser(publicKey: string): Promise<SubscribeResult> {
  const permission = await Notification.requestPermission();

  if (permission !== "granted") {
    return { ok: false, reason: permission === "denied" ? "denied" : "dismissed" };
  }

  try {
    const subscription = await withTimeout(subscribe(decodeKey(publicKey)), SUBSCRIBE_TIMEOUT_MS);
    const { endpoint, keys } = subscription.toJSON();

    if (!endpoint || !keys?.p256dh || !keys.auth) {
      throw new Error("The browser returned an incomplete subscription");
    }

    return { ok: true, subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } } };
  } catch (error) {
    console.error("subscribing to notifications failed", { kind: (error as Error).name });
    return { ok: false, reason: "failed" };
  }
}

async function subscribe(key: Uint8Array<ArrayBuffer>): Promise<PushSubscription> {
  await navigator.serviceWorker.register(WORKER_URL);

  const { pushManager } = await navigator.serviceWorker.ready;
  const existing = await pushManager.getSubscription();

  if (existing) {
    if (sameBytes(existing.options.applicationServerKey, key)) {
      return existing;
    }

    // Made with an older key of this server: the browser refuses a new one beside it.
    await existing.unsubscribe();
  }

  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Ends notifications in this browser. Answers false when the browser refused, which the server side still covers. */
export async function unsubscribeThisBrowser(): Promise<boolean> {
  try {
    const subscription = await currentSubscription();

    return subscription ? await subscription.unsubscribe() : true;
  } catch (error) {
    console.error("ending notifications in this browser failed", { kind: (error as Error).name });
    return false;
  }
}

/** Rejects when `work` takes longer than `ms`; the work itself cannot be cancelled. */
export function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;

  const limit = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new DOMException("Took too long", "TimeoutError")), ms);
  });

  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/** A VAPID public key arrives as base64url; Safari wants the bytes. */
function decodeKey(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");

  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) {
    return false;
  }

  const bytes = new Uint8Array(a);

  return bytes.every((byte, index) => byte === b[index]);
}
