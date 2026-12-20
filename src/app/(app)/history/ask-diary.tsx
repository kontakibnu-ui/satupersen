"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { CrisisView } from "@/components/crisis-view";
import { Bar } from "@/components/loading-shapes";
import { SectionHead, StickyNote } from "@/components/notebook";
import { Button, buttonVariants } from "@/components/ui/button";
import { inputClassName } from "@/components/ui/input";
import type { Plan } from "@/config/plans";
import { askLeft, askLimit, askQuotaLine } from "@/lib/ask/context";
import { MAX_QUESTION_LENGTH } from "@/lib/ask/terms";
import { formatShortDayMonth } from "@/lib/dates";

/**
 * "Tanya diary-mu" on the Riwayat tab (PRD.md ASK-1 to ASK-10, DESIGN.md §21.1
 * and §21.2). One field and one secondary button; the answer is a sticky note of
 * plain text with the days it came from as links to those entries. Only what the
 * route returns is drawn, and the answer is always rendered as text, never as
 * HTML or as links the model wrote (PRD.md §7).
 */

type Result =
  | { kind: "answer"; answer: string; sources: string[]; left: number }
  | { kind: "none"; answer: string; left: number }
  | { kind: "crisis"; language: "id" | "en" };

type Phase = "idle" | "loading" | "done" | "failed";

/** 4xx other than a rate limit will not change by trying again. */
const FINAL_STATUSES = new Set([400, 401, 403]);

const CONNECTION_LOST = "Koneksi terputus. Coba lagi.";

export function AskDiary({ plan, usedToday, scopeLine }: { plan: Plan; usedToday: number; scopeLine: string | null }) {
  const fieldId = useId();
  const [question, setQuestion] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [retryable, setRetryable] = useState(false);
  const [left, setLeft] = useState(askLeft(plan, usedToday));
  const busy = useRef(false);

  const limit = askLimit(plan);
  const asked = question.trim();

  async function ask() {
    if (busy.current || asked === "") {
      return;
    }

    busy.current = true;
    setPhase("loading");
    setMessage(undefined);

    try {
      const response = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: asked }),
      });
      const body = (await response.json()) as Result | { kind: "error"; message: string };

      if (body.kind === "error") {
        setPhase("failed");
        setMessage(body.message);
        // A rate limit passes in seconds, so its 429 keeps "Coba lagi"; a used up day does not.
        setRetryable(!FINAL_STATUSES.has(response.status));
        return;
      }

      if (body.kind !== "crisis") {
        setLeft(body.left);
      }

      setResult(body);
      setPhase("done");
    } catch {
      setPhase("failed");
      setMessage(CONNECTION_LOST);
      setRetryable(true);
    } finally {
      busy.current = false;
    }
  }

  return (
    <section aria-labelledby={`${fieldId}-title`}>
      <SectionHead
        id={`${fieldId}-title`}
        title="Tanya diary-mu"
        aside={askQuotaLine(plan, Math.max(0, limit - left))}
      />

      <form
        className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <div className="min-w-0 flex-1">
          <label htmlFor={fieldId} className="mb-1.5 block text-sm font-semibold text-text">
            Pertanyaanmu
          </label>
          <input
            id={fieldId}
            type="text"
            value={question}
            maxLength={MAX_QUESTION_LENGTH}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Kapan terakhir aku olahraga?"
            autoComplete="off"
            enterKeyHint="search"
            className={inputClassName}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={phase === "loading" || asked === ""} className="sm:min-w-28">
          {phase === "loading" ? "Mencari…" : "Tanya"}
        </Button>
      </form>

      {scopeLine ? <p className="mt-2 text-sm text-text-muted">{scopeLine}</p> : null}

      <div aria-live="polite" aria-busy={phase === "loading"} className="mt-4">
        {phase === "loading" ? (
          <div className="flex flex-col gap-2.5" aria-hidden="true">
            <Bar className="w-full" />
            <Bar className="w-3/4" />
          </div>
        ) : null}

        {phase === "failed" ? (
          <p role="alert" className="text-sm text-danger">
            {message}{" "}
            {retryable ? (
              <button
                type="button"
                onClick={() => void ask()}
                className={buttonVariants({ variant: "link", className: "text-sm font-semibold text-text" })}
              >
                Coba lagi
              </button>
            ) : null}
          </p>
        ) : null}

        {phase === "done" && result?.kind === "answer" ? (
          <>
            <StickyNote as="section" aria-label="Jawaban" className="mt-3">
              <h3 className="text-sm font-bold text-primary">Jawaban</h3>
              <p className="mt-1 whitespace-pre-line font-serif text-lg leading-relaxed text-text italic">
                {result.answer}
              </p>
            </StickyNote>
            {result.sources.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-x-1 text-sm text-text-muted">
                <span>Dari tulisan:</span>
                {result.sources.map((date) => (
                  <Link
                    key={date}
                    href={`/history?month=${date.slice(0, 7)}&day=${date}#entri`}
                    className={buttonVariants({
                      variant: "link",
                      className: "min-w-11 justify-center px-2 text-sm font-semibold text-primary",
                    })}
                  >
                    {formatShortDayMonth(date)}
                  </Link>
                ))}
              </div>
            ) : null}
          </>
        ) : null}

        {phase === "done" && result?.kind === "none" ? (
          <p className="whitespace-pre-line text-base text-text-muted">{result.answer}</p>
        ) : null}

        {phase === "done" && result?.kind === "crisis" ? <CrisisView language={result.language} /> : null}
      </div>
    </section>
  );
}
