"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { callAction } from "@/lib/call-action";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteDebt, deletePayment } from "../actions";
import type { WalletOption } from "../../tool-fields";
import { DebtEditForm, editTitle, PaymentForm, type EditableDebt, type PayableDebt } from "../debt-forms";

export type HistoryRow = {
  /** A payment's id; null for the loan itself, which is deleted with the debt. */
  paymentId: string | null;
  title: string;
  line: string;
  amount: number;
  incoming: boolean;
};

/** One payment, deleted after a question asked in its own row (DESIGN.md §18.3). */
function PaymentRow({ row, onFailure }: { row: HistoryRow; onFailure: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);

  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-base text-text">{row.title}</span>
        <span className="block text-sm text-text-muted">{row.line}</span>
      </span>
      <span className="shrink-0 text-base text-text tabular-nums">
        {row.incoming ? "+" : ""}
        {formatRupiah(row.amount)}
      </span>
    </>
  );

  if (!row.paymentId) {
    return <li className="flex min-h-14 items-center gap-3 border-b border-rule py-2 last:border-b-0">{content}</li>;
  }

  const paymentId = row.paymentId;

  async function remove() {
    setPending(true);
    const result = await callAction(() => deletePayment(paymentId));
    setPending(false);

    if (!result.ok) {
      setConfirming(false);
      onFailure(result.message);
    }
  }

  return (
    <li className="border-b border-rule">
      <button
        type="button"
        aria-expanded={confirming}
        onClick={() => setConfirming((open) => !open)}
        className="flex min-h-14 w-full items-center gap-3 py-2 text-left transition-colors duration-200 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {content}
      </button>
      {confirming ? (
        <div className="pb-3">
          <p className="text-sm text-text">Hapus pembayaran ini? Catatan uangnya ikut terhapus.</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => void remove()}
              className="border-danger text-danger"
            >
              Ya, hapus
            </Button>
            <Button variant="link" className="min-w-11" onClick={() => setConfirming(false)}>
              Batal
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/**
 * The working part of one debt's page (DESIGN.md §18.3): its history, the
 * payment button while something is left, editing, and deleting with a question
 * that names the cash book entries going with it.
 */
export function DebtActions({
  debt,
  payable,
  history,
  paymentCount,
  deleteQuestion,
  today,
  wallets,
}: {
  debt: EditableDebt;
  /** Null once nothing is left. */
  payable: PayableDebt | null;
  history: HistoryRow[];
  paymentCount: number;
  deleteQuestion: string;
  today: string;
  wallets: WalletOption[];
}) {
  const router = useRouter();
  const [sheet, setSheet] = useState<"payment" | "edit" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const noun = debt.direction === "lent" ? "piutang" : "hutang";

  async function remove() {
    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => deleteDebt(debt.id));

    if (result.ok) {
      router.push("/expenses/debts");
      return;
    }

    setPending(false);
    setConfirmingDelete(false);
    setMessage(result.message);
  }

  return (
    <>
      <section aria-labelledby="history-heading" className="mt-8">
        <SectionHead
          id="history-heading"
          title="Riwayat"
          aside={paymentCount === 0 ? "Belum ada pembayaran" : `${paymentCount} kali bayar`}
        />
        <ul>
          {history.map((row, index) => (
            <PaymentRow key={row.paymentId ?? `loan-${index}`} row={row} onFailure={setMessage} />
          ))}
        </ul>
      </section>

      <div className="mt-8 flex flex-col items-center gap-3">
        {payable ? (
          <Button onClick={() => setSheet("payment")} className="w-full">
            Catat pembayaran
          </Button>
        ) : null}
        <Button variant="secondary" onClick={() => setSheet("edit")} className="w-full">
          Ubah
        </Button>

        {confirmingDelete ? (
          <div className="mt-1 flex w-full flex-col items-center text-center">
            <p className="text-base text-text">{deleteQuestion}</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() => void remove()}
                className="border-danger text-danger"
              >
                Ya, hapus
              </Button>
              <Button variant="link" className="min-w-11" onClick={() => setConfirmingDelete(false)}>
                Batal
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="link"
            onClick={() => {
              setMessage(undefined);
              setConfirmingDelete(true);
            }}
            className="text-sm text-danger"
          >
            Hapus {noun} ini
          </Button>
        )}

        <p role="status" className={cn("min-h-5 text-center text-sm text-text-muted")}>
          {message}
        </p>
      </div>

      <Sheet
        open={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet === "edit" ? editTitle(debt.direction) : "Catat pembayaran"}
      >
        {sheet === "edit" ? (
          <DebtEditForm debt={debt} onDone={() => setSheet(null)} />
        ) : sheet === "payment" && payable ? (
          <PaymentForm debt={payable} today={today} wallets={wallets} onDone={() => setSheet(null)} />
        ) : null}
      </Sheet>
    </>
  );
}
