import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { isValidTimeZone, todayKey } from "@/lib/dates";
import { loadGoal } from "@/lib/goals/data";
import { resolutionYearFor } from "@/lib/goals/resolution";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GoalForm } from "../../goal-form";

export const metadata: Metadata = {
  title: "Ubah tujuan · Satu Persen",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ubah tujuan (GOAL-2): the same form, filled in. Only an active goal of the user can be edited. */
export default async function EditGoalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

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

  if (!goal || goal.archived) {
    notFound();
  }

  return (
    <main className="py-6 md:py-10">
      <PageHeader
        eyebrow={
          <Link
            href={`/habits/goals/${goal.id}`}
            className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-text-muted hover:text-text"
          >
            <ChevronLeft aria-hidden="true" size={16} strokeWidth={2} />
            {goal.title}
          </Link>
        }
        title="Ubah tujuan"
      />

      <GoalForm
        minMonth={today.slice(0, 7)}
        resolutionYear={resolutionYearFor(today)}
        goal={{
          id: goal.id,
          title: goal.title,
          why: goal.why ?? "",
          // A resolution's December is not a month the user picked; letting it go leaves no target.
          targetMonth: goal.targetMonth && goal.resolutionYear === null ? goal.targetMonth.slice(0, 7) : "",
          resolutionYear: goal.resolutionYear,
          steps: goal.steps.map((step) => ({ id: step.id, title: step.title, targetCount: step.targetCount })),
        }}
      />
    </main>
  );
}
