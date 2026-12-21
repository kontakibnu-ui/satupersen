import { ArrowRightLeft, ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BinderSheet, BLEED, ScribbleUnderline } from "@/components/notebook";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, IconBadge } from "@/components/ui/card";
import { isValidTimeZone, todayKey } from "@/lib/dates";
import { debtTotals, openDebtLine, remainingOf, settledDebtLine, sortOpenDebts } from "@/lib/debts";
import { loadDebts } from "@/lib/debts-data";
import { formatRupiah } from "@/lib/format";
import { loadActiveWallets } from "@/lib/money-tools-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { DebtBoard, type DebtListRow } from "./debt-board";

export const metadata: Metadata = {
  title: "Hutang & piutang · MyProgres",
};

/**
 * Hutang & piutang (PRD.md EXP-11, DESIGN.md §18.2, arah B). What is still owed
 * each way is the focus; the open debts follow, the settled ones folded away.
 * Writing a new one is premium; a free account with nothing recorded sees what
 * the feature does, and one whose premium ended keeps its debts and can still
 * pay them off (SUB-3).
 */
export default async function DebtsPage() {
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

  const timeZone = profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";
  const today = todayKey(timeZone);
  const isPremium = profile?.plan === "premium";
  const [debts, wallets] = await Promise.all([loadDebts(supabase, userId), loadActiveWallets(supabase, userId)]);

  const header = (
    <PageHeader
      eyebrow={
        <Link href="/expenses" className="-ml-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary">
          <ChevronLeft aria-hidden="true" size={18} strokeWidth={1.8} />
          Uang
        </Link>
      }
      title="Hutang & piutang"
    />
  );

  if (debts.length === 0 && !isPremium) {
    return (
      <main className="py-6 md:py-10">
        {header}
        <Card as="div" className="mt-6 flex flex-col items-center py-10 text-center">
          <IconBadge icon={ArrowRightLeft} size="lg" />
          <h2 className="mt-4 text-base font-bold text-text">Ada di Premium</h2>
          <p className="mt-1 max-w-sm text-base text-text-muted">
            Catat siapa yang pinjam ke kamu dan yang kamu pinjam, lalu cicil sampai lunas. Sisa uangmu ikut menghitungnya.
          </p>
          <Link href="/settings/plan" className={buttonVariants({ variant: "soft", className: "mt-5" })}>
            Lihat Premium
          </Link>
        </Card>
      </main>
    );
  }

  const open = sortOpenDebts(debts.filter((debt) => remainingOf(debt.amount, debt.payments) > 0));
  const settled = debts
    .filter((debt) => remainingOf(debt.amount, debt.payments) === 0)
    .sort((a, b) => ((a.settledOn ?? "") < (b.settledOn ?? "") ? 1 : (a.settledOn ?? "") > (b.settledOn ?? "") ? -1 : 0));
  const totals = debtTotals(open);
  const openRow = (debt: (typeof open)[number]): DebtListRow => ({
    id: debt.id,
    personName: debt.personName,
    line: openDebtLine(debt, today),
    amount: remainingOf(debt.amount, debt.payments),
  });

  return (
    <main className="py-6 md:py-10">
      {header}

      {debts.length > 0 ? (
        <BinderSheet aria-label="Yang belum lunas" className="mt-6 text-text">
          <p className="text-sm text-text-muted">Orang pinjam ke kamu, belum kembali</p>
          <p className="mt-0.5 font-heading text-[36px] leading-[1.15] font-bold tracking-[-0.02em] text-primary tabular-nums">
            <ScribbleUnderline>{formatRupiah(totals.lent.amount)}</ScribbleUnderline>
          </p>
          <p className="mt-2 text-sm text-text-muted">dari {totals.lent.people} orang</p>
          <div className={cn(BLEED, "mt-3 border-t-[3px] border-double border-rule-strong pt-3")}>
            <p className="text-sm text-text-muted">Kamu pinjam ke orang, belum lunas</p>
            <p className="mt-0.5 font-heading text-xl font-bold text-text tabular-nums">{formatRupiah(totals.borrowed.amount)}</p>
            <p className="text-sm text-text-muted">ke {totals.borrowed.people} orang</p>
          </div>
        </BinderSheet>
      ) : null}

      {!isPremium ? (
        <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm text-text">
          Premium-mu sudah berakhir. Yang sudah tercatat tetap bisa kamu cicil sampai lunas, tapi untuk mencatat yang baru
          perlu Premium lagi.{" "}
          <Link href="/settings/plan" className="inline-flex min-h-11 items-center font-semibold text-primary">
            Lihat paket
          </Link>
        </p>
      ) : null}

      <DebtBoard
        canCreate={isPremium}
        today={today}
        wallets={wallets}
        lent={open.filter((debt) => debt.direction === "lent").map(openRow)}
        borrowed={open.filter((debt) => debt.direction === "borrowed").map(openRow)}
        settled={settled.map((debt) => ({
          id: debt.id,
          personName: debt.personName,
          line: settledDebtLine(debt.direction, debt.settledOn ?? debt.date),
          amount: debt.amount,
        }))}
      />
    </main>
  );
}
