import { describe, expect, it } from "vitest";
import { categoryLabel, customCategoryValue, isAcceptableCategory, isCustomCategory } from "./expenses";
import {
  anchorFor,
  barPercent,
  budgetLine,
  budgetsInForce,
  categoryBudgetSchema,
  frequencyLine,
  isAllowedNextDate,
  moneyFailure,
  monthlyNeeded,
  openingFor,
  recurringLine,
  recurringSchema,
  savingsLine,
  savingsPercent,
  transferSchema,
  walletSchema,
  toolFacts,
} from "./money-tools";

const ID = "3f2b8c1a-5d6e-4f70-8a9b-0c1d2e3f4a5b";
const OTHER = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

describe("kategori sendiri (EXP-13)", () => {
  it("disimpan sebagai awalan dan id, dan namanya dicari dari daftar", () => {
    const value = customCategoryValue(ID);

    expect(isCustomCategory(value)).toBe(true);
    expect(isCustomCategory("custom:bukan-id")).toBe(false);
    expect(categoryLabel(value, "expense", { [value]: "Kopi" })).toBe("Kopi");
    expect(categoryLabel(value, "expense")).toBe("Lainnya");
  });

  it("kategori bawaan tetap harus cocok dengan jenisnya", () => {
    expect(isAcceptableCategory("expense", "makan")).toBe(true);
    expect(isAcceptableCategory("income", "makan")).toBe(false);
    expect(isAcceptableCategory("income", customCategoryValue(ID))).toBe(true);
    expect(isAcceptableCategory("expense", "dipinjamkan")).toBe(false);
  });
});

describe("dompet (EXP-12)", () => {
  it("menyetel isi sekarang tanpa mengubah catatan yang sudah ada", () => {
    // Opened with 100, then 30 went out: it holds 70. The user says it holds 90.
    expect(openingFor(90, { opening: 100, balance: 70 })).toBe(120);
    expect(openingFor(0, { opening: 0, balance: 50 })).toBe(-50);
  });

  it("boleh kosong isinya, tidak boleh tanpa nama", () => {
    expect(walletSchema.safeParse({ name: " BCA ", balance: 0 }).data).toEqual({ name: "BCA", balance: 0 });
    expect(walletSchema.safeParse({ name: "  ", balance: 0 }).success).toBe(false);
  });

  it("menolak pindah uang ke dompet yang sama", () => {
    const base = { from: ID, amount: 1000, date: "2026-12-21" };

    expect(transferSchema.safeParse({ ...base, to: OTHER }).success).toBe(true);
    expect(transferSchema.safeParse({ ...base, to: ID }).success).toBe(false);
  });
});

describe("budget per kategori (EXP-14)", () => {
  const rows = [
    { category: "makan", month: "2026-10-01", amount: 500 },
    { category: "makan", month: "2026-12-01", amount: 700 },
    { category: "transport", month: "2027-01-01", amount: 300 },
  ];

  it("memakai yang terakhir disetel sampai bulan itu", () => {
    expect(budgetsInForce(rows, "2026-11-01")).toEqual(new Map([["makan", 500]]));
    expect(budgetsInForce(rows, "2026-12-01")).toEqual(new Map([["makan", 700]]));
    expect(budgetsInForce(rows, "2026-09-01").size).toBe(0);
  });

  it("menulis kalimat biasa untuk yang lewat, pas, dan tanpa budget", () => {
    expect(budgetLine(300000, 500000)).toBe("Rp 300.000 dari Rp 500.000");
    expect(budgetLine(500000, 500000)).toBe("Rp 500.000 dari Rp 500.000");
    expect(budgetLine(520000, 500000)).toBe("Lewat Rp 20.000 dari Rp 500.000");
    expect(budgetLine(0, null)).toBe("Belum ada bulan ini");
  });

  it("batangnya tidak pernah keluar dari 0 sampai 100", () => {
    expect(barPercent(900, 500)).toBe(100);
    expect(barPercent(-10, 500)).toBe(0);
    expect(barPercent(10, 0)).toBe(0);
  });

  it("budget hanya untuk kategori pengeluaran", () => {
    expect(categoryBudgetSchema.safeParse({ category: "makan", amount: null }).success).toBe(true);
    expect(categoryBudgetSchema.safeParse({ category: "gaji", amount: 100 }).success).toBe(false);
  });
});

describe("target tabungan (EXP-15)", () => {
  it("100 persen hanya kalau benar-benar sampai", () => {
    expect(savingsPercent(999_999, 1_000_000)).toBe(99);
    expect(savingsPercent(1_000_000, 1_000_000)).toBe(100);
    expect(savingsPercent(1_500_000, 1_000_000)).toBe(100);
    expect(savingsPercent(0, 1_000_000)).toBe(0);
  });

  it("membagi kekurangannya ke bulan yang tersisa, dibulatkan ke atas per seribu", () => {
    // December and January: two months for 1.000.000.
    expect(monthlyNeeded(0, 1_000_000, "2027-01-31", "2026-12-21")).toBe(500_000);
    expect(monthlyNeeded(0, 1_000_000, "2027-02-01", "2026-12-21")).toBe(334_000);
    expect(monthlyNeeded(1_000_000, 1_000_000, "2027-01-31", "2026-12-21")).toBeNull();
    expect(monthlyNeeded(0, 1_000_000, "2026-12-20", "2026-12-21")).toBeNull();
    expect(monthlyNeeded(0, 1_000_000, null, "2026-12-21")).toBeNull();
  });

  it("kalimatnya mengikuti keadaan target", () => {
    expect(savingsLine(0, 1_000_000, "2027-01-31", "2026-12-21")).toBe(
      "Sisihkan Rp 500.000 sebulan untuk sampai di Januari 2027.",
    );
    expect(savingsLine(400_000, 1_000_000, null, "2026-12-21")).toBe("Kurang Rp 600.000 lagi.");
    expect(savingsLine(1_000_000, 1_000_000, null, "2026-12-21")).toBe("Sudah terkumpul semua.");
    expect(savingsLine(0, 1_000_000, "2026-11-30", "2026-12-21")).toContain("Targetnya November 2026");
  });
});

describe("transaksi rutin (EXP-16)", () => {
  it("mengambil harinya dari tanggal, dan menjaga tanggal 31 saat jatuh di bulan pendek", () => {
    expect(anchorFor("monthly", "2026-12-05")).toBe(5);
    // 21 December 2026 is a Monday, 27 December a Sunday.
    expect(anchorFor("weekly", "2026-12-21")).toBe(1);
    expect(anchorFor("weekly", "2026-12-27")).toBe(7);

    const previous = { frequency: "monthly", nextDate: "2027-02-28", anchorDay: 31 } as const;
    expect(anchorFor("monthly", "2027-02-28", previous)).toBe(31);
    expect(anchorFor("monthly", "2027-02-27", previous)).toBe(27);
    expect(anchorFor("weekly", "2027-02-28", previous)).toBe(7);
  });

  it("menyebut seberapa sering dan kapan berikutnya", () => {
    expect(frequencyLine("monthly", 5)).toBe("Tiap tanggal 5");
    expect(frequencyLine("monthly", 31)).toBe("Tiap akhir bulan");
    expect(frequencyLine("weekly", 1)).toBe("Tiap Senin");
    expect(recurringLine({ frequency: "monthly", anchorDay: 5, nextDate: "2027-01-05", paused: false })).toBe(
      "Tiap tanggal 5 · berikutnya 5 Januari",
    );
    expect(recurringLine({ frequency: "weekly", anchorDay: 1, nextDate: "2027-01-04", paused: true })).toBe(
      "Tiap Senin · sedang berhenti",
    );
  });

  it("mulai hari ini atau nanti, dan selesai tidak sebelum mulai", () => {
    expect(isAllowedNextDate("2026-12-21", "2026-12-21")).toBe(true);
    expect(isAllowedNextDate("2026-12-20", "2026-12-21")).toBe(false);

    const base = {
      type: "expense",
      amount: 1000,
      category: "tagihan",
      frequency: "monthly",
      nextDate: "2026-12-21",
    } as const;
    expect(recurringSchema.safeParse(base).data).toMatchObject({ note: null, walletId: null, endsOn: null });
    expect(recurringSchema.safeParse({ ...base, endsOn: "2026-12-20" }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, category: "gaji" }).success).toBe(false);
    expect(recurringSchema.safeParse({ ...base, walletId: "bukan-id" }).success).toBe(false);
  });
});

describe("pesan galat dari database", () => {
  it("menerjemahkan kode yang dikenal dan menandai yang tidak dikenal", () => {
    expect(moneyFailure({ message: "money_limit_reached" }).known).toBe(true);
    expect(moneyFailure({ message: 'duplicate key value violates unique constraint "wallets_active_name"' }).message).toBe(
      "Sudah ada dompet dengan nama itu.",
    );
    expect(moneyFailure({ message: "connection refused" }).known).toBe(false);
    expect(moneyFailure(null).known).toBe(false);
  });
});

describe("toolFacts (kartu di layar Uang)", () => {
  const empty = { wallets: [], savings: [], recurring: [], budgets: [], isPremium: true };

  it("says what each tool does while it is unused", () => {
    expect(toolFacts(empty)).toEqual({
      wallets: "Pisahkan tunai, bank, dan e-wallet",
      savings: "Sisihkan uang untuk yang kamu incar",
      recurring: "Kos, gaji, dan langganan tercatat sendiri",
      categories: "Atur budget tiap kategori",
    });
    expect(toolFacts({ ...empty, isPremium: false }).categories).toBe("Lihat pengeluaran per kategori");
  });

  it("shows the number that matters once a tool is in use", () => {
    const facts = toolFacts({
      wallets: [250_000, -50_000],
      savings: [{ name: "Laptop", saved: 500_000, target: 2_000_000 }],
      recurring: [{ title: "Kos", nextDate: "2027-01-05" }],
      budgets: [
        { spent: 100, budget: 200 },
        { spent: 300, budget: 200 },
      ],
      isPremium: true,
    });

    expect(facts.wallets).toBe("Rp 200.000 di 2 dompet");
    expect(facts.savings).toBe("Laptop, 25%");
    expect(facts.recurring).toBe("Kos, 5 Januari");
    expect(facts.categories).toBe("1 kategori lewat budget");
  });

  it("adds up several savings goals and stays plain when no budget is passed", () => {
    const facts = toolFacts({
      ...empty,
      savings: [
        { name: "Laptop", saved: 500_000, target: 2_000_000 },
        { name: "Mudik", saved: 250_000, target: 1_000_000 },
      ],
      budgets: [{ spent: 200, budget: 200 }],
    });

    expect(facts.savings).toBe("Rp 750.000 terkumpul di 2 target");
    expect(facts.categories).toBe("1 budget, belum ada yang lewat");
  });
});
