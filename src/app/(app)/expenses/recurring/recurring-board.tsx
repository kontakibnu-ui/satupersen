"use client";

import { CalendarClock, Plus } from "lucide-react";
import { useState } from "react";
import { BinderSheet, SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Card, IconBadge } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import {
  isAcceptableCategory,
  isCustomCategory,
  MAX_NOTE_LENGTH,
  parseAmount,
  type CategoryNames,
  type EntryType,
} from "@/lib/expenses";
import { formatRupiah } from "@/lib/format";
import type { Frequency } from "@/lib/money-tools";
import type { RecurringRule } from "@/lib/money-tools-data";
import { CategoryChoice, categoryIcon, type CustomCategoryOption } from "../category-choice";
import { AmountField } from "../money-fields";
import {
  ConfirmDelete,
  FIELD_LABEL,
  OPTIONAL,
  Segments,
  Status,
  useToolAction,
  WalletChoice,
  type WalletOption,
} from "../tool-fields";
import { addRecurring, deleteRecurring, pauseRecurring, updateRecurring } from "./actions";

type RuleRow = RecurringRule & { title: string; line: string };

/** The rules on one binder sheet, running ones first, and the form in a sheet (DESIGN.md §24.4). */
export function RecurringBoard({
  today,
  canAdd,
  rules,
  wallets,
  customCategories,
  names,
  limitNote,
}: {
  today: string;
  canAdd: boolean;
  rules: RuleRow[];
  wallets: WalletOption[];
  customCategories: CustomCategoryOption[];
  names: CategoryNames;
  limitNote: React.ReactNode;
}) {
  const [editing, setEditing] = useState<{ rule: RuleRow | null } | null>(null);
  const close = () => setEditing(null);
  const sections = [
    { title: "Berjalan", rows: rules.filter((rule) => !rule.paused) },
    { title: "Berhenti", rows: rules.filter((rule) => rule.paused) },
  ].filter((section) => section.rows.length > 0);

  const addButton = (className?: string) => (
    <Button onClick={() => setEditing({ rule: null })} className={className}>
      <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
      Tambah yang rutin
    </Button>
  );

  return (
    <>
      {rules.length === 0 ? (
        <Card as="div" className="mt-6 flex flex-col items-center py-10 text-center">
          <IconBadge icon={CalendarClock} size="lg" />
          <h2 className="mt-4 text-base font-bold text-text">Belum ada yang rutin</h2>
          <p className="mt-1 mb-5 max-w-sm text-base text-text-muted">
            Kos, langganan, atau gaji tercatat sendiri di tanggalnya, jadi tidak perlu kamu tulis tiap bulan.
          </p>
          {addButton()}
        </Card>
      ) : (
        <>
          <BinderSheet as="div" className="mt-6">
            {sections.map((section, index) => (
              <section key={section.title} aria-label={section.title} className={index > 0 ? "mt-[22px]" : undefined}>
                <SectionHead title={section.title} aside={section.rows.length} />
                <ul>
                  {section.rows.map((rule) => (
                    <li key={rule.id} className="border-b border-rule last:border-b-0">
                      <button
                        type="button"
                        onClick={() => setEditing({ rule })}
                        className="flex min-h-14 w-full items-center gap-3.5 py-2 text-left text-base text-text transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                      >
                        <IconBadge icon={categoryIcon(rule.type, rule.category)} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 truncate">{rule.title}</span>
                            <span className="shrink-0 tabular-nums">
                              {rule.type === "income" ? "+" : ""}
                              {formatRupiah(rule.amount)}
                            </span>
                          </span>
                          {/* The whole width, so the day does not break into a column of words on a phone. */}
                          <span className="block text-sm text-balance text-text-muted">{rule.line}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </BinderSheet>
          {canAdd ? addButton("mt-2 w-full") : limitNote}
        </>
      )}

      <Sheet open={editing !== null} onClose={close} title={editing?.rule ? "Ubah yang rutin" : "Tambah yang rutin"}>
        {editing ? (
          <RecurringForm
            key={editing.rule?.id ?? "new"}
            rule={editing.rule}
            today={today}
            wallets={wallets}
            customCategories={customCategories}
            names={names}
            onDone={close}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function RecurringForm({
  rule,
  today,
  wallets,
  customCategories,
  names,
  onDone,
}: {
  rule: RuleRow | null;
  today: string;
  wallets: WalletOption[];
  customCategories: CustomCategoryOption[];
  names: CategoryNames;
  onDone: () => void;
}) {
  const [type, setType] = useState<EntryType>(rule?.type ?? "expense");
  const [digits, setDigits] = useState(rule ? String(rule.amount) : "");
  const [category, setCategory] = useState<string | null>(rule?.category ?? null);
  const [note, setNote] = useState(rule?.note ?? "");
  const [walletId, setWalletId] = useState<string | null>(rule?.walletId ?? null);
  const [frequency, setFrequency] = useState<Frequency>(rule?.frequency ?? "monthly");
  // A stopped rule's date may have passed; it starts again from today.
  const [nextDate, setNextDate] = useState(rule && rule.nextDate >= today ? rule.nextDate : today);
  const [endsOn, setEndsOn] = useState(rule?.endsOn ?? "");
  const { pending, message, setMessage, run } = useToolAction(onDone);

  function changeType(next: EntryType) {
    setType(next);

    if (category !== null && (isCustomCategory(category) || !isAcceptableCategory(next, category))) {
      setCategory(null);
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parseAmount(digits);

    if (amount === null) {
      setMessage("Isi nominalnya dulu.");
      return;
    }

    if (category === null) {
      setMessage("Pilih kategorinya dulu.");
      return;
    }

    if (nextDate < today) {
      setMessage("Pilih tanggal hari ini atau nanti.");
      return;
    }

    const input = { type, amount, category, note, walletId, frequency, nextDate, endsOn };
    void run(() => (rule ? updateRecurring({ ...input, id: rule.id }) : addRecurring(input)));
  }

  return (
    <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-[18px]">
      {rule ? null : (
        <Segments
          label="Jenis"
          name="type"
          options={[
            { value: "expense", label: "Uang keluar" },
            { value: "income", label: "Uang masuk" },
          ]}
          value={type}
          onChange={changeType}
        />
      )}
      <AmountField label="Nominal" value={digits} onChange={setDigits} />
      <CategoryChoice type={type} value={category} onChange={setCategory} custom={customCategories} names={names} />
      <label className={FIELD_LABEL}>
        Catatan{OPTIONAL}
        <Input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={MAX_NOTE_LENGTH}
          autoComplete="off"
          placeholder={type === "income" ? "Contoh: gaji" : "Contoh: kos"}
          className="mt-1.5 font-serif font-normal text-primary"
        />
      </label>
      <WalletChoice wallets={wallets} value={walletId} onChange={setWalletId} />
      <Segments
        label="Seberapa sering"
        name="frequency"
        options={[
          { value: "monthly", label: "Tiap bulan" },
          { value: "weekly", label: "Tiap minggu" },
        ]}
        value={frequency}
        onChange={setFrequency}
      />
      <div className="grid grid-cols-1 gap-[18px] min-[400px]:grid-cols-2 min-[400px]:gap-3">
        <label className={FIELD_LABEL}>
          {rule ? "Berikutnya" : "Mulai"}
          <Input
            type="date"
            value={nextDate}
            min={today}
            onChange={(event) => setNextDate(event.target.value)}
            className="mt-1.5 font-normal"
          />
        </label>
        <label className={FIELD_LABEL}>
          Sampai{OPTIONAL}
          <Input
            type="date"
            value={endsOn}
            min={nextDate}
            onChange={(event) => setEndsOn(event.target.value)}
            className="mt-1.5 font-normal"
          />
        </label>
      </div>
      {nextDate === today ? <p className="text-sm text-text-muted">Yang pertama langsung tercatat hari ini.</p> : null}
      <Status message={message} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : rule?.paused ? "Simpan dan jalankan lagi" : "Simpan"}
      </Button>
      {rule ? (
        <>
          {rule.paused ? null : (
            <Button
              variant="link"
              disabled={pending}
              onClick={() => void run(() => pauseRecurring(rule.id))}
              className="self-center"
            >
              Hentikan dulu
            </Button>
          )}
          <ConfirmDelete
            label="Hapus yang rutin ini"
            question="Hapus yang rutin ini? Catatan yang sudah masuk buku kas tetap ada."
            pending={pending}
            onConfirm={() => void run(() => deleteRecurring(rule.id))}
          />
        </>
      ) : null}
    </form>
  );
}
