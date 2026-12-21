"use client";

import { Check } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, inputClassName } from "@/components/ui/input";
import { callAction } from "@/lib/call-action";
import { formatDayMonth } from "@/lib/dates";
import {
  debtCreateSchema,
  debtNoun,
  debtUpdateSchema,
  PERSON_NAME_MAX,
  recordEffectLine,
  type DebtDirection,
} from "@/lib/debts";
import { earliestEntryDate, isAllowedEntryDate, MAX_NOTE_LENGTH, parseAmount } from "@/lib/expenses";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AmountField, CHOICE_CHIP_CLASS, SEGMENT_CLASS } from "../money-fields";
import { WalletChoice, type WalletOption } from "../tool-fields";
import { addPayment, createDebt, updateDebt } from "./actions";

const DATE_RULE = "Pilih tanggal hari ini atau sebelumnya, paling jauh setahun ke belakang.";

const FIELD_LABEL = "block text-sm font-semibold text-text";
const OPTIONAL = <span className="font-normal text-text-muted"> (boleh kosong)</span>;

/** "Catat juga di uang keluar": a 22 px box like the e-statement rows, with what it does underneath. */
function RecordSwitch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint: string;
}) {
  const hintId = useId();

  // The hint is the checkbox's description, not part of its name.
  return (
    <label className="group flex cursor-pointer items-start gap-3 py-1 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hintId}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="mt-px flex size-[22px] shrink-0 items-center justify-center rounded-md border-[1.5px] border-control text-primary-foreground group-has-checked:border-primary group-has-checked:bg-primary"
      >
        <Check size={14} strokeWidth={3} className="opacity-0 group-has-checked:opacity-100" />
      </span>
      <span className="min-w-0 text-base text-text">
        {label}
        <span id={hintId} aria-hidden="true" className="mt-0.5 block text-sm text-text-muted">
          {hint}
        </span>
      </span>
    </label>
  );
}

function NoteField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <label className={FIELD_LABEL}>
      Catatan{OPTIONAL}
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={MAX_NOTE_LENGTH}
        rows={2}
        className={cn(inputClassName, "mt-1.5 block resize-none py-3 font-serif font-normal text-primary")}
      />
    </label>
  );
}

function Status({ message }: { message?: string }) {
  return (
    <p role="status" className="min-h-5 text-sm text-text-muted">
      {message}
    </p>
  );
}

/** "Catat hutang" (DESIGN.md §18.4): who borrowed, from whom, how much, when, and whether the cash book follows. */
export function DebtCreateForm({
  today,
  wallets,
  onDone,
}: {
  today: string;
  wallets: WalletOption[];
  onDone: () => void;
}) {
  const [direction, setDirection] = useState<DebtDirection>("lent");
  const [personName, setPersonName] = useState("");
  const [digits, setDigits] = useState("");
  const [date, setDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");
  const [record, setRecord] = useState(true);
  const [walletId, setWalletId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  const amount = parseAmount(digits);
  const way = direction === "lent" ? "uang keluar" : "uang masuk";
  const hint =
    recordEffectLine(direction, amount, date, record) +
    (record
      ? direction === "lent"
        ? " Matikan untuk pinjaman lama yang uangnya sudah keluar sebelum kamu mencatat."
        : " Matikan untuk pinjaman lama yang uangnya sudah kamu terima sebelum kamu mencatat."
      : "");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (amount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    if (!isAllowedEntryDate(date, today)) {
      setMessage(DATE_RULE);
      return;
    }

    const input = { direction, personName, amount, date, dueDate, note, record, walletId };
    const checked = debtCreateSchema.safeParse(input);

    if (!checked.success) {
      setMessage(checked.error.issues[0]?.message);
      return;
    }

    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => createDebt(input));
    setPending(false);

    if (result.ok) {
      onDone();
      return;
    }

    setMessage(result.message);
  }

  return (
    // noValidate: the date rules are explained in the form's own words.
    <form noValidate onSubmit={(event) => void submit(event)} className="mt-4 flex flex-col gap-[18px]">
      <div role="radiogroup" aria-label="Siapa yang pinjam" className="grid grid-cols-2 rounded-full bg-surface-muted p-1">
        {(
          [
            { value: "lent", label: "Orang pinjam ke kamu" },
            { value: "borrowed", label: "Kamu pinjam ke orang" },
          ] as const
        ).map((entry) => (
          <label key={entry.value} className={cn(SEGMENT_CLASS, "px-2 text-center leading-tight")}>
            <input
              type="radio"
              name="direction"
              value={entry.value}
              checked={direction === entry.value}
              onChange={() => setDirection(entry.value)}
              className="sr-only"
            />
            {entry.label}
          </label>
        ))}
      </div>

      <label className={FIELD_LABEL}>
        Nama
        <Input
          data-autofocus
          value={personName}
          onChange={(event) => setPersonName(event.target.value)}
          maxLength={PERSON_NAME_MAX}
          autoComplete="off"
          className="mt-1.5 font-normal"
        />
      </label>

      <AmountField label="Nominal" value={digits} onChange={setDigits} autoFocus={false} />

      <div className="grid grid-cols-1 gap-[18px] min-[400px]:grid-cols-2 min-[400px]:gap-3">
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
        <label className={FIELD_LABEL}>
          Jatuh tempo{OPTIONAL}
          <Input
            type="date"
            value={dueDate}
            min={date}
            onChange={(event) => setDueDate(event.target.value)}
            className="mt-1.5 font-normal"
          />
        </label>
      </div>

      <NoteField value={note} onChange={setNote} />

      <RecordSwitch checked={record} onChange={setRecord} label={`Catat juga di ${way}`} hint={hint} />

      {record ? <WalletChoice wallets={wallets} value={walletId} onChange={setWalletId} /> : null}

      <Status message={message} />

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}

export type EditableDebt = {
  id: string;
  direction: DebtDirection;
  personName: string;
  amount: number;
  date: string;
  dueDate: string | null;
  note: string | null;
  paid: number;
  /** Whether the loan itself is in the cash book, so its amount follows. */
  recorded: boolean;
};

/** "Ubah piutang" / "Ubah hutang" (DESIGN.md §18.4): the direction and the day stay. */
export function DebtEditForm({ debt, onDone }: { debt: EditableDebt; onDone: () => void }) {
  const [personName, setPersonName] = useState(debt.personName);
  const [digits, setDigits] = useState(String(debt.amount));
  const [dueDate, setDueDate] = useState(debt.dueDate ?? "");
  const [note, setNote] = useState(debt.note ?? "");
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  const lent = debt.direction === "lent";
  const hints: string[] = [];

  if (debt.paid > 0) {
    hints.push(`Paling sedikit ${formatRupiah(debt.paid)}, yang sudah ${lent ? "kembali" : "kamu bayar"}.`);
  }

  if (debt.recorded) {
    hints.push(`Catatan uang ${lent ? "keluar" : "masuk"}nya ikut berubah.`);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amount = parseAmount(digits);

    if (amount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    if (amount < debt.paid) {
      setMessage("Nominal tidak bisa di bawah yang sudah dibayar.");
      return;
    }

    if (dueDate !== "" && dueDate < debt.date) {
      setMessage("Jatuh tempo tidak bisa sebelum tanggal pinjam.");
      return;
    }

    const input = { id: debt.id, personName, amount, dueDate, note };
    const checked = debtUpdateSchema.safeParse(input);

    if (!checked.success) {
      setMessage(checked.error.issues[0]?.message);
      return;
    }

    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => updateDebt(input));
    setPending(false);

    if (result.ok) {
      onDone();
      return;
    }

    setMessage(result.message);
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="mt-4 flex flex-col gap-[18px]">
      <p className="rounded-xl bg-surface-muted px-4 py-3 text-sm text-text">
        {lent ? "Orang pinjam ke kamu" : "Kamu pinjam ke orang"} · {formatDayMonth(debt.date)}. Jenis dan tanggal tidak
        bisa diubah.
      </p>

      <label className={FIELD_LABEL}>
        Nama
        <Input
          data-autofocus
          value={personName}
          onChange={(event) => setPersonName(event.target.value)}
          maxLength={PERSON_NAME_MAX}
          autoComplete="off"
          className="mt-1.5 font-normal"
        />
      </label>

      <AmountField
        label="Nominal"
        value={digits}
        onChange={setDigits}
        autoFocus={false}
        hint={hints.length > 0 ? hints.join(" ") : undefined}
      />

      <label className={FIELD_LABEL}>
        Jatuh tempo{OPTIONAL}
        <Input
          type="date"
          value={dueDate}
          min={debt.date}
          onChange={(event) => setDueDate(event.target.value)}
          className="mt-1.5 font-normal"
        />
      </label>

      <NoteField value={note} onChange={setNote} />

      <Status message={message} />

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}

export type PayableDebt = {
  id: string;
  direction: DebtDirection;
  personName: string;
  remaining: number;
  date: string;
};

/**
 * "Catat pembayaran" (DESIGN.md §18.4). "Lunas" fills in what is left;
 * "Sebagian" empties the field. Typing another amount turns "Lunas" off.
 */
export function PaymentForm({
  debt,
  today,
  wallets,
  onDone,
}: {
  debt: PayableDebt;
  today: string;
  wallets: WalletOption[];
  onDone: () => void;
}) {
  const full = String(debt.remaining);
  const [digits, setDigits] = useState(full);
  const [partial, setPartial] = useState(false);
  const [date, setDate] = useState(today);
  const [record, setRecord] = useState(true);
  const [walletId, setWalletId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);

  const lent = debt.direction === "lent";
  const settles = !partial && digits === full;
  const earliest = debt.date > earliestEntryDate(today) ? debt.date : earliestEntryDate(today);
  const settleLabel = debt.personName.length <= 20 ? `Simpan, ${debt.personName} lunas` : "Simpan, lunas";

  function changeAmount(next: string) {
    setDigits(next);
    setPartial(next !== full);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const amount = parseAmount(digits);

    if (amount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    if (amount > debt.remaining) {
      setMessage(`Paling banyak ${formatRupiah(debt.remaining)}.`);
      return;
    }

    if (!isAllowedEntryDate(date, today)) {
      setMessage(DATE_RULE);
      return;
    }

    if (date < debt.date) {
      setMessage("Tanggal bayar tidak bisa sebelum tanggal pinjam.");
      return;
    }

    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => addPayment({ debtId: debt.id, amount, date, record, walletId }));
    setPending(false);

    if (result.ok) {
      onDone();
      return;
    }

    setMessage(result.message);
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="mt-2 flex flex-col gap-[18px]">
      <p className="text-sm text-text-muted">
        {debt.personName} · sisa <span className="tabular-nums">{formatRupiah(debt.remaining)}</span>
      </p>

      <div role="radiogroup" aria-label="Berapa yang dibayar" className="flex flex-wrap gap-2">
        <label className={CHOICE_CHIP_CLASS}>
          <input
            type="radio"
            name="payment-kind"
            checked={!partial}
            onChange={() => {
              setPartial(false);
              setDigits(full);
            }}
            className="sr-only"
          />
          Lunas, {formatRupiah(debt.remaining)}
        </label>
        <label className={CHOICE_CHIP_CLASS}>
          <input
            type="radio"
            name="payment-kind"
            checked={partial}
            onChange={() => {
              setPartial(true);
              setDigits("");
            }}
            className="sr-only"
          />
          Sebagian
        </label>
      </div>

      <AmountField
        label="Nominal"
        value={digits}
        onChange={changeAmount}
        hint={partial ? `Paling banyak ${formatRupiah(debt.remaining)}.` : undefined}
      />

      <label className={FIELD_LABEL}>
        Tanggal
        <Input
          type="date"
          value={date}
          min={earliest}
          max={today}
          onChange={(event) => setDate(event.target.value)}
          className="mt-1.5 font-normal"
        />
      </label>

      <RecordSwitch
        checked={record}
        onChange={setRecord}
        label={`Catat juga di ${lent ? "uang masuk" : "uang keluar"}`}
        hint="Matikan kalau transfernya sudah tercatat, misalnya dari e-statement."
      />

      {record ? <WalletChoice wallets={wallets} value={walletId} onChange={setWalletId} /> : null}

      <Status message={message} />

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : settles ? settleLabel : "Simpan pembayaran"}
      </Button>
    </form>
  );
}

/** The sheet title for editing one debt: "Ubah piutang" or "Ubah hutang". */
export function editTitle(direction: DebtDirection): string {
  return `Ubah ${debtNoun(direction)}`;
}
