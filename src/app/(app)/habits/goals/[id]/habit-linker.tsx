"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SectionHead, Tally } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { callAction } from "@/lib/call-action";
import type { HabitView } from "@/lib/habits";
import { streakLength } from "@/lib/streak";
import { linkHabits } from "../actions";

/**
 * "Kebiasaan pendukung" (GOAL-8, DESIGN.md §17.2): the habits that back this
 * goal, and a sheet to choose them. Only a link; checking habits still happens
 * on the Kebiasaan screen, and nothing here moves the percent or the score.
 */
export function HabitLinker({ goalId, habits, today }: { goalId: string; habits: HabitView[]; today: string }) {
  const router = useRouter();
  const linked = habits.filter((habit) => habit.goalId === goalId);
  const [open, setOpen] = useState(false);

  return (
    <>
      <SectionHead id="habits-heading" title="Kebiasaan pendukung" aside={`${linked.length} kebiasaan`} />
      {linked.length > 0 ? (
        <ul>
          {linked.map((habit) => {
            const streak = streakLength(habit.doneDates, today);

            return (
              <li key={habit.id} className="flex min-h-14 items-center gap-3 border-b border-rule py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-base text-text">{habit.name}</span>
                  {habit.identity ? (
                    <span className="font-serif text-sm text-text-muted italic">{habit.identity}</span>
                  ) : null}
                </span>
                {streak > 0 ? (
                  <span className="inline-flex shrink-0 items-center gap-2 text-sm text-text-muted tabular-nums">
                    <Tally count={streak} />
                    <span>
                      {streak} hari<span className="sr-only"> beruntun</span>
                    </span>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {habits.length > 0 ? (
        <Button variant="link" onClick={() => setOpen(true)} className="mt-1 gap-2 text-sm font-semibold text-primary">
          <Plus aria-hidden="true" size={18} strokeWidth={1.8} />
          Kaitkan kebiasaan
        </Button>
      ) : (
        <p className="py-3 text-sm text-text-muted">Belum ada kebiasaan aktif untuk dikaitkan.</p>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Kaitkan kebiasaan">
        {open ? (
          <LinkForm
            goalId={goalId}
            habits={habits}
            initial={linked.map((habit) => habit.id)}
            onDone={() => {
              setOpen(false);
              router.refresh();
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function LinkForm({
  goalId,
  habits,
  initial,
  onDone,
}: {
  goalId: string;
  habits: HabitView[];
  initial: string[];
  onDone: () => void;
}) {
  const [chosen, setChosen] = useState(new Set(initial));
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);

  const flip = (id: string, on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);

      if (on) {
        next.add(id);
      } else {
        next.delete(id);
      }

      return next;
    });

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => linkHabits({ goalId, habitIds: [...chosen] }));
    setPending(false);

    if (result.ok) {
      onDone();
      return;
    }

    setMessage(result.message);
  }

  return (
    <form onSubmit={(event) => void save(event)} className="mt-4 flex flex-col gap-4">
      <fieldset>
        <legend className="sr-only">Kebiasaan yang mendukung tujuan ini</legend>
        <ul>
          {habits.map((habit) => (
            <li key={habit.id} className="border-b border-rule">
              <label className="flex min-h-14 cursor-pointer items-center gap-3.5 py-2">
                <input
                  type="checkbox"
                  checked={chosen.has(habit.id)}
                  onChange={(event) => flip(habit.id, event.target.checked)}
                  className="size-[22px] shrink-0 cursor-pointer accent-primary"
                />
                <span className="min-w-0 flex-1 text-base text-text">{habit.name}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <p role="status" className="min-h-5 text-sm text-text-muted">
        {message}
      </p>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}
