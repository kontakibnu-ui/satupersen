/**
 * The service worker of Satu Persen. It does two things only: show a
 * notification, and open the right screen when it is tapped (PRD.md NOTIF-7).
 * No fetch handler and no cache on purpose: there is no offline mode, and a
 * cached page could show one account's diary to the next person on the device.
 *
 * Plain JavaScript, because the browser loads this file as it is.
 */

self.addEventListener("install", () => {
  // Nothing is cached, so a new version can take over at once.
  self.skipWaiting();
});

/** Only a path of this site may be opened, whatever the message says. */
function safePath(value) {
  try {
    const target = new URL(String(value), self.location.origin);
    return target.origin === self.location.origin ? target.pathname : "/today";
  } catch {
    return "/today";
  }
}

self.addEventListener("push", (event) => {
  let message = null;

  try {
    message = event.data ? event.data.json() : null;
  } catch {
    // Not our message. Browsers require a notification for every push, so a plain one is shown below.
    message = null;
  }

  const title = message && typeof message.title === "string" ? message.title : "Satu Persen";
  const body = message && typeof message.body === "string" ? message.body : "Ada kabar baru untukmu.";
  const tag = message && typeof message.tag === "string" ? message.tag : "general";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      lang: "id",
      icon: "/icons/icon-192.png",
      data: { path: safePath(message ? message.url : "/today") },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const path = safePath(event.notification.data ? event.notification.data.path : "/today");

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // A page that already shows the screen is brought forward. Any other page is
      // left alone, so something half written there is never navigated away.
      const open = windows.find((client) => new URL(client.url).pathname === path);

      return open ? open.focus() : self.clients.openWindow(path);
    })(),
  );
});
