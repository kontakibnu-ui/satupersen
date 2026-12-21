import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScribbleUnderline, StickyNote } from "@/components/notebook";
import { PageHeader } from "@/components/page-header";
import { formatDayMonth, formatShortDay, isValidTimeZone, todayKey } from "@/lib/dates";
import { debtStatusLine, deleteDebtQuestion, paidOf, paidPercent, remainingOf } from "@/lib/debts";
import { loadDebts } from "@/lib/debts-data";
import { formatRupiah } from "@/lib/format";
import { loadActiveWallets } from "@/lib/money-tools-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DebtActions, type HistoryRow } from "./debt-actions";

export const metadata: Metadata = {
  title: "Hutang & piutang · MyProgres",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One debt (PRD.md EXP-11, DESIGN.md §18.3): what is left as the one focus, the
 * note, the history of payments down to the loan itself, and the actions.
 * Reading uses the user's session, so another user's debt is simply not found.
 */
export default async function DebtPage({ params }: { params: Promise<{ id: string }> }) {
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
  const [[debt], wallets] = await Promise.all([
    loadDebts(supabase, userId, { id }),
    loadActiveWallets(supabase, userId),
  ]);

  if (!debt) {
    notFound();
  }

  const lent = debt.direction === "lent";
  const remaining = remainingOf(debt.amount, debt.payments);
  const paid = paidOf(debt.payments);
  const percent = paidPercent(debt.amount, debt.payments);
  const status = debtStatusLine(debt, today);
  const paymentWay = lent ? "uang masuk" : "uang keluar";
  const loanWay = lent ? "uang keluar" : "uang masuk";

  const history: HistoryRow[] = [
    ...debt.payments.map((payment) => ({
      paymentId: payment.id,
      title: lent ? "Kembali" : "Kamu bayar",
      line: `${formatShortDay(payment.date)} · ${payment.expenseId ? `masuk ke ${paymentWay}` : `tidak dicatat di ${paymentWay}`}`,
      amount: payment.amount,
      incoming: lent && payment.expenseId !== null,
    })),
    {
      paymentId: null,
      title: lent ? "Dipinjamkan" : "Pinjaman",
      line: `${formatShortDay(debt.date)} · ${debt.expenseId ? `masuk ke ${loanWay}` : `tidak dicatat di ${loanWay}`}`,
      amount: debt.amount,
      incoming: !lent && debt.expenseId !== null,
    },
  ];
  const paymentsRecorded = debt.payments.reduce((sum, payment) => sum + (payment.expenseId ? payment.amount : 0), 0);

  return (
    <main className="py-6 md:py-10">
      <PageHeader
        eyebrow={
          <Link
            href="/expenses/debts"
            className="-ml-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
          >
            <ChevronLeft aria-hidden="true" size={18} strokeWidth={1.8} />
            Hutang &amp; piutang
          </Link>
        }
        title={debt.personName}
        description={`${lent ? "Pinjam ke kamu" : "Kamu pinjam"} ${remaining === 0 ? "" : "sejak "}${formatDayMonth(debt.date)}`}
      />

      <section aria-label="Sisa" className="mt-6">
        <p className="font-heading text-[44px] leading-[1.05] font-bold tracking-[-0.02em] text-primary tabular-nums">
          <ScribbleUnderline>{remaining === 0 ? "Lunas" : formatRupiah(remaining)}</ScribbleUnderline>
        </p>
        {remaining > 0 ? (
          <p className="mt-3 text-sm text-text-muted">
            {lent ? "belum kembali" : "belum kamu bayar"}, dari {formatRupiah(debt.amount)}
          </p>
        ) : null}
        <span
          role="img"
          aria-label={remaining === 0 ? (lent ? "Sudah kembali semua" : "Sudah lunas") : `Sudah ${lent ? "kembali" : "dibayar"} ${percent} persen`}
          className="mt-3 block h-1.5 overflow-hidden rounded-full bg-surface-muted"
        >
          <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </span>
        {status ? <p className="mt-3 text-sm text-text-muted">{status}</p> : null}
      </section>

      {debt.note ? (
        <StickyNote className="mt-8">
          <h2 className="text-sm font-bold text-primary">Catatan</h2>
          <p className="mt-1 font-serif text-lg leading-relaxed text-text italic">{debt.note}</p>
        </StickyNote>
      ) : null}

      <DebtActions
        // A change on the server (a payment, an edit) starts the forms afresh.
        key={`${debt.amount}-${debt.payments.length}-${paid}`}
        debt={{
          id: debt.id,
          direction: debt.direction,
          personName: debt.personName,
          amount: debt.amount,
          date: debt.date,
          dueDate: debt.dueDate,
          note: debt.note,
          paid,
          recorded: debt.expenseId !== null,
        }}
        payable={
          remaining > 0
            ? { id: debt.id, direction: debt.direction, personName: debt.personName, remaining, date: debt.date }
            : null
        }
        history={history}
        paymentCount={debt.payments.length}
        deleteQuestion={deleteDebtQuestion(
          debt.direction,
          debt.personName,
          debt.expenseId ? debt.amount : null,
          paymentsRecorded,
        )}
        today={today}
        wallets={wallets}
      />
    </main>
  );
}
