"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { formatRupiah } from "@/lib/format";
import { ConfirmDelete, Status, useToolAction } from "../../tool-fields";
import { deleteSavingsGoal, deleteSavingsMove, setSavingsGoalArchived } from "../actions";
import { GoalForm, MoveForm, type EditableGoal } from "../savings-forms";

type MoveRow = { id: string; line: string; amount: number };
type Open = { kind: "in" | "out" | "edit" } | { kind: "move"; move: MoveRow };

const TITLES = { in: "Sisihkan uang", out: "Ambil uang", edit: "Ubah target", move: "Riwayat tabungan" } as const;

/** The working part of one goal's page (DESIGN.md §24.3): put in, take out, the history, change, archive, delete. */
export function GoalActions({
  goal,
  archived,
  saved,
  today,
  moves,
}: {
  goal: EditableGoal;
  archived: boolean;
  saved: number;
  today: string;
  moves: MoveRow[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const archiving = useToolAction(() => undefined);
  const deleting = useToolAction(() => router.push("/expenses/savings"));

  return (
    <>
      {archived ? null : (
        <div className="mt-6 flex flex-col gap-3">
          <Button onClick={() => setOpen({ kind: "in" })} className="w-full">
            Sisihkan uang
          </Button>
          {saved > 0 ? (
            <Button variant="secondary" onClick={() => setOpen({ kind: "out" })} className="w-full">
              Ambil uang
            </Button>
          ) : null}
        </div>
      )}

      <section aria-label="Riwayat" className="mt-8">
        <SectionHead title="Riwayat" />
        {moves.length === 0 ? (
          <p className="py-4 text-base text-text-muted">Belum ada uang yang disisihkan.</p>
        ) : (
          <ul>
            {moves.map((move) => (
              <li key={move.id} className="border-b border-rule">
                <button
                  type="button"
                  onClick={() => setOpen({ kind: "move", move })}
                  className="flex min-h-14 w-full items-center gap-3 py-2 text-left text-base text-text transition-colors duration-200 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block">{move.amount > 0 ? "Disisihkan" : "Diambil"}</span>
                    <span className="block text-sm text-text-muted">{move.line}</span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {move.amount > 0 ? "+" : "−"}
                    {formatRupiah(Math.abs(move.amount))}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-6 flex flex-col gap-2">
        {archived ? null : (
          <Button variant="secondary" onClick={() => setOpen({ kind: "edit" })} className="w-full">
            Ubah target
          </Button>
        )}
        <Button
          variant="link"
          disabled={archiving.pending}
          onClick={() => void archiving.run(() => setSavingsGoalArchived({ id: goal.id, archived: !archived }))}
          className="self-center"
        >
          {archived ? "Lanjutkan target ini" : "Arsipkan target"}
        </Button>
        <ConfirmDelete
          label="Hapus target"
          question={`Hapus ${goal.name} beserta riwayatnya? Catatan uangmu tidak ikut berubah.`}
          pending={deleting.pending}
          onConfirm={() => void deleting.run(() => deleteSavingsGoal(goal.id))}
        />
        <Status message={archiving.message ?? deleting.message} />
      </div>

      <Sheet open={open !== null} onClose={close} title={open ? TITLES[open.kind] : ""}>
        {open?.kind === "edit" ? (
          <GoalForm goal={goal} today={today} onDone={close} />
        ) : open?.kind === "move" ? (
          <MoveDetail move={open.move} onDone={close} />
        ) : open ? (
          <MoveForm goalId={goal.id} direction={open.kind} saved={saved} today={today} onDone={close} />
        ) : null}
      </Sheet>
    </>
  );
}

function MoveDetail({ move, onDone }: { move: MoveRow; onDone: () => void }) {
  const { pending, message, run } = useToolAction(onDone);

  return (
    <div className="mt-4 flex flex-col gap-4">
      <p className="text-base text-text">
        {formatRupiah(Math.abs(move.amount))} {move.amount > 0 ? "disisihkan" : "diambil"}, {move.line}.
      </p>
      <Status message={message} />
      <ConfirmDelete
        label="Hapus dari riwayat"
        question="Hapus ini dari riwayat? Jumlah yang terkumpul ikut berubah."
        pending={pending}
        onConfirm={() => void run(() => deleteSavingsMove(move.id))}
      />
    </div>
  );
}
