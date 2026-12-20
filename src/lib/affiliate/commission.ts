import { AFFILIATE } from "@/config/affiliate";
import { PREMIUM_PACKAGES } from "@/config/plans";

/**
 * Commission amounts and balances (PRD.md AFF-3 to AFF-5). Pure, so the money
 * rules are tested without a database. Amounts are whole rupiah.
 */

export type CommissionStatus = "earned" | "requested" | "paid" | "void";

export type CommissionRow = {
  status: CommissionStatus;
  amount: number;
  /** When the payment that made it was recorded, as stored (ISO). */
  createdAt: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** 20% of a price, rounded down to a whole rupiah, computed on the server only (AFF-3). */
export function commissionFor(baseAmount: number): number {
  if (!Number.isInteger(baseAmount) || baseAmount <= 0) {
    throw new Error("A commission needs a whole, positive price");
  }

  return Math.floor((baseAmount * AFFILIATE.commissionPercent) / 100);
}

/** The price of a package from src/config/plans.ts, never from the client or the payment provider. */
export function packagePrice(months: number): number {
  const found = PREMIUM_PACKAGES.find((item) => item.months === months);

  if (!found) {
    throw new Error("Unknown premium package");
  }

  return found.price;
}

/**
 * The moment a commission may be paid out (AFF-5): the hold counted in whole
 * days from the payment, the same rule `request_affiliate_payout` applies.
 */
export function payableAt(createdAt: string): Date {
  return new Date(Date.parse(createdAt) + AFFILIATE.holdDays * DAY_MS);
}

export type Balance = {
  /** Past the hold, not asked for yet. */
  available: number;
  /** Still inside the hold. */
  waiting: number;
  /** Asked for, not paid yet. */
  requested: number;
  paid: number;
};

export function balanceOf(rows: readonly CommissionRow[], now: Date): Balance {
  const balance: Balance = { available: 0, waiting: 0, requested: 0, paid: 0 };

  for (const row of rows) {
    if (row.status === "earned") {
      balance[payableAt(row.createdAt) <= now ? "available" : "waiting"] += row.amount;
    } else if (row.status === "requested" || row.status === "paid") {
      balance[row.status] += row.amount;
    }
  }

  return balance;
}

export function canRequestPayout(balance: Balance): boolean {
  return balance.available >= AFFILIATE.minimumPayout;
}
