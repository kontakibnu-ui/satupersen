"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { BinderSheet, SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { IconBadge } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { parseAmount, type EntryType } from "@/lib/expenses";
import { formatRupiah } from "@/lib/format";
import { barPercent, budgetLine, CATEGORY_NAME_MAX } from "@/lib/money-tools";
import { categoryIcon } from "../category-choice";
import { AmountField } from "../money-fields";
import { FIELD_LABEL, OPTIONAL, Segments, Status, useToolAction } from "../tool-fields";
import { addCategory, renameCategory, setCategoryArchived, setCategoryBudget } from "./actions";

export type CategoryRow = {
  /** The id of a category the user made; null for a built-in one. */
  id: string | null;
  type: EntryType;
  value: string;
  name: string;
  amount: number;
  budget: number | null;
};

type Open = { kind: "add" } | { kind: "edit"; row: CategoryRow } | { kind: "restore"; row: CategoryRow };

/** Money out per category with its budget as a bar, then money in (DESIGN.md §24.5). One ink, also past the budget. */
export function CategoryBoard({
  isPremium,
  expense,
  income,
  archived,
  premiumNote,
}: {
  isPremium: boolean;
  expense: CategoryRow[];
  income: CategoryRow[];
  archived: CategoryRow[];
  premiumNote: React.ReactNode;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);

  const content = (row: CategoryRow) => (
    <>
      <IconBadge icon={categoryIcon(row.type, row.value)} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{row.name}</span>
        <span className="block text-sm text-balance text-text-muted tabular-nums">
          {row.type === "expense"
            ? budgetLine(row.amount, row.budget)
            : row.amount > 0
              ? `${formatRupiah(row.amount)} bulan ini`
              : "Belum ada bulan ini"}
        </span>
        {row.budget !== null ? (
          <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${barPercent(row.amount, row.budget)}%` }} />
          </span>
        ) : null}
      </span>
    </>
  );

  const list = (rows: CategoryRow[]) => (
    <ul>
      {rows.map((row) => {
        // A built-in category of money in has nothing to change.
        const editable = isPremium && (row.type === "expense" || row.id !== null);

        return (
          <li key={row.value} className="border-b border-rule last:border-b-0">
            {editable ? (
              <button
                type="button"
                onClick={() => setOpen({ kind: "edit", row })}
                className="flex min-h-14 w-full items-center gap-3.5 py-2.5 text-left text-base text-text transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {content(row)}
              </button>
            ) : (
              <div className="flex min-h-14 items-center gap-3.5 py-2.5 text-base text-text">{content(row)}</div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      {isPremium ? (
        <Button onClick={() => setOpen({ kind: "add" })} className="mt-6 w-full">
          <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
          Tambah kategori
        </Button>
      ) : (
        premiumNote
      )}

      <BinderSheet as="div" className="mt-6">
        <section aria-label="Uang keluar">
          <SectionHead title="Uang keluar" />
          {list(expense)}
        </section>
        <section aria-label="Uang masuk" className="mt-[22px]">
          <SectionHead title="Uang masuk" />
          {list(income)}
        </section>
        {isPremium && archived.length > 0 ? (
          <section aria-label="Diarsipkan" className="mt-[22px]">
            <SectionHead title="Diarsipkan" aside={archived.length} />
            <ul>
              {archived.map((row) => (
                <li key={row.value} className="border-b border-rule last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setOpen({ kind: "restore", row })}
                    className="flex min-h-14 w-full items-center gap-3.5 py-2 text-left text-base text-text hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <IconBadge icon={categoryIcon(row.type, row.value)} />
                    <span className="min-w-0 truncate">{row.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </BinderSheet>

      <Sheet
        open={open !== null}
        onClose={close}
        title={open?.kind === "add" ? "Tambah kategori" : (open?.row.name ?? "")}
      >
        {open?.kind === "add" ? (
          <AddForm onDone={close} />
        ) : open?.kind === "restore" ? (
          <RestoreForm row={open.row} onDone={close} />
        ) : open ? (
          <EditForm key={open.row.value} row={open.row} onDone={close} />
        ) : null}
      </Sheet>
    </>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const [type, setType] = useState<EntryType>("expense");
  const [name, setName] = useState("");
  const { pending, message, setMessage, run } = useToolAction(onDone);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();

        if (name.trim() === "") {
          setMessage("Isi nama kategorinya dulu.");
          return;
        }

        void run(() => addCategory({ type, name }));
      }}
      className="mt-4 flex flex-col gap-[18px]"
    >
      <Segments
        label="Jenis"
        name="type"
        options={[
          { value: "expense", label: "Uang keluar" },
          { value: "income", label: "Uang masuk" },
        ]}
        value={type}
        onChange={setType}
      />
      <NameField value={name} onChange={setName} />
      <Status message={message} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className={FIELD_LABEL}>
      Nama
      <Input
        data-autofocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={CATEGORY_NAME_MAX}
        autoComplete="off"
        placeholder="Contoh: kopi"
        className="mt-1.5 font-normal"
      />
    </label>
  );
}

function EditForm({ row, onDone }: { row: CategoryRow; onDone: () => void }) {
  const [name, setName] = useState(row.name);
  const [digits, setDigits] = useState(row.budget === null ? "" : String(row.budget));
  const { pending, message, setMessage, run } = useToolAction(onDone);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = digits === "" ? null : parseAmount(digits);

    if (digits !== "" && amount === null) {
      setMessage("Budgetnya harus lebih dari nol, atau kosongkan.");
      return;
    }

    if (row.id !== null && name.trim() === "") {
      setMessage("Isi nama kategorinya dulu.");
      return;
    }

    void run(async () => {
      if (row.id !== null && name.trim() !== row.name) {
        const renamed = await renameCategory({ id: row.id, name });

        if (!renamed.ok) {
          return renamed;
        }
      }

      return row.type === "expense" && amount !== row.budget
        ? setCategoryBudget({ category: row.value, amount })
        : { ok: true };
    });
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-[18px]">
      {row.id !== null ? <NameField value={name} onChange={setName} /> : null}
      {row.type === "expense" ? (
        <AmountField
          label={<>Budget sebulan{OPTIONAL}</>}
          value={digits}
          onChange={setDigits}
          autoFocus={row.id === null}
          hint="Berlaku mulai bulan ini sampai kamu mengubahnya."
        />
      ) : null}
      <Status message={message} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
      {row.id !== null ? (
        <Button
          variant="link"
          disabled={pending}
          onClick={() => void run(() => setCategoryArchived({ id: row.id as string, archived: true }))}
          className="self-center"
        >
          Arsipkan kategori
        </Button>
      ) : null}
    </form>
  );
}

function RestoreForm({ row, onDone }: { row: CategoryRow; onDone: () => void }) {
  const { pending, message, run } = useToolAction(onDone);

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className="text-base text-text">Kategori ini diarsipkan. Catatan lama yang memakainya tetap ada.</p>
      <Status message={message} />
      <Button
        disabled={pending}
        onClick={() => void run(() => setCategoryArchived({ id: row.id as string, archived: false }))}
        className="w-full"
      >
        Pakai lagi
      </Button>
    </div>
  );
}
