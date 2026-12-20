"use client";

import { Ellipsis, Plus, Target } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { ScribbleTick, StickyNote } from "@/components/notebook";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { callAction } from "@/lib/call-action";
import {
  PLAN_TITLE_MAX,
  PLANS_PER_DAY,
  type PlanForOffers,
  planOffers,
  planProgressLine,
  planTitleSchema,
  type SummaryForOffers,
} from "@/lib/plans";
import type { PlanGoalChoice, PlanView } from "@/lib/plans-data";
import { addPlan, deletePlan, setPlanDone, takePlanOffer, updatePlan, type PlanActionResult } from "./plan-actions";

/**
 * Rencana hari ini (PRD.md PLAN, DESIGN.md §19): a sticky note at the top of Hari
 * Ini holding at most 3 plans, and under it what yesterday left over. The list is
 * always the one the server last answered with; a check is shown at once and put
 * back if the server refuses, with the failure written inside the note (§19.6).
 */

type Failure = { message: string; retry: (() => void) | null };

type Draft = { title: string; source: "manual" | "tip" } | null;

export function PlanSection({
  date,
  plans,
  setPlans,
  yesterday,
  yesterdaySummary,
  goalChoices,
  loadFailed,
}: {
  date: string;
  /** Kept by Hari Ini, so the line in the analysis follows every check (PLAN-5). */
  plans: PlanView[];
  setPlans: (plans: PlanView[]) => void;
  yesterday: PlanForOffers[];
  yesterdaySummary: SummaryForOffers | null;
  goalChoices: PlanGoalChoice[];
  /** The page could not read the plans; the note says so and offers a retry. */
  loadFailed: boolean;
}) {
  const router = useRouter();
  const headingId = useId();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(
    loadFailed ? { message: "Rencana belum tersimpan. Coba lagi.", retry: () => router.refresh() } : null,
  );
  const [adding, setAdding] = useState<Draft>(null);
  const [editing, setEditing] = useState<PlanView | null>(null);

  const offers = useMemo(
    () => planOffers(plans, yesterday, yesterdaySummary),
    [plans, yesterday, yesterdaySummary],
  );
  const progress = planProgressLine(plans);

  /**
   * Runs one action. `optimistic` is shown at once and dropped if the server
   * refuses. Returns whether the server accepted it, so a form knows to close.
   */
  async function run(
    action: () => Promise<PlanActionResult>,
    optimistic?: (current: PlanView[]) => PlanView[],
  ): Promise<boolean> {
    const before = plans;

    setBusy(true);
    setFailure(null);

    if (optimistic) {
      setPlans(optimistic(before));
    }

    const result = await callAction(action);

    setBusy(false);

    if (result.ok && "plans" in result) {
      setPlans(result.plans);
      return true;
    }

    setPlans(before);
    setFailure({
      message: result.ok ? "Rencana belum tersimpan. Coba lagi." : result.message,
      retry: "retryable" in result && result.retryable === false ? null : () => void run(action, optimistic),
    });

    return false;
  }

  function toggle(plan: PlanView) {
    if (busy) {
      return;
    }

    const done = plan.doneAt === null;

    void run(
      () => setPlanDone({ date, id: plan.id, done }),
      (current) =>
        current.map((item) => (item.id === plan.id ? { ...item, doneAt: done ? new Date().toISOString() : null } : item)),
    );
  }

  async function take(offer: (typeof offers)[number]) {
    if (busy) {
      return;
    }

    if (offer.kind === "carried") {
      await run(() => takePlanOffer({ date, planId: offer.planId }));
      return;
    }

    // A tip too long for a plan goes into the field to be shortened (PLAN-3).
    if (!offer.fits) {
      setAdding({ title: offer.title, source: "tip" });
      return;
    }

    await run(() => addPlan({ date, title: offer.title, source: "tip" }));
  }

  return (
    <div>
      <StickyNote as="section" aria-labelledby={headingId} className="lg:-rotate-[0.5deg] px-4 pt-4 pb-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={headingId} className="font-heading text-sm font-bold text-primary">
            Rencana hari ini
          </h2>
          {progress ? <p className="shrink-0 text-sm text-text-muted tabular-nums">{progress}</p> : null}
        </div>

        {plans.length === 0 ? (
          <p className="mt-2 font-serif text-lg italic text-text-muted">Belum ada rencana untuk hari ini.</p>
        ) : (
          <ul className="mt-1">
            {plans.map((plan) => (
              <li key={plan.id} className="flex items-stretch border-b border-rule-strong">
                <button
                  type="button"
                  aria-pressed={plan.doneAt !== null}
                  aria-disabled={busy}
                  onClick={() => toggle(plan)}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <span
                    aria-hidden="true"
                    className="flex size-6 shrink-0 items-center justify-center rounded-[6px] border-2 border-primary"
                  >
                    {plan.doneAt !== null ? <ScribbleTick strokeWidth={3.5} className="h-[16px] w-[18px]" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={`block font-serif text-lg italic break-words ${plan.doneAt !== null ? "text-text-muted" : "text-text"}`}
                    >
                      {plan.title}
                    </span>
                    {plan.goalLabel ? (
                      <span className="mt-0.5 flex items-center gap-1.5 text-sm text-text-muted">
                        <Target aria-hidden="true" size={14} strokeWidth={1.8} className="shrink-0" />
                        <span className="min-w-0 break-words">{plan.goalLabel}</span>
                      </span>
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Atur rencana: ${plan.title}`}
                  onClick={() => setEditing(plan)}
                  className="flex size-11 shrink-0 items-center justify-center self-center text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <Ellipsis aria-hidden="true" size={20} strokeWidth={2} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {failure ? (
          <p role="status" className="mt-2 text-sm text-text">
            {failure.message}{" "}
            {failure.retry ? (
              <Button variant="link" size="inline" onClick={failure.retry} className="font-semibold text-primary">
                Coba lagi
              </Button>
            ) : null}
          </p>
        ) : null}

        {adding ? (
          <AddForm
            key={`${adding.source}:${adding.title}`}
            initialTitle={adding.title}
            busy={busy}
            onCancel={() => setAdding(null)}
            onSubmit={async (title) => {
              const saved = await run(() => addPlan({ date, title, source: adding.source }));

              if (saved) {
                setAdding(null);
              }
            }}
          />
        ) : plans.length < PLANS_PER_DAY ? (
          <Button
            variant="link"
            onClick={() => setAdding({ title: "", source: "manual" })}
            className="min-h-12 gap-2 text-base font-semibold text-primary"
          >
            <Plus aria-hidden="true" size={18} strokeWidth={2} />
            Tambah rencana
          </Button>
        ) : null}
      </StickyNote>

      {offers.length > 0 ? (
        <ul className="mt-3.5">
          {offers.map((offer) => (
            <li
              key={offer.kind === "carried" ? offer.planId : "tip"}
              className="flex min-h-[60px] items-center gap-3 border-b border-rule py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm text-text-muted">
                  {offer.kind === "carried" ? "Belum sempat kemarin" : "Saran dari analisa kemarin"}
                </p>
                <p
                  className={
                    offer.kind === "tip"
                      ? "font-serif text-base italic text-primary break-words"
                      : "text-base text-text break-words"
                  }
                >
                  {offer.title}
                </p>
              </div>
              <Button
                variant="soft"
                aria-label={`Tambahkan ke rencana hari ini: ${offer.title}`}
                disabled={busy}
                onClick={() => void take(offer)}
                className="min-h-11 shrink-0 gap-1 px-4 text-sm"
              >
                <Plus aria-hidden="true" size={16} strokeWidth={2} />
                Tambahkan
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Ubah rencana">
        {editing ? (
          <EditForm
            plan={editing}
            choices={goalChoices}
            busy={busy}
            onSave={async (title, goalStepId) => {
              const saved = await run(() => updatePlan({ date, id: editing.id, title, goalStepId }));

              if (saved) {
                setEditing(null);
              }

              return saved;
            }}
            onDelete={async () => {
              const removed = await run(() => deletePlan({ date, id: editing.id }));

              if (removed) {
                setEditing(null);
              }
            }}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

/** The field inside the note (§19.3): one line, 120 characters, "Simpan" in the note. */
function AddForm({
  initialTitle,
  busy,
  onCancel,
  onSubmit,
}: {
  initialTitle: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const fieldId = useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const checked = planTitleSchema.safeParse(title);

    if (!checked.success) {
      setMessage(checked.error.issues[0]?.message);
      return;
    }

    setMessage(undefined);
    await onSubmit(checked.data);
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-3 flex flex-col gap-3">
      <label htmlFor={fieldId} className="text-sm font-semibold text-text">
        Tulis rencana
      </label>
      <Input
        id={fieldId}
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        maxLength={PLAN_TITLE_MAX}
        autoComplete="off"
        aria-describedby={message ? `${fieldId}-message` : undefined}
        className="bg-surface font-serif italic"
      />
      {message ? (
        <p id={`${fieldId}-message`} role="status" className="text-sm text-text">
          {message}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <Button type="submit" disabled={busy} className="min-h-12">
          Simpan
        </Button>
        <Button type="button" variant="link" onClick={onCancel} className="min-w-11 text-sm font-semibold">
          Batal
        </Button>
      </div>
    </form>
  );
}

/** "Ubah rencana" (§19.5): the title, the goal step it belongs to, and delete. */
function EditForm({
  plan,
  choices,
  busy,
  onSave,
  onDelete,
}: {
  plan: PlanView;
  choices: PlanGoalChoice[];
  busy: boolean;
  onSave: (title: string, goalStepId: string | null) => Promise<boolean>;
  onDelete: () => Promise<void>;
}) {
  const [title, setTitle] = useState(plan.title);
  const [stepId, setStepId] = useState<string | null>(plan.goalStepId);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const fieldId = useId();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const checked = planTitleSchema.safeParse(title);

    if (!checked.success) {
      setMessage(checked.error.issues[0]?.message);
      return;
    }

    setMessage(undefined);

    if (!(await onSave(checked.data, stepId))) {
      setMessage("Rencana belum tersimpan. Coba lagi.");
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-4 flex flex-col gap-[18px]">
      <label htmlFor={fieldId} className="block text-sm font-semibold text-text">
        Rencana
        <Input
          id={fieldId}
          data-autofocus
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={PLAN_TITLE_MAX}
          autoComplete="off"
          className="mt-1.5 font-serif font-normal italic"
        />
      </label>

      {choices.length > 0 ? (
        <fieldset className="flex flex-col">
          <legend className="text-sm font-semibold text-text">Bagian dari tujuan</legend>
          <GoalRadio label="Tidak terkait" checked={stepId === null} onSelect={() => setStepId(null)} />
          {choices.map((goal) => (
            <div key={goal.goalId} className="mt-2">
              <p className="text-sm font-semibold text-text">
                {goal.title} <span className="font-normal text-text-muted tabular-nums">· {goal.percent}%</span>
              </p>
              {goal.steps.map((step) => (
                <GoalRadio
                  key={step.id}
                  label={step.title}
                  checked={stepId === step.id}
                  onSelect={() => setStepId(step.id)}
                />
              ))}
            </div>
          ))}
        </fieldset>
      ) : null}

      <p role="status" className="min-h-5 text-sm text-text-muted">
        {message}
      </p>

      <Button type="submit" disabled={busy} className="w-full">
        {busy ? "Menyimpan…" : "Simpan"}
      </Button>

      <Button
        type="button"
        variant="link"
        disabled={busy}
        onClick={() => void onDelete()}
        className="self-start text-sm font-semibold text-danger"
      >
        Hapus rencana
      </Button>
    </form>
  );
}

/** A radio in a 52 px row, the whole label being the target (§19.5). */
function GoalRadio({ label, checked, onSelect }: { label: string; checked: boolean; onSelect: () => void }) {
  return (
    <label className="flex min-h-[52px] cursor-pointer items-center gap-3 border-b border-rule text-base text-text">
      <input type="radio" name="goal-step" checked={checked} onChange={onSelect} className="size-5 shrink-0 accent-primary" />
      <span className="min-w-0 break-words">{label}</span>
    </label>
  );
}
