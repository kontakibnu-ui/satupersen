import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScribbleUnderline, SectionHead, StickyNote } from "@/components/notebook";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { daysBetween, formatDayMonth, formatMonthLabel, isValidTimeZone, todayKey } from "@/lib/dates";
import { loadGoal, loadTrail } from "@/lib/goals/data";
import { doneStepCount } from "@/lib/goals/progress";
import { loadActiveHabits } from "@/lib/habits";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ArchiveGoal } from "./archive-goal";
import { HabitLinker } from "./habit-linker";
import { StepList } from "./step-list";
import { TrailList } from "./trail-list";

export const metadata: Metadata = {
  title: "Tujuan · Satu Persen",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRAIL_PREVIEW = 5;

/**
 * A goal's own page (PRD.md GOAL-7, GOAL-8; DESIGN.md §17.2): the percent as the
 * one focus, why it matters on a sticky note, the steps, the habits that back
 * it, and the trail of days the analysis saw it move. No primary button here.
 * Reading uses the user's session, so another user's goal is simply not found.
 */
export default async function GoalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /** `jejak=semua` shows the whole trail. */
  searchParams: Promise<{ jejak?: string }>;
}) {
  const [{ id }, { jejak }] = await Promise.all([params, searchParams]);

  if (!UUID_PATTERN.test(id)) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const { data: profile, error } = await supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle();

  if (error) {
    throw new Error("Profil tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  const timeZone = profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";
  const today = todayKey(timeZone);
  const goal = await loadGoal(supabase, userId, id, timeZone, today);

  if (!goal) {
    notFound();
  }

  const showAll = jejak === "semua";
  const [trail, habits] = await Promise.all([
    loadTrail(supabase, userId, goal.id, showAll ? null : TRAIL_PREVIEW),
    goal.archived ? Promise.resolve([]) : loadActiveHabits(supabase, userId, today),
  ]);

  const daysSinceStart = daysBetween(goal.startedOn, today) + 1;
  // GOAL-12: a resolution names its year in place of the target month.
  const started =
    goal.resolutionYear !== null
      ? `Resolusi ${goal.resolutionYear}, sejak ${formatDayMonth(goal.startedOn)}`
      : `Sejak ${formatDayMonth(goal.startedOn)}`;
  const target = goal.targetMonth && goal.resolutionYear === null ? `, target ${formatMonthLabel(goal.targetMonth)}` : "";
  const editable = !goal.archived;

  return (
    <main className="py-6 md:py-10">
      <PageHeader
        eyebrow={
          <Link href="/habits" className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-text-muted hover:text-text">
            <ChevronLeft aria-hidden="true" size={16} strokeWidth={2} />
            Tujuan &amp; Kebiasaan
          </Link>
        }
        title={goal.title}
        description={goal.archived ? `${started}${target}. Sudah diarsipkan.` : `${started}${target}`}
      />

      <section aria-label="Kemajuan" className="mt-6">
        <p className="font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.02em] text-primary tabular-nums">
          {goal.percent}%
        </p>
        <p className="mt-2 text-sm text-text-muted">
          {goal.achievedOn ? (
            <>
              Tercapai {formatDayMonth(goal.achievedOn)}, setelah{" "}
              <ScribbleUnderline className="font-semibold text-text">{goal.movedDays} hari bergerak</ScribbleUnderline>
            </>
          ) : (
            <>
              <ScribbleUnderline className="font-semibold text-text">{goal.movedDays} hari bergerak</ScribbleUnderline> dari{" "}
              {daysSinceStart} hari sejak mulai
            </>
          )}
        </p>
        <span aria-hidden="true" className="mt-3 block h-1.5 overflow-hidden rounded-full bg-surface-muted">
          <span className="block h-full rounded-full bg-primary" style={{ width: `${goal.percent}%` }} />
        </span>
      </section>

      {goal.why ? (
        <StickyNote className="mt-8">
          <h2 className="text-sm font-bold text-primary">Kenapa ini penting</h2>
          <p className="mt-1 font-serif text-lg leading-relaxed text-text italic">{goal.why}</p>
        </StickyNote>
      ) : null}

      <section aria-labelledby="steps-heading" className="mt-8">
        <SectionHead
          id="steps-heading"
          title="Langkah"
          aside={`${doneStepCount(goal.steps)} dari ${goal.steps.length} selesai`}
        />
        <StepList
          key={goal.steps.map((step) => `${step.id}:${step.currentCount}:${step.doneAt ?? ""}`).join("|")}
          steps={goal.steps}
          raisedToday={goal.raisedToday}
          editable={editable}
          timeZone={timeZone}
        />
      </section>

      {editable ? (
        <section aria-labelledby="habits-heading" className="mt-8">
          <HabitLinker goalId={goal.id} habits={habits} today={today} />
        </section>
      ) : null}

      <section aria-labelledby="trail-heading" className="mt-8">
        <SectionHead id="trail-heading" title="Jejak" aside={`${goal.movedDays} hari`} />
        {trail.length === 0 ? (
          <p className="py-4 text-sm text-text-muted">
            Hari pertama yang menggerakkan tujuan ini akan tercatat di sini setelah kamu menganalisa hari.
          </p>
        ) : (
          <TrailList days={trail} steps={goal.steps} editable={editable} />
        )}
        {!showAll && goal.movedDays > trail.length ? (
          <Link
            href={`/habits/goals/${goal.id}?jejak=semua#trail-heading`}
            className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-primary"
          >
            Lihat semua jejak
          </Link>
        ) : null}
      </section>

      {editable ? (
        <div className="mt-10 flex flex-col items-center gap-2">
          <Link href={`/habits/goals/${goal.id}/edit`} className={buttonVariants({ variant: "secondary", className: "w-full" })}>
            Ubah tujuan
          </Link>
          <ArchiveGoal goalId={goal.id} title={goal.title} />
        </div>
      ) : null}
    </main>
  );
}
