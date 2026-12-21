"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { earliestEntryDate, parseAmount } from "@/lib/expenses";
import { formatRupiah } from "@/lib/format";
import { SAVINGS_NAME_MAX } from "@/lib/money-tools";
import { AmountField } from "../money-fields";
import { FIELD_LABEL, OPTIONAL, Status, useToolAction } from "../tool-fields";
import { addSavingsGoal, addSavingsMove, updateSavingsGoal } from "./actions";

export type EditableGoal = { id: string; name: string; target: number; targetDate: string | null };

export function AddGoalButton({ today, className }: { today: string; className?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)} className={className}>
        <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
        Tambah target
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Tambah target">
        <GoalForm goal={null} today={today} onDone={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

export function GoalForm({ goal, today, onDone }: { goal: EditableGoal | null; today: string; onDone: () => void }) {
  const [name, setName] = useState(goal?.name ?? "");
  const [digits, setDigits] = useState(goal ? String(goal.target) : "");
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const { pending, message, setMessage, run } = useToolAction(onDone);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetAmount = parseAmount(digits);

    if (name.trim() === "") {
      setMessage("Isi nama targetnya dulu.");
      return;
    }

    if (targetAmount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    const input = { name, targetAmount, targetDate };
    void run(() => (goal ? updateSavingsGoal({ ...input, id: goal.id }) : addSavingsGoal(input)));
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-[18px]">
      <label className={FIELD_LABEL}>
        Buat apa
        <Input
          data-autofocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={SAVINGS_NAME_MAX}
          autoComplete="off"
          placeholder="Contoh: laptop baru"
          className="mt-1.5 font-normal"
        />
      </label>
      <AmountField label="Butuh berapa" value={digits} onChange={setDigits} autoFocus={false} />
      <label className={FIELD_LABEL}>
        Mau tercapai tanggal{OPTIONAL}
        <Input
          type="date"
          value={targetDate}
          min={today}
          onChange={(event) => setTargetDate(event.target.value)}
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

export function MoveForm({
  goalId,
  direction,
  saved,
  today,
  onDone,
}: {
  goalId: string;
  direction: "in" | "out";
  saved: number;
  today: string;
  onDone: () => void;
}) {
  const [digits, setDigits] = useState("");
  const [date, setDate] = useState(today);
  const { pending, message, setMessage, run } = useToolAction(onDone);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parseAmount(digits);

    if (amount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    if (direction === "out" && amount > saved) {
      setMessage("Nominalnya lebih dari yang terkumpul.");
      return;
    }

    void run(() => addSavingsMove({ goalId, direction, amount, date }));
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-[18px]">
      <AmountField
        label="Nominal"
        value={digits}
        onChange={setDigits}
        hint={
          direction === "in"
            ? "Uangnya tetap milikmu, jadi sisa uang bulan ini tidak berkurang."
            : `Yang terkumpul ${formatRupiah(saved)}.`
        }
      />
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
