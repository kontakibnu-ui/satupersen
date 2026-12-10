import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PLAN_LIMITS } from "@/config/plans";
import { isValidTimeZone, todayKey } from "@/lib/dates";
import { countActiveGoals } from "@/lib/goals/data";
import { resolutionYearFor } from "@/lib/goals/resolution";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GoalForm } from "../goal-form";

export const metadata: Metadata = {
  title: "Tujuan baru · Satu Persen",
};

/**
 * A new goal (GOAL-2). An account already at its limit sees the plan note
 * instead of a form it could not send (GOAL-9); the database refuses either way.
 */
export default async function NewGoalPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("timezone, plan")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error("Profil tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  const plan = profile?.plan === "premium" ? "premium" : "free";
  const timeZone = profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";
  const limit = PLAN_LIMITS[plan].activeGoals;
  const canAdd = (await countActiveGoals(supabase, userId)) < limit;
  const today = todayKey(timeZone);

  return (
    <main className="py-6 md:py-10">
      <PageHeader
        eyebrow={
          <Link href="/habits" className="-ml-1 inline-flex min-h-11 items-center gap-1 text-sm text-text-muted hover:text-text">
            <ChevronLeft aria-hidden="true" size={16} strokeWidth={2} />
            Tujuan &amp; Kebiasaan
          </Link>
        }
        title="Tujuan baru"
        description="Satu hal besar, lalu langkah-langkah ke sana."
      />

      {canAdd ? (
        <GoalForm minMonth={today.slice(0, 7)} resolutionYear={resolutionYearFor(today)} />
      ) : (
        <Card as="div" className="mt-6">
          {plan === "premium" ? (
            <p className="text-base text-text">
              Premium memuat {limit} tujuan aktif. Arsipkan satu dulu untuk menambah yang baru.
            </p>
          ) : (
            <>
              <p className="text-base text-text">Paket gratis memuat {limit} tujuan aktif, dan kamu sudah memakainya.</p>
              <p className="mt-2 text-base text-text-muted">Tujuan lebih banyak ada di Premium.</p>
              <Link href="/settings/plan" className={buttonVariants({ variant: "secondary", className: "mt-5" })}>
                Lihat paket
              </Link>
            </>
          )}
        </Card>
      )}
    </main>
  );
}
