"use client";

import { ListChecks, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CrisisView } from "@/components/crisis-view";
import { LinedTextarea } from "@/components/lined-textarea";
import { SectionHead } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { callAction } from "@/lib/call-action";
import {
  GOAL_TITLE_MAX,
  GOAL_WHY_MAX,
  parseStepCount,
  STEP_COUNT_MAX,
  STEP_COUNT_MIN,
  STEP_TITLE_MAX,
  STEPS_MAX,
  withoutEmptySteps,
} from "@/lib/goals/rules";
import { draftSteps, saveGoal } from "./actions";

export type StepDraft = { key: number; id: string | null; title: string; count: string };

export type GoalFormValues = {
  id: string;
  title: string;
  why: string;
  /** "2027-06" or "". */
  targetMonth: string;
  /** The year it is a resolution for, or null for a plain goal (GOAL-12). */
  resolutionYear: number | null;
  steps: { id: string; title: string; targetCount: number | null }[];
};

/**
 * Tujuan baru and Ubah tujuan (PRD.md GOAL-2, DESIGN.md §17.3). What the user
 * writes about the goal sits on ruled paper like every other piece of their
 * own writing; the steps are plain rows with a count column. Checked here for a
 * quick answer and again by the server, which is what refuses. A step whose
 * text is emptied is removed on saving. "Jadikan resolusi" (GOAL-12, DESIGN.md
 * §17.6) shows the year the server will use: the goal's own year once it is a
 * resolution, otherwise the year offered from the user's local day.
 */
export function GoalForm({
  goal,
  minMonth,
  resolutionYear,
}: {
  goal?: GoalFormValues;
  minMonth: string;
  /** The year a new resolution is for, from the user's local day. */
  resolutionYear: number;
}) {
  const router = useRouter();
  // Keys for rows added later; the first rows take 0 to 9 from their place.
  const nextKey = useRef(STEPS_MAX);
  const newKey = () => (nextKey.current += 1);

  const [title, setTitle] = useState(goal?.title ?? "");
  const [why, setWhy] = useState(goal?.why ?? "");
  const [targetMonth, setTargetMonth] = useState(goal?.targetMonth ?? "");
  const [resolution, setResolution] = useState(goal ? goal.resolutionYear !== null : false);
  const year = goal?.resolutionYear ?? resolutionYear;
  const [steps, setSteps] = useState<StepDraft[]>(() =>
    goal && goal.steps.length > 0
      ? goal.steps.map((step, index) => ({
          key: index,
          id: step.id,
          title: step.title,
          count: step.targetCount === null ? "" : String(step.targetCount),
        }))
      : [{ key: 0, id: null, title: "", count: "" }],
  );
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [draft, setDraft] = useState<
    { state: "idle" } | { state: "running" } | { state: "done" } | { state: "failed"; message: string } | { state: "crisis"; language: "id" | "en" }
  >({ state: "idle" });

  const noStepWritten = steps.every((step) => step.title.trim() === "");

  async function suggestSteps() {
    if (title.trim() === "") {
      setDraft({ state: "failed", message: "Tulis tujuanmu dulu, lalu langkahnya bisa disusun." });
      return;
    }

    setDraft({ state: "running" });
    const result = await callAction(() => draftSteps({ title, why }));

    if (result.ok) {
      setSteps(
        result.steps.map((step) => ({
          key: newKey(),
          id: null,
          title: step.title,
          count: step.targetCount === null ? "" : String(step.targetCount),
        })),
      );
      setDraft({ state: "done" });
      return;
    }

    setDraft("crisis" in result ? { state: "crisis", language: result.crisis } : { state: "failed", message: result.message });
  }

  if (draft.state === "crisis") {
    return <CrisisView language={draft.language} onKeepWriting={() => setDraft({ state: "idle" })} />;
  }

  const updateStep = (key: number, change: Partial<StepDraft>) =>
    setSteps((current) => current.map((step) => (step.key === key ? { ...step, ...change } : step)));

  const addStep = () => {
    if (steps.length < STEPS_MAX) {
      setSteps((current) => [...current, { key: newKey(), id: null, title: "", count: "" }]);
    }
  };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (title.trim() === "") {
      setMessage("Tulis tujuanmu dulu.");
      return;
    }

    const filled = withoutEmptySteps(steps);

    if (filled.length === 0) {
      setMessage("Tulis minimal satu langkah.");
      return;
    }

    const counted: { id: string | null; title: string; targetCount: number | null }[] = [];

    for (const step of filled) {
      const count = parseStepCount(step.count);

      if (count === "invalid" || (count !== null && (count < STEP_COUNT_MIN || count > STEP_COUNT_MAX))) {
        setMessage(
          `Hitungan "${step.title.trim()}" harus angka ${STEP_COUNT_MIN} sampai ${STEP_COUNT_MAX}. Untuk langkah sekali jadi, kosongkan saja.`,
        );
        return;
      }

      counted.push({ id: step.id, title: step.title, targetCount: count });
    }

    setPending(true);
    setMessage(undefined);

    const result = await callAction(() =>
      saveGoal({ id: goal?.id ?? null, title, why, targetMonth: resolution ? "" : targetMonth, resolution, steps: counted }),
    );

    if (!result.ok) {
      setPending(false);
      setMessage(result.message);
      return;
    }

    router.push(`/habits/goals/${"id" in result ? result.id : goal?.id}`);
  }

  return (
    <Card as="div" className="mt-6">
      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <label htmlFor="goal-title" className="text-sm font-semibold text-text">
            Tujuanmu
          </label>
          <LinedTextarea
            id="goal-title"
            value={title}
            onChange={(value) => setTitle(value.replace(/\n/g, " ").slice(0, GOAL_TITLE_MAX))}
            rows={2}
            placeholder="Misalnya: jadi UI designer di startup"
          />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="goal-why" className="text-sm font-semibold text-text">
            Kenapa ini penting buatmu?
          </label>
          <LinedTextarea
            id="goal-why"
            value={why}
            onChange={(value) => setWhy(value.slice(0, GOAL_WHY_MAX))}
            rows={2}
            placeholder="Boleh dikosongkan."
          />
        </div>

        <div className="flex flex-col gap-3">
          <label className="flex min-h-14 cursor-pointer items-center gap-3.5 border-b border-rule py-2">
            <input
              type="checkbox"
              checked={resolution}
              onChange={(event) => setResolution(event.target.checked)}
              className="size-[22px] shrink-0 cursor-pointer accent-primary"
            />
            <span className="min-w-0 flex-1 text-base text-text">Jadikan resolusi {year}</span>
          </label>

          {resolution ? (
            <p className="text-sm text-text-muted">Target Desember {year}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <label htmlFor="goal-target" className="text-sm font-semibold text-text">
                Target waktu <span className="font-normal text-text-muted">(boleh kosong)</span>
              </label>
              <Input
                id="goal-target"
                type="month"
                min={minMonth}
                value={targetMonth}
                onChange={(event) => setTargetMonth(event.target.value)}
                className="sm:max-w-60"
              />
            </div>
          )}
        </div>

        <fieldset>
          <legend className="sr-only">Langkah ke sana</legend>
          <SectionHead as="h3" title="Langkah ke sana" aside="Hitungan" />
          {draft.state === "done" ? (
            <p className="mt-3 mb-1 rounded-xl bg-surface-muted px-3.5 py-3 text-sm text-text">
              Disusun AI dari tujuan dan alasanmu. Ubah, hapus, atau tambah sendiri.
            </p>
          ) : null}
          <ol>
            {steps.map((step, index) => (
              <li key={step.key} className="flex items-center gap-2 border-b border-rule py-1.5">
                <label htmlFor={`step-${step.key}`} className="sr-only">
                  Langkah {index + 1}
                </label>
                <textarea
                  id={`step-${step.key}`}
                  value={step.title}
                  onChange={(event) =>
                    updateStep(step.key, { title: event.target.value.replace(/\n/g, " ").slice(0, STEP_TITLE_MAX) })
                  }
                  rows={1}
                  placeholder={index === 0 ? "Contoh: kirim 20 lamaran" : undefined}
                  className="min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base leading-snug text-text [field-sizing:content] placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                />
                <label htmlFor={`step-count-${step.key}`} className="sr-only">
                  Hitungan langkah {index + 1}
                </label>
                <input
                  id={`step-count-${step.key}`}
                  value={step.count}
                  onChange={(event) => updateStep(step.key, { count: event.target.value.replace(/[^\d]/g, "").slice(0, 3) })}
                  inputMode="numeric"
                  placeholder="–"
                  className="h-11 w-16 shrink-0 rounded-xl border border-control bg-surface text-center text-base text-text tabular-nums placeholder:text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                />
              </li>
            ))}
          </ol>
          {steps.length < STEPS_MAX ? (
            <Button type="button" variant="link" onClick={addStep} className="mt-1 gap-2 text-sm font-semibold text-primary">
              <Plus aria-hidden="true" size={18} strokeWidth={1.8} />
              Tambah langkah
            </Button>
          ) : null}

          {noStepWritten && draft.state !== "done" ? (
            <div className="mt-3">
              <Button
                type="button"
                variant="soft"
                onClick={() => void suggestSteps()}
                disabled={draft.state === "running"}
                className="w-full gap-2"
              >
                <ListChecks aria-hidden="true" size={18} strokeWidth={1.8} />
                {draft.state === "running" ? "Menyusun…" : "Bantu susun langkahnya"}
              </Button>
              <p role="status" className="mt-2 min-h-5 text-sm text-text-muted">
                {draft.state === "running"
                  ? "Sedang menyusun langkah dari tujuanmu…"
                  : draft.state === "failed"
                    ? draft.message
                    : null}
              </p>
            </div>
          ) : null}
        </fieldset>

        {message ? (
          <p role="alert" className="text-base text-text">
            {message}
          </p>
        ) : null}

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Menyimpan…" : goal ? "Simpan" : "Simpan tujuan"}
        </Button>
      </form>
    </Card>
  );
}
