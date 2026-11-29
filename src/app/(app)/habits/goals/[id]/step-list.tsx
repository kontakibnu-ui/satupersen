"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { ScribbleTick } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { callAction } from "@/lib/call-action";
import { formatDayMonth, toDateKey } from "@/lib/dates";
import { type GoalStep, isStepDone } from "@/lib/goals/progress";
import { setStepProgress } from "../actions";

/**
 * The steps of a goal (GOAL-7, DESIGN.md §17.2). A checked step is ticked in
 * place, like a habit. A counted step carries a short bar and its count, and
 * opens a sheet where the count is set. The page reloads after a change, so the
 * percent at the top always comes from the server.
 */
export function StepList({
  steps: initialSteps,
  raisedToday,
  editable,
  timeZone,
}: {
  steps: GoalStep[];
  /** Steps raised today by a marked suggestion. */
  raisedToday: string[];
  editable: boolean;
  /** The profile's zone, so "Selesai 3 November" is the user's own day. */
  timeZone: string;
}) {
  const [steps, setSteps] = useState(initialSteps);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<GoalStep | null>(null);
  const [message, setMessage] = useState<string | undefined>(undefined);

  const replace = (next: GoalStep) =>
    setSteps((current) => current.map((step) => (step.id === next.id ? next : step)));

  async function toggle(step: GoalStep, done: boolean) {
    setBusy(step.id);
    setMessage(undefined);
    const result = await callAction(() => setStepProgress({ stepId: step.id, done }));
    setBusy(null);

    if (result.ok) {
      replace(result.step);
      return;
    }

    setMessage(result.message);
  }

  return (
    <>
      <ul>
        {steps.map((step) => {
          const done = isStepDone(step);
          const counted = step.targetCount !== null;
          const sub = done
            ? step.doneAt
              ? `Selesai ${formatDayMonth(toDateKey(new Date(step.doneAt), timeZone))}`
              : "Selesai"
            : raisedToday.includes(step.id)
              ? "Naik hari ini"
              : null;

          const box = (
            <span className="relative inline-flex size-[26px] shrink-0">
              {counted || !editable ? (
                <span aria-hidden="true" className="absolute inset-0 rounded-md border-[1.5px] border-control" />
              ) : (
                <input
                  type="checkbox"
                  checked={done}
                  disabled={busy === step.id}
                  onChange={(event) => void toggle(step, event.target.checked)}
                  className="peer absolute inset-0 size-[26px] cursor-pointer appearance-none rounded-md border-[1.5px] border-control bg-transparent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-wait"
                />
              )}
              <ScribbleTick
                strokeWidth={2.6}
                className={`absolute -top-[9px] left-0 h-[30px] w-8 transition-opacity duration-150 ${done ? "opacity-100" : "opacity-0"}`}
              />
            </span>
          );

          const body = (
            <>
              {box}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-base text-text">{step.title}</span>
                {counted ? (
                  <span aria-hidden="true" className="mt-1.5 mb-1 block h-1.5 w-36 overflow-hidden rounded-full bg-surface-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: `${Math.min(100, Math.round((step.currentCount / (step.targetCount ?? 1)) * 100))}%` }}
                    />
                  </span>
                ) : null}
                {sub ? <span className="text-sm text-text-muted">{sub}</span> : null}
              </span>
              {counted ? (
                <span className="shrink-0 text-sm text-text-muted tabular-nums">
                  {step.currentCount} dari {step.targetCount}
                </span>
              ) : null}
            </>
          );

          return (
            <li key={step.id} className="border-b border-rule">
              {counted && editable ? (
                <button
                  type="button"
                  onClick={() => setEditing(step)}
                  className="flex min-h-14 w-full items-center gap-3.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {body}
                  <span className="sr-only">, ubah angkanya</span>
                </button>
              ) : counted || !editable ? (
                <div className="flex min-h-14 items-center gap-3.5 py-2">{body}</div>
              ) : (
                <label className="flex min-h-14 cursor-pointer items-center gap-3.5 py-2">{body}</label>
              )}
            </li>
          );
        })}
      </ul>
      <p role="status" className="min-h-5 pt-1 text-sm text-text-muted">
        {message}
      </p>

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Ubah langkah">
        {editing ? (
          <CountForm
            step={editing}
            onSaved={(next) => {
              replace(next);
              setEditing(null);
            }}
          />
        ) : null}
      </Sheet>
    </>
  );
}

function CountForm({ step, onSaved }: { step: GoalStep; onSaved: (step: GoalStep) => void }) {
  const target = step.targetCount ?? 0;
  const [count, setCount] = useState(step.currentCount);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => setStepProgress({ stepId: step.id, count }));
    setPending(false);

    if (result.ok) {
      onSaved(result.step);
      return;
    }

    setMessage(result.message);
  }

  return (
    <form onSubmit={(event) => void save(event)} className="mt-4 flex flex-col gap-5">
      <p className="text-base text-text">{step.title}</p>
      <div className="flex items-center justify-center gap-6">
        <button
          type="button"
          aria-label="Kurangi satu"
          disabled={count <= 0}
          onClick={() => setCount((value) => Math.max(0, value - 1))}
          className="flex size-11 items-center justify-center rounded-full border border-control text-text disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Minus aria-hidden="true" size={18} strokeWidth={2} />
        </button>
        <p className="min-w-20 text-center" aria-live="polite">
          <span className="block font-heading text-title font-bold text-primary tabular-nums">{count}</span>
          <span className="block text-sm text-text-muted">dari {target}</span>
        </p>
        <button
          type="button"
          aria-label="Tambah satu"
          disabled={count >= target}
          onClick={() => setCount((value) => Math.min(target, value + 1))}
          className="flex size-11 items-center justify-center rounded-full border border-control text-text disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Plus aria-hidden="true" size={18} strokeWidth={2} />
        </button>
      </div>
      <p role="status" className="min-h-5 text-sm text-text-muted">
        {message}
      </p>
      <Button type="submit" disabled={pending || count === step.currentCount} className="w-full">
        {pending ? "Menyimpan…" : "Simpan"}
      </Button>
    </form>
  );
}
