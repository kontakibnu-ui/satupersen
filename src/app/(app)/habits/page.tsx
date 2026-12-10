import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { PLAN_LIMITS } from "@/config/plans";
import { formatDayLabel, isValidTimeZone, todayKey } from "@/lib/dates";
import { loadActiveGoals, loadMovedDates } from "@/lib/goals/data";
import { FREE_HABIT_LIMIT, loadActiveHabits } from "@/lib/habits";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GoalList } from "./goal-list";
import { HabitManager } from "./habit-manager";

export const metadata: Metadata = {
  title: "Tujuan & Kebiasaan · Satu Persen",
};

/**
 * HABIT-1 and HABIT-2: the habits for today, with the streaks, and above them
 * the user's goals (GOAL-1, DESIGN.md §17.1). The checklist stays the focus of
 * this screen (DESIGN.md §2); the menu keeps the label "Kebiasaan". Reading uses
 * the user's session, so row level security keeps every other user's rows out.
 */
export default async function HabitsPage() {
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
    throw new Error("Profil tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  const timeZone =
    profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";
  const plan = profile?.plan === "premium" ? "premium" : "free";
  const date = todayKey(timeZone);
  const [habits, goals] = await Promise.all([
    loadActiveHabits(supabase, userId, date),
    loadActiveGoals(supabase, userId, timeZone, date),
  ]);

  // GOAL-12: the days behind each year's summary, read only when there are resolutions.
  const movedDates = await loadMovedDates(
    supabase,
    userId,
    goals.filter((goal) => goal.resolutionYear !== null).map((goal) => goal.id),
  );

  // A new key hands the manager fresh habits after one is added, renamed, or archived.
  const habitsKey = habits.map((habit) => `${habit.id}:${habit.name}:${habit.identity ?? ""}`).join("|");

  return (
    <main className="py-6 md:py-10">
      <PageHeader eyebrow={formatDayLabel(date)} title="Tujuan & Kebiasaan" description="Tujuan besar, langkah kecil tiap hari." />

      <GoalList
        goals={goals}
        movedDates={Object.fromEntries(movedDates)}
        limit={PLAN_LIMITS[plan].activeGoals}
        plan={plan}
      />

      <HabitManager
        key={habitsKey}
        date={date}
        habits={habits}
        atFreeLimit={plan !== "premium" && habits.length >= FREE_HABIT_LIMIT}
      />
    </main>
  );
}
