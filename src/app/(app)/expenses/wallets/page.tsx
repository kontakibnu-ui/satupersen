import type { Metadata } from "next";
import { limitReached, PLAN_LIMITS } from "@/config/plans";
import { formatShortDay } from "@/lib/dates";
import { loadTransfers, loadWallets } from "@/lib/money-tools-data";
import { LimitNote, loadToolPage, ToolHeader } from "../tool-page";
import { WalletBoard } from "./wallet-board";

export const metadata: Metadata = {
  title: "Dompet · MyProgres",
};

/** How many moves between wallets the screen lists. */
const TRANSFERS_SHOWN = 10;

/** Dompet (PRD.md EXP-12, DESIGN.md §24.2): what is in each place the user keeps money. */
export default async function WalletsPage() {
  const { supabase, userId, today, isPremium } = await loadToolPage();
  const [wallets, transfers] = await Promise.all([
    loadWallets(supabase, userId),
    loadTransfers(supabase, userId, TRANSFERS_SHOWN),
  ]);
  const active = wallets.filter((wallet) => !wallet.archived);
  const limit = PLAN_LIMITS[isPremium ? "premium" : "free"].activeWallets;
  const full = limitReached(limit, active.length);
  const nameOf = (id: string) => wallets.find((wallet) => wallet.id === id)?.name ?? "Dompet lain";

  return (
    <main className="py-6 md:py-10">
      <ToolHeader title="Dompet" />
      <WalletBoard
        today={today}
        canAdd={!full}
        wallets={active.map(({ id, name, balance }) => ({ id, name, balance }))}
        archived={wallets.filter((wallet) => wallet.archived).map(({ id, name, balance }) => ({ id, name, balance }))}
        transfers={transfers.map((transfer) => ({
          id: transfer.id,
          title: `${nameOf(transfer.from)} ke ${nameOf(transfer.to)}`,
          line: formatShortDay(transfer.date),
          amount: transfer.amount,
        }))}
        limitNote={full ? <LimitNote>Paket gratis sampai {limit} dompet.</LimitNote> : null}
      />
    </main>
  );
}
