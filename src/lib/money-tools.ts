import { z } from "@/lib/zod";
import { addDays, daysBetween, formatDayMonth, formatMonthLabel, isDateKey, type DateKey } from "@/lib/dates";
import { ENTRY_TYPES, isAcceptableCategory, MAX_AMOUNT, MAX_NOTE_LENGTH } from "@/lib/expenses";
import { formatRupiah, formatSignedRupiah } from "@/lib/format";

/**
 * Dompet, kategori sendiri, budget per kategori, target tabungan, and transaksi
 * rutin (PRD.md EXP-12 to EXP-16): the rules of their forms and the numbers and
 * sentences their screens show. Pure, so everything here is tested without a
 * database. The server checks every form again with the same schemas.
 */

export const WALLET_NAME_MAX = 30;
export const CATEGORY_NAME_MAX = 30;
export const SAVINGS_NAME_MAX = 60;

/** How far ahead a savings goal may aim, and a recurring entry may start or end. */
export const MAX_YEARS_AHEAD = 10;

const NAME_MISSING = "Isi namanya dulu.";
const GENERIC_FAILURE = "Belum berhasil disimpan. Coba lagi sebentar lagi.";

const amount = z
  .number("Isi nominalnya dulu.")
  .int("Nominal harus bilangan bulat.")
  .min(1, "Nominalnya harus lebih dari nol.")
  .max(MAX_AMOUNT, "Nominalnya terlalu besar.");

const dateKey = z.string("Pilih tanggalnya dulu.").refine(isDateKey, "Pilih tanggalnya dulu.");

/** An empty choice in a form arrives as "", null, or nothing at all; all three mean "none". */
const optionalDate = z
  .string()
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || isDateKey(value), "Tanggalnya belum benar.");

export const walletChoice = z
  .string()
  .nullish()
  .transform((value) => (value ? value : null))
  .refine((value) => value === null || z.uuid().safeParse(value).success, "Dompetnya tidak ketemu.");

function nameField(max: number) {
  return z.string(NAME_MISSING).trim().min(1, NAME_MISSING).max(max, `Nama maksimal ${max} karakter.`);
}

/* Dompet (EXP-12) ------------------------------------------------------------- */

export const walletSchema = z.object({
  name: nameField(WALLET_NAME_MAX),
  /** What the wallet holds right now; the server turns it into the opening balance. */
  balance: z.number("Isi uang di dalamnya dulu.").int().min(0).max(MAX_AMOUNT, "Nominalnya terlalu besar."),
});

export const transferSchema = z
  .object({
    from: z.uuid("Pilih dompet asalnya dulu."),
    to: z.uuid("Pilih dompet tujuannya dulu."),
    amount,
    date: dateKey,
  })
  .refine((fields) => fields.from !== fields.to, { message: "Dompet asal dan tujuannya harus berbeda.", path: ["to"] });

/**
 * The opening balance that makes a wallet hold `wanted` now: what was recorded
 * on top of the old opening balance stays as it is.
 */
export function openingFor(wanted: number, current: { opening: number; balance: number }): number {
  return wanted - (current.balance - current.opening);
}

/* Kategori sendiri and budget per kategori (EXP-13, EXP-14) ---------------------- */

export const categorySchema = z.object({
  type: z.enum(ENTRY_TYPES, "Pilih jenisnya dulu."),
  name: nameField(CATEGORY_NAME_MAX),
});

export const categoryBudgetSchema = z.object({
  category: z
    .string("Pilih kategorinya dulu.")
    .refine((value) => isAcceptableCategory("expense", value), "Pilih kategorinya dulu."),
  /** Null takes the budget of this category away. */
  amount: amount.nullable(),
});

export type CategoryBudgetRow = { category: string; month: DateKey; amount: number };

/** The budget in force per category in a month: the latest one set in it or before it, like EXP-4. */
export function budgetsInForce(rows: readonly CategoryBudgetRow[], monthStart: DateKey): Map<string, number> {
  const latest = new Map<string, CategoryBudgetRow>();

  for (const row of rows) {
    const known = latest.get(row.category);

    if (row.month <= monthStart && (!known || row.month > known.month)) {
      latest.set(row.category, row);
    }
  }

  return new Map([...latest].map(([category, row]) => [category, row.amount]));
}

/** "Rp 300.000 dari Rp 500.000", or how far past it. Never a judgement (DESIGN.md §12). */
export function budgetLine(spent: number, budget: number | null): string {
  if (budget === null) {
    return spent > 0 ? `${formatRupiah(spent)} bulan ini` : "Belum ada bulan ini";
  }

  return spent > budget
    ? `Lewat ${formatRupiah(spent - budget)} dari ${formatRupiah(budget)}`
    : `${formatRupiah(spent)} dari ${formatRupiah(budget)}`;
}

/** 0 to 100, for a bar that never runs past its track. */
export function barPercent(value: number, whole: number): number {
  return whole > 0 ? Math.max(0, Math.min(100, Math.round((value / whole) * 100))) : 0;
}

/* Target tabungan (EXP-15) --------------------------------------------------------- */

export const savingsGoalSchema = z.object({
  name: nameField(SAVINGS_NAME_MAX),
  targetAmount: amount,
  targetDate: optionalDate,
});

export const savingsMoveSchema = z.object({
  goalId: z.uuid(),
  direction: z.enum(["in", "out"]),
  amount,
  date: dateKey,
});

export function isAllowedTargetDate(date: DateKey, today: DateKey): boolean {
  const ahead = daysBetween(today, date);

  return ahead >= 0 && ahead <= MAX_YEARS_AHEAD * 366;
}

/** A whole percent that only reads 100 once the target is really reached. */
export function savingsPercent(saved: number, target: number): number {
  return saved >= target ? 100 : Math.min(99, Math.max(0, Math.floor((saved / target) * 100)));
}

/** Calendar months from today's to the target's, both counted, so "this month" is one. */
function monthsLeft(today: DateKey, targetDate: DateKey): number {
  const index = (date: DateKey) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));

  return index(targetDate) - index(today) + 1;
}

/**
 * What to set aside each month to arrive in time, rounded up to a thousand so
 * it is an amount someone would really move. Null without a day to aim for,
 * once the target is reached, or when the day has passed.
 */
export function monthlyNeeded(saved: number, target: number, targetDate: DateKey | null, today: DateKey): number | null {
  if (targetDate === null || saved >= target || targetDate < today) {
    return null;
  }

  return Math.ceil((target - saved) / monthsLeft(today, targetDate) / 1000) * 1000;
}

/** The sentence under a goal: reached, how much a month, past its day, or just what is left. */
export function savingsLine(saved: number, target: number, targetDate: DateKey | null, today: DateKey): string {
  if (saved >= target) {
    return "Sudah terkumpul semua.";
  }

  const left = `Kurang ${formatRupiah(target - saved)}`;

  if (targetDate === null) {
    return `${left} lagi.`;
  }

  const month = formatMonthLabel(targetDate);

  if (targetDate < today) {
    return `${left} lagi. Targetnya ${month}, kamu bisa mengubahnya kapan saja.`;
  }

  const needed = monthlyNeeded(saved, target, targetDate, today) as number;

  return monthsLeft(today, targetDate) === 1
    ? `${left} lagi sampai akhir target bulan ini.`
    : `Sisihkan ${formatRupiah(needed)} sebulan untuk sampai di ${month}.`;
}

/* Transaksi rutin (EXP-16) ----------------------------------------------------------- */

export const FREQUENCIES = ["monthly", "weekly"] as const;

export type Frequency = (typeof FREQUENCIES)[number];

export const recurringSchema = z
  .object({
    type: z.enum(ENTRY_TYPES, "Pilih jenisnya dulu."),
    amount,
    category: z.string("Pilih kategorinya dulu."),
    note: z
      .string()
      .trim()
      .max(MAX_NOTE_LENGTH, `Catatan maksimal ${MAX_NOTE_LENGTH} karakter.`)
      .nullish()
      .transform((value) => (value ? value : null)),
    walletId: walletChoice,
    frequency: z.enum(FREQUENCIES, "Pilih seberapa sering."),
    nextDate: dateKey,
    endsOn: optionalDate,
  })
  .refine((fields) => isAcceptableCategory(fields.type, fields.category), {
    message: "Pilih kategorinya dulu.",
    path: ["category"],
  })
  .refine((fields) => fields.endsOn === null || fields.endsOn >= fields.nextDate, {
    message: "Tanggal selesainya tidak bisa sebelum tanggal mulainya.",
    path: ["endsOn"],
  });

export type RecurringInput = z.input<typeof recurringSchema>;

/** A recurring entry starts today or later; the past is written as ordinary entries. */
export function isAllowedNextDate(date: DateKey, today: DateKey): boolean {
  return isDateKey(date) && date >= today && date <= addDays(today, MAX_YEARS_AHEAD * 366);
}

/** ISO weekday, 1 Monday to 7 Sunday, the way the database keeps it. */
function isoWeekday(date: DateKey): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

/**
 * The day a rule repeats on, taken from its date. A rule on the 31st sits on 28
 * February once; `previous` keeps its 31 when the date itself was not changed.
 */
export function anchorFor(
  frequency: Frequency,
  nextDate: DateKey,
  previous?: { frequency: Frequency; nextDate: DateKey; anchorDay: number },
): number {
  if (previous && previous.frequency === frequency && previous.nextDate === nextDate) {
    return previous.anchorDay;
  }

  return frequency === "weekly" ? isoWeekday(nextDate) : Number(nextDate.slice(8));
}

const WEEKDAY_NAMES = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"] as const;

export function frequencyLine(frequency: Frequency, anchorDay: number): string {
  if (frequency === "weekly") {
    return `Tiap ${WEEKDAY_NAMES[anchorDay - 1]}`;
  }

  return anchorDay === 31 ? "Tiap akhir bulan" : `Tiap tanggal ${anchorDay}`;
}

/** "Tiap tanggal 5 · berikutnya 5 Januari", or that the user paused it. */
export function recurringLine(rule: { frequency: Frequency; anchorDay: number; nextDate: DateKey; paused: boolean }): string {
  const often = frequencyLine(rule.frequency, rule.anchorDay);

  return rule.paused ? `${often} · sedang berhenti` : `${often} · berikutnya ${formatDayMonth(rule.nextDate)}`;
}

/* The tools card on Uang ---------------------------------------------------------------- */

export type ToolFacts = { wallets: string; savings: string; recurring: string; categories: string };

/** One line per tool: what it does while unused, the number that matters once it is. */
export function toolFacts(input: {
  /** What each active wallet holds. */
  wallets: readonly number[];
  /** Goals still being saved for. */
  savings: readonly { name: string; saved: number; target: number }[];
  /** Running rules, the next one due first. */
  recurring: readonly { title: string; nextDate: DateKey }[];
  budgets: readonly { spent: number; budget: number }[];
  isPremium: boolean;
}): ToolFacts {
  const { wallets, savings, recurring, budgets, isPremium } = input;
  const total = wallets.reduce((sum, held) => sum + held, 0);
  const saved = savings.reduce((sum, goal) => sum + goal.saved, 0);
  const over = budgets.filter((entry) => entry.spent > entry.budget).length;

  return {
    wallets:
      wallets.length === 0
        ? "Pisahkan tunai, bank, dan e-wallet"
        : `${formatSignedRupiah(total)} di ${wallets.length} dompet`,
    savings:
      savings.length === 0
        ? "Sisihkan uang untuk yang kamu incar"
        : savings.length === 1
          ? `${savings[0].name}, ${savingsPercent(savings[0].saved, savings[0].target)}%`
          : `${formatRupiah(saved)} terkumpul di ${savings.length} target`,
    recurring:
      recurring.length === 0
        ? "Kos, gaji, dan langganan tercatat sendiri"
        : `${recurring[0].title}, ${formatDayMonth(recurring[0].nextDate)}`,
    categories: !isPremium
      ? "Lihat pengeluaran per kategori"
      : budgets.length === 0
        ? "Atur budget tiap kategori"
        : over > 0
          ? `${over} kategori lewat budget`
          : `${budgets.length} budget, belum ada yang lewat`,
  };
}

/* Errors the database raises ------------------------------------------------------------ */

const FAILURES: readonly (readonly [string, string])[] = [
  ["money_limit_reached", "Jatah paketmu sudah penuh. Arsipkan atau hentikan yang lama dulu, atau lihat Premium."],
  ["category_premium_only", "Kategori sendiri ada di Premium."],
  ["category_limit_reached", "Paling banyak 30 kategori sendiri. Arsipkan yang jarang dipakai dulu."],
  ["category_unknown", "Kategori ini sudah tidak ada. Pilih yang lain, ya."],
  ["savings_below_zero", "Nominalnya lebih dari yang terkumpul."],
  ["savings_missing", "Target ini sudah berubah atau dihapus. Muat ulang halamannya dulu."],
  ["wallets_active_name", "Sudah ada dompet dengan nama itu."],
  ["money_categories_active_name", "Sudah ada kategori dengan nama itu."],
];

/** What to tell the user about a failed write, and whether it was one we expect. */
export function moneyFailure(error: { message?: string } | null): { message: string; known: boolean } {
  const text = error?.message ?? "";
  const found = FAILURES.find(([code]) => text.includes(code));

  return found ? { message: found[1], known: true } : { message: GENERIC_FAILURE, known: false };
}
