import { daysBetween, formatDayLabel, formatDayMonth, formatMonthLabel, formatShortDayMonth, isDateKey } from "@/lib/dates";
import { MAX_AMOUNT, MAX_NOTE_LENGTH, type EntryType, type LoanCategory } from "@/lib/expenses";
import { formatRupiah } from "@/lib/format";
import { walletChoice } from "@/lib/money-tools";
import { z } from "@/lib/zod";

/**
 * Hutang & piutang (PRD.md EXP-11), the rules shared by the screens and the
 * server. "lent" is money someone borrowed from the user (piutang), "borrowed"
 * is money the user borrowed (hutang). What is left is always counted here from
 * the amount and the payments, never stored; the database keeps the same rule
 * (20261205000000_debts.sql).
 */

export const DEBT_DIRECTIONS = ["lent", "borrowed"] as const;

export type DebtDirection = (typeof DEBT_DIRECTIONS)[number];

export const PERSON_NAME_MAX = 60;

/** A guard, not a plan feature: the open debts one account may hold (EXP-11). Repeated in the migration. */
export const MAX_OPEN_DEBTS = 200;

/** "piutang" or "hutang", the word for one record of each direction. */
export function debtNoun(direction: DebtDirection): "piutang" | "hutang" {
  return direction === "lent" ? "piutang" : "hutang";
}

/**
 * The cash book entry a debt writes (EXP-11): lending is money out, borrowing
 * money in; a payment goes the other way.
 */
export function cashEntryFor(
  direction: DebtDirection,
  event: "loan" | "payment",
): { type: EntryType; category: LoanCategory } {
  if (direction === "lent") {
    return event === "loan"
      ? { type: "expense", category: "dipinjamkan" }
      : { type: "income", category: "pinjaman_kembali" };
  }

  return event === "loan" ? { type: "income", category: "pinjaman" } : { type: "expense", category: "bayar_hutang" };
}

export type DebtPayment = { date: string; amount: number };

export function paidOf(payments: readonly DebtPayment[]): number {
  return payments.reduce((sum, payment) => sum + payment.amount, 0);
}

/** What is still owed: the amount minus the payments, never below zero. */
export function remainingOf(amount: number, payments: readonly DebtPayment[]): number {
  return Math.max(0, amount - paidOf(payments));
}

/** The day of the last payment once nothing is left, else null. */
export function settledOnOf(amount: number, payments: readonly DebtPayment[]): string | null {
  if (payments.length === 0 || remainingOf(amount, payments) > 0) {
    return null;
  }

  return payments.reduce((latest, payment) => (payment.date > latest ? payment.date : latest), payments[0].date);
}

/** The share already paid back, 0 to 100, rounded down so it reaches 100 only when settled. */
export function paidPercent(amount: number, payments: readonly DebtPayment[]): number {
  return amount > 0 ? Math.min(100, Math.floor((paidOf(payments) / amount) * 100)) : 0;
}

export type DueState = { kind: "overdue"; days: number } | { kind: "today" } | { kind: "upcoming"; days: number };

export function dueState(due: string, today: string): DueState {
  const days = daysBetween(today, due);

  if (days < 0) {
    return { kind: "overdue", days: -days };
  }

  return days === 0 ? { kind: "today" } : { kind: "upcoming", days };
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** One debt as the list and the totals read it. */
export type DebtSummary = {
  id: string;
  direction: DebtDirection;
  personName: string;
  amount: number;
  date: string;
  dueDate: string | null;
  createdAt: string;
  payments: readonly DebtPayment[];
};

/**
 * The line under an open debt in the list (DESIGN.md §18.2): a passed or
 * present due date says only that; otherwise what was paid, the due date or the
 * number of payments, and the start day when there is nothing else.
 */
export function openDebtLine(debt: DebtSummary, today: string): string {
  const due = debt.dueDate ? dueState(debt.dueDate, today) : null;

  if (due?.kind === "overdue") {
    return `Lewat ${due.days} hari dari jatuh tempo`;
  }

  if (due?.kind === "today") {
    return "Jatuh tempo hari ini";
  }

  const parts: string[] = [];

  if (debt.payments.length > 0) {
    parts.push(`sisa dari ${formatRupiah(debt.amount)}`);
  }

  if (debt.dueDate) {
    parts.push(`tempo ${formatShortDayMonth(debt.dueDate)}`);
  } else if (debt.payments.length > 0) {
    parts.push(`${debt.payments.length} kali bayar`);
  }

  return parts.length > 0 ? capitalise(parts.join(" · ")) : `Sejak ${formatShortDayMonth(debt.date)}`;
}

/** The line under a settled debt: "Lunas 20 November", or "Kamu bayar lunas 8 November" for a hutang. */
export function settledDebtLine(direction: DebtDirection, settledOn: string): string {
  return `${direction === "lent" ? "Lunas" : "Kamu bayar lunas"} ${formatDayMonth(settledOn)}`;
}

function times(count: number): string {
  return count === 1 ? "sekali bayar" : `${count} kali bayar`;
}

/**
 * The sentence under the focus number of one debt (DESIGN.md §18.3). Open:
 * what was paid and the due date, or null when there is neither. Settled: the
 * day and how it was paid.
 */
export function debtStatusLine(debt: DebtSummary, today: string): string | null {
  const settledOn = settledOnOf(debt.amount, debt.payments);

  if (settledOn) {
    return debt.direction === "lent"
      ? `${formatDayLabel(settledOn)}. ${formatRupiah(debt.amount)} kembali semua dalam ${times(debt.payments.length)}.`
      : `${formatDayLabel(settledOn)}. ${formatRupiah(debt.amount)} kamu bayar lunas dalam ${times(debt.payments.length)}.`;
  }

  const parts: string[] = [];
  const paid = paidOf(debt.payments);

  if (paid > 0) {
    parts.push(`${formatRupiah(paid)} ${debt.direction === "lent" ? "sudah kembali" : "sudah kamu bayar"}`);
  }

  if (debt.dueDate) {
    const due = dueState(debt.dueDate, today);
    const day = formatDayMonth(debt.dueDate);

    parts.push(
      due.kind === "overdue"
        ? `lewat ${due.days} hari dari jatuh tempo ${day}`
        : due.kind === "today"
          ? "jatuh tempo hari ini"
          : `jatuh tempo ${day}, ${due.days === 1 ? "besok" : `${due.days} hari lagi`}`,
    );
  }

  return parts.length > 0 ? capitalise(parts.join(" · ")) : null;
}

/**
 * Open debts in the order of the list: those with a due date first, nearest
 * first; then the rest, newest first.
 */
export function sortOpenDebts<T extends DebtSummary>(debts: readonly T[]): T[] {
  return [...debts].sort((a, b) => {
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate < b.dueDate ? -1 : 1;
    }

    if (Boolean(a.dueDate) !== Boolean(b.dueDate)) {
      return a.dueDate ? -1 : 1;
    }

    if (a.date !== b.date) {
      return a.date > b.date ? -1 : 1;
    }

    return a.createdAt > b.createdAt ? -1 : a.createdAt < b.createdAt ? 1 : 0;
  });
}

/** A name as it counts for "dari 2 orang": spaces and letter case do not make another person. */
function personKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("id-ID");
}

export type DebtSide = { amount: number; people: number; count: number };

/** What is still owed each way, over the open debts, with the number of different people (DESIGN.md §18.2). */
export function debtTotals(debts: readonly DebtSummary[]): Record<DebtDirection, DebtSide> {
  const sides = {
    lent: { amount: 0, people: new Set<string>(), count: 0 },
    borrowed: { amount: 0, people: new Set<string>(), count: 0 },
  };

  for (const debt of debts) {
    const remaining = remainingOf(debt.amount, debt.payments);

    if (remaining === 0) {
      continue;
    }

    const side = sides[debt.direction];
    side.amount += remaining;
    side.count += 1;
    side.people.add(personKey(debt.personName));
  }

  return {
    lent: { amount: sides.lent.amount, people: sides.lent.people.size, count: sides.lent.count },
    borrowed: { amount: sides.borrowed.amount, people: sides.borrowed.people.size, count: sides.borrowed.count },
  };
}

/** The lines of the Hutang & piutang card on Uang (DESIGN.md §18.1). */
export function debtCardLines(input: {
  lent: number;
  borrowed: number;
  hasAny: boolean;
  isPremium: boolean;
}): string[] {
  const lines: string[] = [];

  if (input.lent > 0) {
    lines.push(`Belum kembali ${formatRupiah(input.lent)}`);
  }

  if (input.borrowed > 0) {
    lines.push(`Belum kamu bayar ${formatRupiah(input.borrowed)}`);
  }

  if (lines.length > 0) {
    return lines;
  }

  if (input.hasAny) {
    return ["Semua sudah lunas"];
  }

  return [input.isPremium ? "Catat yang pinjam dan yang kamu pinjam" : "Ada di Premium"];
}

/** What saving a new debt does to what is left of its month, under the cash book switch (DESIGN.md §18.4). */
export function recordEffectLine(direction: DebtDirection, amount: number | null, date: string, record: boolean): string {
  if (!record) {
    return "Sisa uang tidak berubah.";
  }

  const month = isDateKey(date) ? formatMonthLabel(date).split(" ")[0] : "bulan itu";
  const change = direction === "lent" ? "berkurang" : "bertambah";

  return amount === null ? `Sisa uang ${month} ${change} sebesar nominalnya.` : `Sisa uang ${month} ${change} ${formatRupiah(amount)}.`;
}

/**
 * The question before a debt is deleted, naming the cash book entries that go
 * with it (DESIGN.md §18.3). `loanRecorded` is the amount of the loan's own
 * entry, null when it was not recorded; `paymentsRecorded` sums the payment
 * entries that were.
 */
export function deleteDebtQuestion(
  direction: DebtDirection,
  personName: string,
  loanRecorded: number | null,
  paymentsRecorded: number,
): string {
  const question = `Hapus ${debtNoun(direction)} ${personName}?`;
  const loanWay = direction === "lent" ? "keluar" : "masuk";
  const paymentWay = direction === "lent" ? "masuk" : "keluar";
  const parts: string[] = [];

  if (loanRecorded !== null) {
    parts.push(`${formatRupiah(loanRecorded)} ${loanWay}`);
  }

  if (paymentsRecorded > 0) {
    parts.push(`${formatRupiah(paymentsRecorded)} ${paymentWay}`);
  }

  return parts.length > 0 ? `${question} Catatan uangnya ikut terhapus: ${parts.join(" dan ")}.` : question;
}

// Input rules. The form uses them for a quick answer; the server action is what
// refuses, and the database repeats the lengths and limits.

const personNameField = z
  .string("Tulis namanya dulu.")
  .trim()
  .min(1, "Tulis namanya dulu.")
  .max(PERSON_NAME_MAX, `Nama maksimal ${PERSON_NAME_MAX} karakter.`);

const amountField = z
  .number("Isi nominalnya dulu.")
  .int("Nominal harus bilangan bulat.")
  .min(1, "Nominalnya harus lebih dari nol.")
  .max(MAX_AMOUNT, "Nominalnya terlalu besar.");

const dueField = z
  .string()
  .trim()
  .refine((value) => value === "" || isDateKey(value), "Pilih tanggal jatuh temponya lagi.")
  .transform((value) => (value === "" ? null : value));

const noteField = z
  .string()
  .trim()
  .max(MAX_NOTE_LENGTH, `Catatan maksimal ${MAX_NOTE_LENGTH} karakter.`)
  .transform((value) => (value === "" ? null : value));

export const DUE_BEFORE_DATE = "Jatuh tempo tidak bisa sebelum tanggal pinjam.";

export const debtCreateSchema = z
  .object({
    direction: z.enum(DEBT_DIRECTIONS, "Pilih siapa yang pinjam dulu."),
    personName: personNameField,
    amount: amountField,
    date: z.string().refine(isDateKey, "Pilih tanggalnya lagi."),
    dueDate: dueField,
    note: noteField,
    record: z.boolean(),
    /** Where the money left or came in (EXP-12); only used when the cash book follows. */
    walletId: walletChoice,
  })
  .refine((input) => input.dueDate === null || input.dueDate >= input.date, {
    message: DUE_BEFORE_DATE,
    path: ["dueDate"],
  });

export const debtUpdateSchema = z.object({
  id: z.uuid(),
  personName: personNameField,
  amount: amountField,
  dueDate: dueField,
  note: noteField,
});

export const paymentSchema = z.object({
  debtId: z.uuid(),
  amount: amountField,
  date: z.string().refine(isDateKey, "Pilih tanggalnya lagi."),
  record: z.boolean(),
  walletId: walletChoice,
});

export type DebtCreateInput = z.input<typeof debtCreateSchema>;
export type DebtUpdateInput = z.input<typeof debtUpdateSchema>;
export type PaymentInput = z.input<typeof paymentSchema>;
