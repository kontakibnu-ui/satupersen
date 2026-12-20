import { sendNotification, WebPushError } from "web-push";
import { PUSH_MESSAGES, PUSH_TTL_SECONDS } from "@/lib/push/messages";
import type { PushKind } from "@/lib/push/schedule";

/**
 * Talks to the browser makers' push services (PRD.md NOTIF-3, NOTIF-5). Server
 * only: it signs with the private VAPID key.
 */

export type PushDevice = { id: string; endpoint: string; p256dh: string; auth: string };

/** "gone" means the browser threw the subscription away, so it has to be deleted. */
export type SendOutcome = "sent" | "gone" | "failed";

const SEND_TIMEOUT_MS = 10_000;

function vapidDetails(): { subject: string; publicKey: string; privateKey: string } | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();

  return publicKey && privateKey && subject ? { subject, publicKey, privateKey } : null;
}

/** The key a browser needs to subscribe, or null while the server is not set up for push. */
export function pushPublicKey(): string | null {
  return vapidDetails()?.publicKey ?? null;
}

export async function sendPush(device: PushDevice, kind: PushKind): Promise<SendOutcome> {
  const details = vapidDetails();

  if (!details) {
    throw new Error("VAPID keys are empty, so notifications cannot be sent");
  }

  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
      JSON.stringify(PUSH_MESSAGES[kind]),
      { vapidDetails: details, TTL: PUSH_TTL_SECONDS[kind], timeout: SEND_TIMEOUT_MS },
    );

    return "sent";
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : null;

    if (status === 404 || status === 410) {
      return "gone";
    }

    // Only the device id and the status: the address is what lets somebody send to this browser (NOTIF-5).
    console.error("push failed", { deviceId: device.id, status, kind: (error as Error).name });
    return "failed";
  }
}
