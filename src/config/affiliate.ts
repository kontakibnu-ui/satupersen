/**
 * The numbers of the affiliate programme (PRD.md AFF). One file, so a rate or a
 * rule changes in one place and every screen and server check follows.
 *
 * Decided by the user: 20% of every premium payment of an invited account,
 * renewals included (2026-12-18); a payout from Rp 50.000, and a commission
 * waits 14 days before it can be paid out, so a refund can still cancel it
 * (2026-12-19).
 */
export const AFFILIATE = {
  /** Percent of the package price, rounded down to whole rupiah (AFF-3). */
  commissionPercent: 20,
  /** The least that can be asked for in one payout, in rupiah (AFF-5). */
  minimumPayout: 50_000,
  /** Days a commission waits after the payment before it can be paid out (AFF-5). */
  holdDays: 14,
  /** The cookie that remembers who sent a visitor, and for how long (AFF-2). */
  cookieName: "ref",
  cookieDays: 30,
} as const;
