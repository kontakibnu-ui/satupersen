import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  cashEntryFor,
  debtCardLines,
  debtCreateSchema,
  debtStatusLine,
  debtTotals,
  debtUpdateSchema,
  deleteDebtQuestion,
  dueState,
  MAX_OPEN_DEBTS,
  openDebtLine,
  paidPercent,
  paymentSchema,
  recordEffectLine,
  remainingOf,
  settledDebtLine,
  settledOnOf,
  sortOpenDebts,
  type DebtSummary,
} from "./debts";
import { categoryLabel, isCategoryOf, isLoanCategory, LOAN_CATEGORIES } from "./expenses";

const TODAY = "2026-12-04";

function debt(overrides: Partial<DebtSummary> = {}): DebtSummary {
  return {
    id: "d1",
    direction: "lent",
    personName: "Raka",
    amount: 500_000,
    date: "2026-11-12",
    dueDate: null,
    createdAt: "2026-11-12T10:00:00Z",
    payments: [],
    ...overrides,
  };
}

describe("sisa dan lunas (EXP-11)", () => {
  it("sisa = nominal dikurangi pembayaran, tidak pernah di bawah nol", () => {
    expect(remainingOf(500_000, [])).toBe(500_000);
    expect(remainingOf(500_000, [{ date: "2026-11-25", amount: 100_000 }, { date: "2026-12-02", amount: 100_000 }])).toBe(300_000);
    expect(remainingOf(100_000, [{ date: "2026-11-25", amount: 150_000 }])).toBe(0);
  });

  it("tanggal lunas = pembayaran terakhir, hanya saat sisanya 0", () => {
    const payments = [
      { date: "2026-12-04", amount: 300_000 },
      { date: "2026-11-25", amount: 100_000 },
      { date: "2026-12-02", amount: 100_000 },
    ];
    expect(settledOnOf(500_000, payments)).toBe("2026-12-04");
    expect(settledOnOf(600_000, payments)).toBeNull();
    expect(settledOnOf(500_000, [])).toBeNull();
  });

  it("persen terbayar dibulatkan ke bawah, 100 hanya saat lunas", () => {
    expect(paidPercent(500_000, [{ date: "2026-12-01", amount: 200_000 }])).toBe(40);
    expect(paidPercent(300, [{ date: "2026-12-01", amount: 299 }])).toBe(99);
    expect(paidPercent(300, [{ date: "2026-12-01", amount: 300 }])).toBe(100);
  });
});

describe("catatan uang otomatis", () => {
  it("piutang keluar lalu kembali masuk; hutang masuk lalu dibayar keluar", () => {
    expect(cashEntryFor("lent", "loan")).toEqual({ type: "expense", category: "dipinjamkan" });
    expect(cashEntryFor("lent", "payment")).toEqual({ type: "income", category: "pinjaman_kembali" });
    expect(cashEntryFor("borrowed", "loan")).toEqual({ type: "income", category: "pinjaman" });
    expect(cashEntryFor("borrowed", "payment")).toEqual({ type: "expense", category: "bayar_hutang" });
  });

  it("empat kategori pinjam-meminjam punya label tapi tidak bisa dipilih di Catat uang", () => {
    for (const entry of LOAN_CATEGORIES) {
      expect(isLoanCategory(entry.value)).toBe(true);
      expect(isCategoryOf(entry.type, entry.value)).toBe(false);
      expect(categoryLabel(entry.value, entry.type)).toBe(entry.label);
    }

    expect(isLoanCategory("makan")).toBe(false);
    expect(categoryLabel("bayar_hutang", "expense")).toBe("Bayar hutang");
  });

  it("database menyebut empat kategori dan batas yang sama", () => {
    const sql = readFileSync(join(process.cwd(), "supabase", "migrations", "20261205000000_debts.sql"), "utf8");

    for (const entry of LOAN_CATEGORIES) {
      expect(sql).toContain(`'${entry.value}'`);
    }

    expect(sql).toMatch(new RegExp(`open_count >= ${MAX_OPEN_DEBTS}\\b`));
  });
});

describe("jatuh tempo", () => {
  it("lewat, hari ini, atau masih sekian hari lagi", () => {
    expect(dueState("2026-12-01", TODAY)).toEqual({ kind: "overdue", days: 3 });
    expect(dueState(TODAY, TODAY)).toEqual({ kind: "today" });
    expect(dueState("2026-12-10", TODAY)).toEqual({ kind: "upcoming", days: 6 });
  });
});

describe("kalimat di daftar (DESIGN.md §18.2)", () => {
  it("lewat jatuh tempo ditulis sebagai kalimat saja", () => {
    expect(openDebtLine(debt({ dueDate: "2026-12-01", payments: [{ date: "2026-11-20", amount: 50_000 }] }), TODAY)).toBe(
      "Lewat 3 hari dari jatuh tempo",
    );
    expect(openDebtLine(debt({ dueDate: TODAY }), TODAY)).toBe("Jatuh tempo hari ini");
  });

  it("sisa dari nominal, tempo, atau jumlah bayar; tanpa semuanya tanggal mulai", () => {
    const paid = [
      { date: "2026-11-25", amount: 100_000 },
      { date: "2026-12-02", amount: 100_000 },
    ];
    expect(openDebtLine(debt({ dueDate: "2026-12-10", payments: paid }), TODAY)).toBe("Sisa dari Rp 500.000 · tempo 10 Des");
    expect(openDebtLine(debt({ amount: 1_000_000, payments: paid }), TODAY)).toBe("Sisa dari Rp 1.000.000 · 2 kali bayar");
    expect(openDebtLine(debt({ dueDate: "2026-12-10" }), TODAY)).toBe("Tempo 10 Des");
    expect(openDebtLine(debt(), TODAY)).toBe("Sejak 12 Nov");
  });

  it("yang lunas: piutang dan hutang ditulis beda", () => {
    expect(settledDebtLine("lent", "2026-11-20")).toBe("Lunas 20 November");
    expect(settledDebtLine("borrowed", "2026-11-08")).toBe("Kamu bayar lunas 8 November");
  });

  it("urutan: jatuh tempo terdekat dulu, lalu yang terbaru", () => {
    const sorted = sortOpenDebts([
      debt({ id: "lama", date: "2026-10-01" }),
      debt({ id: "tempo-jauh", dueDate: "2026-12-20" }),
      debt({ id: "baru", date: "2026-12-01" }),
      debt({ id: "tempo-dekat", dueDate: "2026-12-01" }),
      debt({ id: "baru-kedua", date: "2026-12-01", createdAt: "2026-12-01T12:00:00Z" }),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(["tempo-dekat", "tempo-jauh", "baru-kedua", "baru", "lama"]);
  });
});

describe("kalimat di halaman satu hutang (DESIGN.md §18.3)", () => {
  it("yang sudah kembali dan jatuh tempo", () => {
    const paid = [{ date: "2026-11-25", amount: 200_000 }];
    expect(debtStatusLine(debt({ dueDate: "2026-12-10", payments: paid }), TODAY)).toBe(
      "Rp 200.000 sudah kembali · jatuh tempo 10 Desember, 6 hari lagi",
    );
    expect(debtStatusLine(debt({ direction: "borrowed", payments: paid }), TODAY)).toBe("Rp 200.000 sudah kamu bayar");
    expect(debtStatusLine(debt({ dueDate: "2026-12-05" }), TODAY)).toBe("Jatuh tempo 5 Desember, besok");
    expect(debtStatusLine(debt({ dueDate: "2026-12-01" }), TODAY)).toBe("Lewat 3 hari dari jatuh tempo 1 Desember");
    expect(debtStatusLine(debt(), TODAY)).toBeNull();
  });

  it("lunas: hari dan berapa kali bayar", () => {
    const payments = [
      { date: "2026-11-25", amount: 100_000 },
      { date: "2026-12-02", amount: 100_000 },
      { date: "2026-12-04", amount: 300_000 },
    ];
    expect(debtStatusLine(debt({ payments }), TODAY)).toBe("Jumat, 4 Desember. Rp 500.000 kembali semua dalam 3 kali bayar.");
    expect(debtStatusLine(debt({ direction: "borrowed", payments: [{ date: "2026-12-04", amount: 500_000 }] }), TODAY)).toBe(
      "Jumat, 4 Desember. Rp 500.000 kamu bayar lunas dalam sekali bayar.",
    );
  });
});

describe("total dan kartu di Uang", () => {
  it("menjumlah sisa per arah dan menghitung orang yang berbeda", () => {
    const totals = debtTotals([
      debt({ id: "1", personName: "Raka", payments: [{ date: "2026-11-25", amount: 200_000 }] }),
      debt({ id: "2", personName: "  raka ", amount: 50_000 }),
      debt({ id: "3", personName: "Dinda", amount: 100_000, payments: [{ date: "2026-11-25", amount: 100_000 }] }),
      debt({ id: "4", direction: "borrowed", personName: "Kak Sari", amount: 600_000 }),
    ]);
    expect(totals.lent).toEqual({ amount: 350_000, people: 1, count: 2 });
    expect(totals.borrowed).toEqual({ amount: 600_000, people: 1, count: 1 });
  });

  it("baris kartu hanya menyebut yang tidak nol", () => {
    expect(debtCardLines({ lent: 450_000, borrowed: 600_000, hasAny: true, isPremium: true })).toEqual([
      "Belum kembali Rp 450.000",
      "Belum kamu bayar Rp 600.000",
    ]);
    expect(debtCardLines({ lent: 0, borrowed: 600_000, hasAny: true, isPremium: false })).toEqual(["Belum kamu bayar Rp 600.000"]);
    expect(debtCardLines({ lent: 0, borrowed: 0, hasAny: true, isPremium: true })).toEqual(["Semua sudah lunas"]);
    expect(debtCardLines({ lent: 0, borrowed: 0, hasAny: false, isPremium: true })).toEqual([
      "Catat yang pinjam dan yang kamu pinjam",
    ]);
    expect(debtCardLines({ lent: 0, borrowed: 0, hasAny: false, isPremium: false })).toEqual(["Ada di Premium"]);
  });
});

describe("kalimat di form", () => {
  it("efek ke sisa uang bulan tanggal pinjamnya", () => {
    expect(recordEffectLine("lent", 500_000, "2026-12-04", true)).toBe("Sisa uang Desember berkurang Rp 500.000.");
    expect(recordEffectLine("borrowed", 500_000, "2026-11-30", true)).toBe("Sisa uang November bertambah Rp 500.000.");
    expect(recordEffectLine("lent", null, "2026-12-04", true)).toBe("Sisa uang Desember berkurang sebesar nominalnya.");
    expect(recordEffectLine("lent", 500_000, "2026-12-04", false)).toBe("Sisa uang tidak berubah.");
  });

  it("pertanyaan hapus menyebut catatan uang yang ikut terhapus", () => {
    expect(deleteDebtQuestion("lent", "Raka", 500_000, 200_000)).toBe(
      "Hapus piutang Raka? Catatan uangnya ikut terhapus: Rp 500.000 keluar dan Rp 200.000 masuk.",
    );
    expect(deleteDebtQuestion("borrowed", "Kak Sari", 1_000_000, 0)).toBe(
      "Hapus hutang Kak Sari? Catatan uangnya ikut terhapus: Rp 1.000.000 masuk.",
    );
    expect(deleteDebtQuestion("lent", "Yoga", null, 0)).toBe("Hapus piutang Yoga?");
  });
});

describe("aturan isian", () => {
  const valid = {
    direction: "lent",
    personName: " Raka ",
    amount: 500_000,
    date: "2026-11-12",
    dueDate: "",
    note: "",
    record: true,
  };

  it("nama dirapikan, isian kosong jadi null", () => {
    const parsed = debtCreateSchema.parse(valid);
    expect(parsed).toMatchObject({ personName: "Raka", dueDate: null, note: null });
  });

  it("menolak nama kosong atau terlalu panjang, nominal nol, jenis asing", () => {
    expect(debtCreateSchema.safeParse({ ...valid, personName: "  " }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...valid, personName: "x".repeat(61) }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...valid, amount: 0 }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...valid, amount: 1.5 }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...valid, direction: "gift" }).success).toBe(false);
    expect(debtCreateSchema.safeParse({ ...valid, date: "2026-02-30" }).success).toBe(false);
  });

  it("jatuh tempo tidak boleh sebelum tanggal pinjam", () => {
    const result = debtCreateSchema.safeParse({ ...valid, dueDate: "2026-11-11" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Jatuh tempo tidak bisa sebelum tanggal pinjam.");
    expect(debtCreateSchema.safeParse({ ...valid, dueDate: "2026-11-12" }).success).toBe(true);
  });

  it("ubah dan pembayaran butuh id yang sah", () => {
    expect(debtUpdateSchema.safeParse({ id: "x", personName: "Raka", amount: 1, dueDate: "", note: "" }).success).toBe(false);
    expect(
      paymentSchema.safeParse({ debtId: "6f1c0b8e-3c1a-4b8f-9a55-2f7c3c6a1d10", amount: 100, date: "2026-12-04", record: false })
        .success,
    ).toBe(true);
  });
});
