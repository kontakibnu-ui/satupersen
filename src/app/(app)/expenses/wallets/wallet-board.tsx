"use client";

import { ArrowRightLeft, ChevronDown, ChevronUp, Plus, Wallet } from "lucide-react";
import { useId, useState } from "react";
import { BinderSheet, ScribbleUnderline, SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Card, IconBadge } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { earliestEntryDate, parseAmount } from "@/lib/expenses";
import { formatSignedRupiah } from "@/lib/format";
import { WALLET_NAME_MAX } from "@/lib/money-tools";
import { AmountField } from "../money-fields";
import { ChipChoice, ConfirmDelete, FIELD_LABEL, Status, useToolAction } from "../tool-fields";
import { addWallet, deleteTransfer, moveMoney, setWalletArchived, updateWallet } from "./actions";

type WalletRow = { id: string; name: string; balance: number };
type TransferRow = { id: string; title: string; line: string; amount: number };

type Editing =
  | { kind: "add" }
  | { kind: "edit"; wallet: WalletRow; archived: boolean }
  | { kind: "move" }
  | { kind: "transfer"; transfer: TransferRow };

const ROW_CLASS =
  "flex min-h-14 w-full items-center gap-3 py-2 text-left text-base text-text transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/**
 * Dompet (DESIGN.md §24.2): the sum of every wallet is the one focus, each
 * wallet a row under it, then the latest moves between them.
 */
export function WalletBoard({
  today,
  canAdd,
  wallets,
  archived,
  transfers,
  limitNote,
}: {
  today: string;
  canAdd: boolean;
  wallets: WalletRow[];
  archived: WalletRow[];
  transfers: TransferRow[];
  limitNote: React.ReactNode;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const archivedId = useId();
  const close = () => setEditing(null);
  const total = wallets.reduce((sum, wallet) => sum + wallet.balance, 0);

  const sheet = (
    <Sheet
      open={editing !== null}
      onClose={close}
      title={
        editing?.kind === "move"
          ? "Pindah uang"
          : editing?.kind === "transfer"
            ? "Pindahan uang"
            : editing?.kind === "edit"
              ? "Ubah dompet"
              : "Tambah dompet"
      }
    >
      {editing?.kind === "move" ? (
        <MoveForm wallets={wallets} today={today} onDone={close} />
      ) : editing?.kind === "transfer" ? (
        <TransferDetail transfer={editing.transfer} onDone={close} />
      ) : editing?.kind === "edit" ? (
        <WalletForm key={editing.wallet.id} wallet={editing.wallet} archived={editing.archived} onDone={close} />
      ) : editing?.kind === "add" ? (
        <WalletForm wallet={null} archived={false} onDone={close} />
      ) : null}
    </Sheet>
  );

  if (wallets.length === 0 && archived.length === 0) {
    return (
      <>
        <Card as="div" className="mt-6 flex flex-col items-center py-10 text-center">
          <IconBadge icon={Wallet} size="lg" />
          <h2 className="mt-4 text-base font-bold text-text">Belum ada dompet</h2>
          <p className="mt-1 mb-5 max-w-sm text-base text-text-muted">
            Pisahkan uang di rekening, e-wallet, dan tunai, jadi kamu tahu isi masing-masing.
          </p>
          <Button onClick={() => setEditing({ kind: "add" })}>
            <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
            Tambah dompet
          </Button>
        </Card>
        {sheet}
      </>
    );
  }

  return (
    <>
      <BinderSheet aria-label="Isi dompet" className="mt-6 text-text">
        <p className="text-sm text-text-muted">Total di semua dompet</p>
        <p className="mt-0.5 font-heading text-[36px] leading-[1.15] font-bold tracking-[-0.02em] text-primary tabular-nums">
          <ScribbleUnderline>{formatSignedRupiah(total)}</ScribbleUnderline>
        </p>
        <ul className="mt-5 border-t border-rule [&>li:last-child]:border-b-0">
          {wallets.map((wallet) => (
            <li key={wallet.id} className="border-b border-rule">
              <button
                type="button"
                onClick={() => setEditing({ kind: "edit", wallet, archived: false })}
                className={ROW_CLASS}
              >
                <span className="min-w-0 flex-1 truncate font-semibold">{wallet.name}</span>
                <span className="shrink-0 tabular-nums">{formatSignedRupiah(wallet.balance)}</span>
              </button>
            </li>
          ))}
        </ul>

        {archived.length > 0 ? (
          <div>
            <Button
              variant="link"
              aria-expanded={showArchived}
              aria-controls={archivedId}
              onClick={() => setShowArchived((open) => !open)}
              className="gap-2 text-sm font-semibold text-primary"
            >
              {showArchived ? (
                <ChevronUp aria-hidden="true" size={18} strokeWidth={2} />
              ) : (
                <ChevronDown aria-hidden="true" size={18} strokeWidth={2} />
              )}
              {showArchived ? "Sembunyikan yang diarsipkan" : `Diarsipkan (${archived.length})`}
            </Button>
            <ul id={archivedId} hidden={!showArchived} aria-label="Dompet yang diarsipkan">
              {archived.map((wallet) => (
                <li key={wallet.id} className="border-b border-rule last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setEditing({ kind: "edit", wallet, archived: true })}
                    className={ROW_CLASS}
                  >
                    <span className="min-w-0 flex-1 truncate">{wallet.name}</span>
                    <span className="shrink-0 tabular-nums">{formatSignedRupiah(wallet.balance)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </BinderSheet>

      {canAdd ? (
        <Button onClick={() => setEditing({ kind: "add" })} className="mt-2 w-full">
          <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
          Tambah dompet
        </Button>
      ) : (
        limitNote
      )}

      {wallets.length > 1 ? (
        <Button variant="secondary" onClick={() => setEditing({ kind: "move" })} className="mt-3 w-full">
          <ArrowRightLeft aria-hidden="true" size={18} strokeWidth={2} />
          Pindah uang
        </Button>
      ) : null}

      {transfers.length > 0 ? (
        <section aria-label="Pindahan terakhir" className="mt-8">
          <SectionHead title="Pindahan terakhir" />
          <ul>
            {transfers.map((transfer) => (
              <li key={transfer.id} className="border-b border-rule">
                <button type="button" onClick={() => setEditing({ kind: "transfer", transfer })} className={ROW_CLASS}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{transfer.title}</span>
                    <span className="block text-sm text-text-muted">{transfer.line}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatSignedRupiah(transfer.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {sheet}
    </>
  );
}

function WalletForm({
  wallet,
  archived,
  onDone,
}: {
  wallet: WalletRow | null;
  archived: boolean;
  onDone: () => void;
}) {
  const [name, setName] = useState(wallet?.name ?? "");
  // A wallet below zero starts empty: the field takes what is in it now, which is never below zero.
  const [digits, setDigits] = useState(wallet && wallet.balance >= 0 ? String(wallet.balance) : "");
  const { pending, message, setMessage, run } = useToolAction(onDone);

  if (wallet && archived) {
    return (
      <div className="mt-4 flex flex-col gap-4">
        <p className="text-base text-text">
          {wallet.name} diarsipkan. Catatan lamanya tetap ada, dan isinya tidak ikut total.
        </p>
        <Status message={message} />
        <Button
          disabled={pending}
          onClick={() => void run(() => setWalletArchived({ id: wallet.id, archived: false }))}
          className="w-full"
        >
          Pakai lagi
        </Button>
      </div>
    );
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (name.trim() === "") {
      setMessage("Isi nama dompetnya dulu.");
      return;
    }

    const balance = digits === "" ? 0 : Number(digits);

    void run(() => (wallet ? updateWallet({ id: wallet.id, name, balance }) : addWallet({ name, balance })));
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-[18px]">
      <label className={FIELD_LABEL}>
        Nama
        <Input
          data-autofocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={WALLET_NAME_MAX}
          autoComplete="off"
          placeholder="Contoh: BCA, GoPay, Tunai"
          className="mt-1.5 font-normal"
        />
      </label>
      <AmountField
        label="Isinya sekarang"
        value={digits}
        onChange={setDigits}
        autoFocus={false}
        hint={wallet ? "Ubah kalau tidak cocok dengan yang di tanganmu. Catatanmu tidak ikut berubah." : undefined}
      />
      <Status message={message} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
      {wallet ? (
        <Button
          variant="link"
          disabled={pending}
          onClick={() => void run(() => setWalletArchived({ id: wallet.id, archived: true }))}
          className="self-center"
        >
          Arsipkan dompet
        </Button>
      ) : null}
    </form>
  );
}

function MoveForm({ wallets, today, onDone }: { wallets: WalletRow[]; today: string; onDone: () => void }) {
  const [from, setFrom] = useState(wallets[0].id);
  const [to, setTo] = useState(wallets[1].id);
  const [digits, setDigits] = useState("");
  const [date, setDate] = useState(today);
  const { pending, message, setMessage, run } = useToolAction(onDone);
  const options = wallets.map((wallet) => ({ value: wallet.id, label: wallet.name }));

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parseAmount(digits);

    if (amount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    if (from === to) {
      setMessage("Dompet asal dan tujuannya harus berbeda.");
      return;
    }

    void run(() => moveMoney({ from, to, amount, date }));
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-[18px]">
      <AmountField
        label="Nominal"
        value={digits}
        onChange={setDigits}
        hint="Sisa uang bulan ini tidak berubah, uangnya cuma pindah tempat."
      />
      <ChipChoice label="Dari" name="from" options={options} value={from} onChange={setFrom} />
      <ChipChoice label="Ke" name="to" options={options} value={to} onChange={setTo} />
      <label className={FIELD_LABEL}>
        Tanggal
        <Input
          type="date"
          value={date}
          min={earliestEntryDate(today)}
          max={today}
          onChange={(event) => setDate(event.target.value)}
          className="mt-1.5 font-normal"
        />
      </label>
      <Status message={message} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}

function TransferDetail({ transfer, onDone }: { transfer: TransferRow; onDone: () => void }) {
  const { pending, message, run } = useToolAction(onDone);

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className="text-base text-text">
        {formatSignedRupiah(transfer.amount)} dari {transfer.title}, {transfer.line}.
      </p>
      <Status message={message} />
      <ConfirmDelete
        label="Hapus pindahan ini"
        question="Hapus pindahan ini? Isi kedua dompet kembali seperti sebelumnya."
        pending={pending}
        onConfirm={() => void run(() => deleteTransfer(transfer.id))}
      />
    </div>
  );
}
