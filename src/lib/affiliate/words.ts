import { payableAt, type CommissionRow } from "@/lib/affiliate/commission";
import { formatShortDayMonth, toDateKey } from "@/lib/dates";

/** The short sentences of the Afiliasi screen (DESIGN.md §23). Pure, so the wording is tested. */

/** "9 mendaftar, 4 premium", the aside of "Komisimu". */
export function referralCounts(signedUp: number, premium: number): string {
  return `${signedUp} mendaftar, ${premium} premium`;
}

/** "Paket 6 bulan", the title of one commission row. */
export function packageLabel(months: number): string {
  return `Paket ${months} bulan`;
}

/** "18 Des, bisa dicairkan 1 Jan" and its siblings, the detail of one commission row, in the user's calendar. */
export function commissionDetail(row: CommissionRow, now: Date, timeZone: string): string {
  const earned = formatShortDayMonth(toDateKey(new Date(row.createdAt), timeZone));

  switch (row.status) {
    case "earned": {
      const from = payableAt(row.createdAt);
      return from <= now
        ? `${earned}, bisa dicairkan`
        : `${earned}, bisa dicairkan ${formatShortDayMonth(toDateKey(from, timeZone))}`;
    }
    case "requested":
      return `${earned}, sedang diproses`;
    case "paid":
      return `${earned}, sudah dibayar`;
    case "void":
      return `${earned}, dibatalkan`;
  }
}

/** "4 pembayaran", the aside of "Komisi terbaru". */
export function paymentCount(count: number): string {
  return `${count} pembayaran`;
}
