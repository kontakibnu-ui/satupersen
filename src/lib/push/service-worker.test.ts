import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { PUSH_MESSAGES } from "@/lib/push/messages";

/** public/sw.js, the file the browser runs as it is, in a stand-in worker (PRD.md NOTIF-7). */
const source = readFileSync("public/sw.js", "utf8");

type Listener = (event: Record<string, unknown>) => void;

function startWorker(openPages: string[] = []) {
  const listeners = new Map<string, Listener>();
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => null);
  const pages = openPages.map((url) => ({ url, focus: vi.fn(async () => {}) }));

  const self = {
    addEventListener: (name: string, listener: Listener) => listeners.set(name, listener),
    skipWaiting: vi.fn(),
    location: { origin: "https://satupersen.example" },
    registration: { showNotification },
    clients: { matchAll: async () => pages, openWindow },
  };

  runInContext(source, createContext({ self, URL }));

  const dispatch = async (name: string, event: Record<string, unknown>) => {
    const waits: Promise<unknown>[] = [];
    listeners.get(name)?.({ ...event, waitUntil: (promise: Promise<unknown>) => waits.push(promise) });
    await Promise.all(waits);
  };

  return { listeners, dispatch, showNotification, openWindow, pages };
}

const push = (value: unknown) => ({ data: { json: () => JSON.parse(JSON.stringify(value)) as unknown } });

describe("service worker notifikasi (NOTIF-7)", () => {
  it("hanya mendengar install, push, dan klik; tanpa fetch dan tanpa cache", () => {
    const { listeners } = startWorker();

    expect([...listeners.keys()].sort()).toEqual(["install", "notificationclick", "push"]);
    expect(source).not.toMatch(/caches\.|importScripts/);
  });

  it("menampilkan teks yang dikirim server", async () => {
    const { dispatch, showNotification } = startWorker();

    await dispatch("push", push(PUSH_MESSAGES.report));

    expect(showNotification).toHaveBeenCalledWith(
      "Laporanmu sudah jadi",
      expect.objectContaining({ body: PUSH_MESSAGES.report.body, tag: "results", data: { path: "/reports" } }),
    );
  });

  it("pesan kosong atau rusak tetap menampilkan notifikasi umum", async () => {
    const { dispatch, showNotification } = startWorker();

    await dispatch("push", { data: null });
    await dispatch("push", {
      data: {
        json: () => {
          throw new SyntaxError("rusak");
        },
      },
    });

    expect(showNotification).toHaveBeenCalledTimes(2);
    expect(showNotification).toHaveBeenLastCalledWith("Satu Persen", expect.objectContaining({ data: { path: "/today" } }));
  });

  it("alamat ke situs lain dibuang", async () => {
    const { dispatch, showNotification, openWindow } = startWorker();

    await dispatch("push", push({ ...PUSH_MESSAGES.report, url: "https://evil.example/masuk" }));
    expect(showNotification).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ data: { path: "/today" } }));

    await dispatch("notificationclick", {
      notification: { close: vi.fn(), data: { path: "//evil.example/masuk" } },
    });
    expect(openWindow).toHaveBeenCalledWith("/today");
  });

  it("klik membawa halaman yang sudah terbuka ke depan, tanpa mengganggu halaman lain", async () => {
    const { dispatch, openWindow, pages } = startWorker([
      "https://satupersen.example/expenses",
      "https://satupersen.example/today?x=1",
    ]);
    const close = vi.fn();

    await dispatch("notificationclick", { notification: { close, data: { path: "/today" } } });

    expect(close).toHaveBeenCalled();
    expect(pages[1].focus).toHaveBeenCalled();
    expect(pages[0].focus).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();

    await dispatch("notificationclick", { notification: { close, data: { path: "/reports" } } });
    expect(openWindow).toHaveBeenCalledWith("/reports");
  });
});
