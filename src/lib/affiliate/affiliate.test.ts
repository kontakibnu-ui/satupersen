import { describe, expect, it } from "vitest";
import { AFFILIATE } from "@/config/affiliate";
import { PREMIUM_PACKAGES } from "@/config/plans";
import { affiliateLink, CODE_ALPHABET, isAffiliateCode, makeAffiliateCode } from "@/lib/affiliate/code";
import {
  balanceOf,
  canRequestPayout,
  commissionFor,
  packagePrice,
  payableAt,
  type CommissionRow,
} from "@/lib/affiliate/commission";
import { commissionDetail, packageLabel, paymentCount, referralCounts } from "@/lib/affiliate/words";

describe("kode afiliasi (AFF-1, AFF-2)", () => {
  it("8 karakter dari alfabet tanpa karakter yang mirip", () => {
    expect(CODE_ALPHABET).not.toMatch(/[01ilo]/);
    expect(new Set(CODE_ALPHABET).size).toBe(CODE_ALPHABET.length);

    let seed = 0;
    const code = makeAffiliateCode((n) => (seed += 7) % n);
    expect(code).toHaveLength(8);
    expect(isAffiliateCode(code)).toBe(true);
  });

  it("setiap huruf alfabet bisa muncul dan lolos pemeriksaan", () => {
    for (let index = 0; index < CODE_ALPHABET.length; index += 1) {
      expect(isAffiliateCode(makeAffiliateCode(() => index))).toBe(true);
    }
  });

  it.each([
    ["terlalu pendek", "abcd234"],
    ["terlalu panjang", "abcd23456"],
    ["huruf besar", "ABCD2345"],
    ["angka nol", "abcd2340"],
    ["huruf o", "abcdo345"],
    ["huruf l", "abcdl345"],
    ["angka satu", "abcd1345"],
    ["huruf i", "abcdi345"],
    ["tanda lain", "abc-2345"],
    ["skrip", "<script>"],
    ["bukan teks", 12345678],
  ])("menolak %s", (_label, value) => {
    expect(isAffiliateCode(value)).toBe(false);
  });

  it("tautan ke halaman depan dengan kodenya", () => {
    expect(affiliateLink("https://satupersen.example/", "abcd2345")).toBe("https://satupersen.example/?ref=abcd2345");
    expect(affiliateLink("https://satupersen.example", "abcd2345")).toBe("https://satupersen.example/?ref=abcd2345");
  });
});

describe("komisi (AFF-3)", () => {
  it("20% dari harga paket, dibulatkan ke bawah", () => {
    expect(AFFILIATE.commissionPercent).toBe(20);
    expect(commissionFor(29_000)).toBe(5_800);
    expect(commissionFor(129_000)).toBe(25_800);
    expect(commissionFor(29_999)).toBe(5_999);
    expect(commissionFor(4)).toBe(0);
  });

  it("harga diambil dari config paket", () => {
    for (const item of PREMIUM_PACKAGES) {
      expect(packagePrice(item.months)).toBe(item.price);
    }
    expect(() => packagePrice(2)).toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN])("menolak harga %s", (price) => {
    expect(() => commissionFor(price)).toThrow();
  });
});

describe("saldo dan pencairan (AFF-4, AFF-5)", () => {
  // 19 December 2026, 10:00 in Jakarta.
  const now = new Date("2026-12-19T03:00:00Z");
  const row = (status: CommissionRow["status"], amount: number, createdAt: string): CommissionRow => ({
    status,
    amount,
    createdAt,
  });

  it("ditahan 14 hari sejak pembayaran, lalu bisa dicairkan", () => {
    expect(payableAt("2026-12-05T03:00:00Z").toISOString()).toBe("2026-12-19T03:00:00.000Z");
    expect(balanceOf([row("earned", 5_800, "2026-12-05T03:00:00Z")], now).available).toBe(5_800);
    expect(balanceOf([row("earned", 5_800, "2026-12-05T03:00:01Z")], now).waiting).toBe(5_800);
  });

  it("empat keadaan dijumlah terpisah dan yang dibatalkan tidak dihitung", () => {
    expect(
      balanceOf(
        [
          row("earned", 25_800, "2026-11-01T03:00:00Z"),
          row("earned", 39_800, "2026-11-20T03:00:00Z"),
          row("earned", 5_800, "2026-12-18T03:00:00Z"),
          row("requested", 14_800, "2026-10-01T03:00:00Z"),
          row("paid", 5_800, "2026-09-01T03:00:00Z"),
          row("void", 25_800, "2026-11-02T03:00:00Z"),
        ],
        now,
      ),
    ).toEqual({ available: 65_600, waiting: 5_800, requested: 14_800, paid: 5_800 });
  });

  it("pencairan mulai Rp 50.000", () => {
    const balance = { waiting: 0, requested: 0, paid: 0 };
    expect(AFFILIATE.minimumPayout).toBe(50_000);
    expect(canRequestPayout({ ...balance, available: 49_999 })).toBe(false);
    expect(canRequestPayout({ ...balance, available: 50_000 })).toBe(true);
  });
});

describe("kalimat layar Afiliasi (DESIGN.md §23)", () => {
  const now = new Date("2026-12-19T03:00:00Z");
  const zone = "Asia/Jakarta";

  it("hitungan dan label", () => {
    expect(referralCounts(9, 4)).toBe("9 mendaftar, 4 premium");
    expect(packageLabel(6)).toBe("Paket 6 bulan");
    expect(paymentCount(4)).toBe("4 pembayaran");
  });

  it("keterangan tiap keadaan komisi, menurut kalender user", () => {
    const at = (status: CommissionRow["status"], createdAt: string) =>
      commissionDetail({ status, amount: 1, createdAt }, now, zone);

    expect(at("earned", "2026-12-18T03:00:00Z")).toBe("18 Des, bisa dicairkan 1 Jan");
    expect(at("earned", "2026-12-01T03:00:00Z")).toBe("1 Des, bisa dicairkan");
    expect(at("requested", "2026-12-01T03:00:00Z")).toBe("1 Des, sedang diproses");
    expect(at("paid", "2026-11-01T03:00:00Z")).toBe("1 Nov, sudah dibayar");
    expect(at("void", "2026-11-01T03:00:00Z")).toBe("1 Nov, dibatalkan");
    // 23:30 UTC on 17 December is already the 18th in Jakarta.
    expect(at("earned", "2026-12-17T23:30:00Z")).toBe("18 Des, bisa dicairkan 1 Jan");
  });
});
