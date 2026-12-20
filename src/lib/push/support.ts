/**
 * Whether this browser can get notifications, and why not (PRD.md NOTIF-6).
 * Pure: the browser's answers are passed in, so every case is tested without one.
 */

export type PushSupport = "supported" | "needs_install" | "denied" | "unsupported";

export type BrowserFacts = {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  /** `Notification.permission`, or null when the browser has no Notification at all. */
  permission: "default" | "granted" | "denied" | null;
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  /** True when Satu Persen was opened from the home screen. */
  isStandalone: boolean;
};

/** An iPad says it is a Mac, but no Mac has a touch screen. */
export function isAppleMobile(facts: Pick<BrowserFacts, "userAgent" | "platform" | "maxTouchPoints">): boolean {
  return /iPhone|iPad|iPod/.test(facts.userAgent) || (facts.platform === "MacIntel" && facts.maxTouchPoints > 1);
}

export function pushSupport(facts: BrowserFacts): PushSupport {
  const canPush = facts.hasServiceWorker && facts.hasPushManager && facts.permission !== null;

  if (!canPush) {
    // On iPhone and iPad web push exists only in the installed app (iOS 16.4 and up).
    return isAppleMobile(facts) && !facts.isStandalone ? "needs_install" : "unsupported";
  }

  return facts.permission === "denied" ? "denied" : "supported";
}
