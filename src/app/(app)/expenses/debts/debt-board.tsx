"use client";

import { ArrowRightLeft, ChevronDown, ChevronUp, Plus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { BinderSheet, SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Card, IconBadge } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { formatRupiah } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WalletOption } from "../tool-fields";
import { DebtCreateForm } from "./debt-forms";

export type DebtListRow = { id: string; personName: string; line: string; amount: number };

function DebtRow({ row, strong }: { row: DebtListRow; strong: boolean }) {
  return (
    <li className="border-b border-rule">
      <Link
        href={`/expenses/debts/${row.id}`}
        className="flex min-h-14 items-center gap-3 py-2 text-text transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-base", strong && "font-semibold")}>{row.personName}</span>
          <span className="block truncate text-sm text-text-muted">{row.line}</span>
        </span>
        <span className="shrink-0 text-base tabular-nums">{formatRupiah(row.amount)}</span>
      </Link>
    </li>
  );
}

/**
 * Below the summary of Hutang & piutang (DESIGN.md §18.2): the one primary
 * button and the open debts on a binder sheet, each way under its own head, with
 * the settled ones folded away. With nothing recorded yet it is the empty card.
 * `canCreate` is false for a free account, whose old debts stay listed (SUB-3).
 */
export function DebtBoard({
  canCreate,
  today,
  wallets,
  lent,
  borrowed,
  settled,
}: {
  canCreate: boolean;
  today: string;
  wallets: WalletOption[];
  lent: DebtListRow[];
  borrowed: DebtListRow[];
  settled: DebtListRow[];
}) {
  const [creating, setCreating] = useState(false);
  const [showSettled, setShowSettled] = useState(false);
  const settledId = useId();
  const isEmpty = lent.length === 0 && borrowed.length === 0 && settled.length === 0;
  const sections = [
    { key: "lent", title: "Orang pinjam ke kamu", rows: lent },
    { key: "borrowed", title: "Kamu pinjam ke orang", rows: borrowed },
  ].filter((section) => section.rows.length > 0);

  const sheet = (
    <Sheet open={creating} onClose={() => setCreating(false)} title="Catat hutang">
      <DebtCreateForm today={today} wallets={wallets} onDone={() => setCreating(false)} />
    </Sheet>
  );

  if (isEmpty) {
    return (
      <>
        <Card as="div" className="mt-6 flex flex-col items-center py-10 text-center">
          <IconBadge icon={ArrowRightLeft} size="lg" />
          <h2 className="mt-4 text-base font-bold text-text">Belum ada hutang atau piutang</h2>
          <p className="mt-1 mb-5 max-w-sm text-base text-text-muted">
            Catat uang yang dipinjam orang darimu, atau yang kamu pinjam. Cicilannya ikut dihitung ke sisa uangmu.
          </p>
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
            Catat hutang
          </Button>
        </Card>
        {sheet}
      </>
    );
  }

  return (
    <>
      {canCreate ? (
        <Button onClick={() => setCreating(true)} className="mt-2 w-full">
          <Plus aria-hidden="true" size={20} strokeWidth={2.2} />
          Catat hutang
        </Button>
      ) : null}

      <BinderSheet as="div" className="mt-6">
        {sections.map((section, index) => (
          <section key={section.key} aria-label={section.title} className={index > 0 ? "mt-[22px]" : undefined}>
            <SectionHead title={section.title} aside={section.rows.length} />
            <ul>
              {section.rows.map((row) => (
                <DebtRow key={row.id} row={row} strong />
              ))}
            </ul>
          </section>
        ))}

        {settled.length > 0 ? (
          <div className={sections.length > 0 ? "mt-2" : undefined}>
            <Button
              variant="link"
              aria-expanded={showSettled}
              aria-controls={settledId}
              onClick={() => setShowSettled((open) => !open)}
              className="gap-2 text-sm font-semibold text-primary"
            >
              {showSettled ? (
                <ChevronUp aria-hidden="true" size={18} strokeWidth={2} />
              ) : (
                <ChevronDown aria-hidden="true" size={18} strokeWidth={2} />
              )}
              {showSettled ? "Sembunyikan yang lunas" : `Sudah lunas (${settled.length})`}
            </Button>
            <ul id={settledId} hidden={!showSettled} aria-label="Sudah lunas" className="[&>li:last-child]:border-b-0">
              {settled.map((row) => (
                <DebtRow key={row.id} row={row} strong={false} />
              ))}
            </ul>
          </div>
        ) : null}
      </BinderSheet>

      {sheet}
    </>
  );
}
