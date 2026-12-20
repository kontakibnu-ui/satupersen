"use client";

import { Bell, BellOff, Smartphone } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Bar, ButtonShape } from "@/components/loading-shapes";
import { SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { callAction } from "@/lib/call-action";
import { currentEndpoint, readPushSupport, subscribeThisBrowser, unsubscribeThisBrowser } from "@/lib/push/browser";
import type { PushSupport } from "@/lib/push/support";
import { cn } from "@/lib/utils";
import { isDeviceOn, setPushSwitch, turnOffDevice, turnOnDevice, type PushSwitch } from "./actions";
import { NoticeCard } from "./notice-card";

type Settings = Record<PushSwitch, boolean>;
type View = "checking" | Exclude<PushSupport, "supported"> | "off" | "on";

/** What this browser gets right now, asked once when the screen opens. Never asks for permission. */
async function checkThisBrowser(): Promise<{ view: View; message: string }> {
  const support = readPushSupport();

  if (support !== "supported") {
    return { view: support, message: "" };
  }

  try {
    const endpoint = await currentEndpoint();

    if (!endpoint) {
      return { view: "off", message: "" };
    }

    const answer = await callAction(() => isDeviceOn({ endpoint }));

    return answer.ok ? { view: answer.on ? "on" : "off", message: "" } : { view: "off", message: answer.message };
  } catch (error) {
    // A browser that blocks its storage refuses even the question; turning on will say what is wrong.
    console.error("checking notifications failed", { kind: (error as Error).name });
    return { view: "off", message: "" };
  }
}

/**
 * The day's line with one switch per kind of news (DESIGN.md §22.1), or the one
 * card that says why there is none (§22.2). The switches belong to the account;
 * on and off belong to this browser (NOTIF-1). Permission is asked only after a
 * tap on "Nyalakan notifikasi".
 */
export function NotificationsPanel({
  publicKey,
  zoneName,
  deviceCount,
  settings,
  nightlyAnalysis,
}: {
  publicKey: string;
  zoneName: string;
  /** Every device of the account that gets notifications, this one included when it is on. */
  deviceCount: number;
  settings: Settings;
  nightlyAnalysis: boolean;
}) {
  const [view, setView] = useState<View>("checking");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let left = false;

    void checkThisBrowser().then((found) => {
      if (!left) {
        setView(found.view);
        setMessage(found.message);
      }
    });

    return () => {
      left = true;
    };
  }, []);

  async function turnOn() {
    setPending(true);
    setMessage("");

    const result = await subscribeThisBrowser(publicKey);

    if (!result.ok) {
      if (result.reason === "denied") {
        setView("denied");
      } else {
        setMessage(
          result.reason === "dismissed"
            ? "Izin notifikasinya belum diberikan."
            : "Belum bisa dinyalakan di browser ini. Coba lagi sebentar lagi.",
        );
      }

      setPending(false);
      return;
    }

    const saved = await callAction(() => turnOnDevice(result.subscription));

    if (saved.ok) {
      setView("on");
      setMessage("Sudah nyala di perangkat ini.");
    } else {
      // The server does not know this browser, so it must not stay subscribed.
      await unsubscribeThisBrowser();
      setMessage(saved.message);
    }

    setPending(false);
  }

  async function turnOff() {
    setPending(true);
    setMessage("");

    const endpoint = await currentEndpoint();
    const removed = endpoint ? await callAction(() => turnOffDevice({ endpoint })) : ({ ok: true } as const);

    if (removed.ok) {
      await unsubscribeThisBrowser();
      setView("off");
    } else {
      setMessage(removed.message);
    }

    setPending(false);
  }

  if (view === "checking") {
    return <CheckingShape />;
  }

  if (view === "needs_install") {
    return (
      <NoticeCard icon={Smartphone} title="Pasang Satu Persen dulu">
        Di iPhone dan iPad, notifikasi hanya jalan dari aplikasi yang dipasang di layar utama. Buka menu Bagikan,
        pilih Tambah ke Layar Utama, lalu buka Satu Persen dari sana.
      </NoticeCard>
    );
  }

  if (view === "denied") {
    return (
      <NoticeCard icon={BellOff} title="Notifikasi diblokir">
        Browser ini memblokir notifikasi dari Satu Persen. Izinkan lewat pengaturan situs di browser, lalu buka lagi
        halaman ini.
      </NoticeCard>
    );
  }

  if (view === "unsupported") {
    return (
      <NoticeCard icon={BellOff} title="Belum bisa di browser ini">
        Browser ini tidak mendukung notifikasi. Coba buka Satu Persen di Chrome, Edge, Firefox, atau Safari versi
        terbaru.
      </NoticeCard>
    );
  }

  if (view === "off") {
    return (
      <NoticeCard
        icon={Bell}
        title="Biar nggak kelewat"
        action={
          <>
            <Button onClick={() => void turnOn()} disabled={pending} className="mt-5 w-full max-w-sm">
              {pending ? "Menyalakan…" : "Nyalakan notifikasi"}
            </Button>
            {deviceCount > 0 ? (
              <p className="mt-3 text-sm text-text-muted">Sudah nyala di {deviceCount} perangkat lain.</p>
            ) : null}
            <p role="status" className="mt-2 text-sm text-text-muted">
              {message}
            </p>
          </>
        }
      >
        Ajakan singkat di pagi dan malam hari, dan kabar saat analisamu jadi. Isi tulisanmu tidak pernah ikut tampil.
      </NoticeCard>
    );
  }

  return (
    <DayLine
      zoneName={zoneName}
      initial={settings}
      nightlyAnalysis={nightlyAnalysis}
      message={message}
      onMessage={setMessage}
      pending={pending}
      onTurnOff={() => void turnOff()}
    />
  );
}

function DayLine({
  zoneName,
  initial,
  nightlyAnalysis,
  message,
  onMessage,
  pending,
  onTurnOff,
}: {
  zoneName: string;
  initial: Settings;
  nightlyAnalysis: boolean;
  message: string;
  onMessage: (message: string) => void;
  pending: boolean;
  onTurnOff: () => void;
}) {
  const headingId = useId();
  const [settings, setSettings] = useState(initial);

  const rows: { kind: PushSwitch; time: string; title: string; detail: string }[] = [
    { kind: "plan_morning", time: "07.00", title: "Rencana pagi", detail: "Kalau rencana hari ini masih kosong" },
    { kind: "write_evening", time: "20.00", title: "Menulis malam", detail: "Kalau hari ini belum ada tulisan" },
    nightlyAnalysis
      ? {
          kind: "results",
          time: "22.00",
          title: "Hasil siap",
          detail: "Begitu analisa harimu selesai. Laporan datang Senin pagi.",
        }
      : {
          kind: "results",
          time: "Senin",
          title: "Hasil siap",
          detail: "Jam 07.00, begitu laporan mingguanmu jadi.",
        },
  ];

  async function change(kind: PushSwitch, on: boolean) {
    setSettings((current) => ({ ...current, [kind]: on }));
    onMessage("");

    const result = await callAction(() => setPushSwitch({ kind, on }));

    if (!result.ok) {
      setSettings((current) => ({ ...current, [kind]: !on }));
      onMessage(result.message);
    }
  }

  return (
    <section aria-labelledby={headingId} className="mt-7">
      <SectionHead id={headingId} title="Dalam sehari" aside={zoneName} />

      <ul className="mt-2">
        {rows.map((row, index) => (
          <DayLineRow
            key={row.kind}
            time={row.time}
            title={row.title}
            detail={row.detail}
            place={index === 0 ? "first" : index === rows.length - 1 ? "last" : "middle"}
            on={settings[row.kind]}
            onChange={(on) => void change(row.kind, on)}
          />
        ))}
      </ul>

      <p role="status" className="mt-2 min-h-5 text-sm text-text-muted">
        {message}
      </p>

      <Button variant="link" onClick={onTurnOff} disabled={pending} className="mt-1 text-sm text-text-muted">
        {pending ? "Mematikan…" : "Matikan di perangkat ini"}
      </Button>
    </section>
  );
}

/** One hour of the day: the time, its dot on the line, the words, and the switch. The whole row is the switch's target. */
function DayLineRow({
  time,
  title,
  detail,
  place,
  on,
  onChange,
}: {
  time: string;
  title: string;
  detail: string;
  place: "first" | "middle" | "last";
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();

  return (
    <li className="relative">
      {/* The line runs behind the dots, from the first dot to the last. */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-[65px] w-0.5 bg-rule-strong",
          place === "first" ? "top-1/2" : "top-0",
          place === "last" ? "bottom-1/2" : "bottom-0",
        )}
      />
      <label className="relative flex min-h-[76px] cursor-pointer items-center gap-3 py-3">
        <span
          className={cn(
            "w-12 shrink-0 text-base font-bold tabular-nums transition-colors duration-200",
            on ? "text-primary" : "text-text-muted",
          )}
        >
          {time}
        </span>
        <span
          aria-hidden="true"
          className={cn("size-3 shrink-0 rounded-full transition-colors duration-200", on ? "bg-primary" : "bg-text-muted")}
        />
        <span className="min-w-0 flex-1">
          <span id={`${id}-title`} className="block text-base font-semibold text-text">
            {title}
          </span>
          <span id={`${id}-detail`} className="block text-sm text-text-muted">
            {detail}
          </span>
        </span>
        <Switch
          checked={on}
          onChange={(event) => onChange(event.target.checked)}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-detail`}
        />
      </label>
    </li>
  );
}

/** Holds the card's place while the browser is asked, so nothing jumps (DESIGN.md §15.5). */
function CheckingShape() {
  return (
    <div aria-busy="true" className="mt-6 rounded-[14px] border border-border bg-surface px-[18px] py-10 md:px-6">
      <div aria-hidden="true" className="flex flex-col items-center">
        <span className="size-14 rounded-full bg-surface-muted" />
        <Bar className="mt-4 w-40" />
        <Bar className="mt-3 w-64 max-w-full" />
        <ButtonShape className="mt-5 w-full max-w-sm" />
      </div>
      <p className="sr-only">Memeriksa browser ini…</p>
    </div>
  );
}
