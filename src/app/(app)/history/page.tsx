import type { Metadata } from "next";
import { BinderSheet, BLEED, Kop } from "@/components/notebook";
import { PageHeader } from "@/components/page-header";
import { ProgressTabs } from "@/components/progress-tabs";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  endOfMonthKey,
  formatDayLabel,
  formatDayParts,
  isDateKey,
  isValidTimeZone,
  startOfMonthKey,
  todayKey,
} from "@/lib/dates";
import { askScopeLine } from "@/lib/ask/context";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AskDiary } from "./ask-diary";
import { DayDetails } from "./day-details";
import { MonthCalendar } from "./month-calendar";

export const metadata: Metadata = {
  title: "Riwayat · Satu Persen",
};

/**
 * DIARY-4: a calendar that marks the days with an entry, and a read-only view
 * of the chosen day. Since 2026-11-15 it is the Riwayat tab of Progres
 * (DESIGN.md §5), so it shares Progres's title, tabs, and 960 px column, and
 * keeps its own content at 640 px. Only today can be written, and only on /today; saving is
 * refused on the server for any other day (src/app/(app)/today/actions.ts).
 *
 * The month and day come from the URL, so they are validated before use and
 * clamped to what exists: nothing after today, and the day must sit inside the
 * month on screen.
 */
export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; day?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("timezone, plan")
    .eq("id", userId)
    .maybeSingle();

  if (profileError) {
    throw new Error("Profil tidak bisa dibaca, jadi riwayat belum bisa ditampilkan");
  }

  const timeZone =
    profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";
  const today = todayKey(timeZone);
  const plan = profile?.plan === "premium" ? "premium" : "free";

  // Tanya diary-mu (ASK-10): how many questions today already used, read with the user's own session.
  const { data: askRow, error: askError } = await supabase
    .from("ask_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("date", today)
    .maybeSingle();

  if (askError) {
    throw new Error("Pertanyaan hari ini tidak bisa dihitung, jadi riwayat belum bisa ditampilkan");
  }

  const requestedMonth = params.month && isDateKey(`${params.month}-01`) ? params.month : null;
  const monthKey =
    requestedMonth && requestedMonth <= today.slice(0, 7) ? requestedMonth : today.slice(0, 7);
  const first = startOfMonthKey(`${monthKey}-01`);
  const last = endOfMonthKey(first);

  const requestedDay =
    params.day && isDateKey(params.day) && params.day.startsWith(monthKey) && params.day <= today
      ? params.day
      : null;
  const selected = requestedDay ?? (monthKey === today.slice(0, 7) ? today : null);

  const { data: monthEntries, error: monthError } = await supabase
    .from("entries")
    .select("date")
    .eq("user_id", userId)
    .gte("date", first)
    .lte("date", last)
    .neq("content", "");

  if (monthError) {
    throw new Error("Riwayat bulan ini tidak bisa dibaca");
  }

  const entryDays = new Set((monthEntries ?? []).map((row) => row.date as string));

  let selectedContent: string | null = null;
  let selectedMood: number | null = null;
  let selectedEnergy: number | null = null;

  if (selected && entryDays.has(selected)) {
    const { data: entry, error: entryError } = await supabase
      .from("entries")
      .select("content, mood, energy")
      .eq("user_id", userId)
      .eq("date", selected)
      .maybeSingle();

    if (entryError) {
      throw new Error("Entri tanggal ini tidak bisa dibaca");
    }

    selectedContent = entry?.content?.trim() ? entry.content : null;
    selectedMood = entry?.mood ?? null;
    selectedEnergy = entry?.energy ?? null;
  }

  const isToday = selected === today;
  const parts = selected === null ? null : formatDayParts(selected);

  return (
    <main data-wide className="py-6 md:py-10">
      <PageHeader title="Progres" description="Hari yang kamu tulis ditandai titik." />
      <ProgressTabs current="riwayat" />

      <div className="max-w-[640px]">
        <div className="mt-6">
          <AskDiary plan={plan} usedToday={Number(askRow?.count ?? 0)} scopeLine={askScopeLine(plan)} />
        </div>

        <MonthCalendar monthKey={monthKey} today={today} selected={selected} entryDays={entryDays} />

        {/* The reading sheet: the chosen day as a diary page on a binder sheet, read only (DIARY-4, §14.2). */}
        <div id="entri" aria-live="polite" className="mt-6 scroll-mt-4">
          {selected === null ? (
            <p className="text-base text-text-muted">
              {entryDays.size === 0 ? "Belum ada entri di bulan ini." : "Pilih tanggal yang bertitik untuk membaca entrinya."}
            </p>
          ) : parts === null ? null : (
            <BinderSheet aria-label={`Tulisan ${formatDayLabel(selected)}`}>
              <h2 className="sr-only">{formatDayLabel(selected)}</h2>
              <Kop
                rows={[
                  ["Hari", parts.weekday],
                  ["Tanggal", `${parts.day} ${parts.monthYear}`],
                ]}
              />

              {selectedContent ? (
                <p className={`${BLEED} paper-lines max-w-none whitespace-pre-line font-serif text-editor text-primary`}>
                  {selectedContent}
                </p>
              ) : (
                <p className="mt-3 text-base text-text-muted">
                  {isToday ? "Belum ada entri. Mulai dari satu kalimat saja." : "Tidak ada entri di tanggal ini."}
                </p>
              )}

              {isToday ? (
                <Link href="/today" className={buttonVariants({ variant: "link", className: "mt-2 text-sm font-semibold text-primary" })}>
                  {selectedContent ? "Lanjut menulis di Hari Ini" : "Mulai menulis"}
                </Link>
              ) : selectedContent ? (
                <p className="mt-3.5 text-sm text-text-muted">Entri hari lampau hanya bisa dibaca.</p>
              ) : null}
            </BinderSheet>
          )}

          {/* DIARY-5: what else was kept about a past day, read under its sheet. Today is still being written. */}
          {selected !== null && selectedContent && !isToday ? (
            <DayDetails userId={userId} date={selected} mood={selectedMood} energy={selectedEnergy} />
          ) : null}
        </div>
      </div>
    </main>
  );
}
