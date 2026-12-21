"use client";

import { useId } from "react";

/**
 * Fields shared by the money forms: Catat uang and the budget (EXP-1 to EXP-5)
 * and Hutang & piutang (EXP-11), so every rupiah field and every choice looks
 * the same (DESIGN.md §14.3, §15.3, §18.4).
 */

/** "Rp" prefix, a numeric keypad on phones, and the thousands dots added while typing. */
export function AmountField({
  value,
  onChange,
  label,
  hint,
  autoFocus = true,
}: {
  value: string;
  onChange: (digits: string) => void;
  label: React.ReactNode;
  /** A short line under the field, read with it by screen readers. */
  hint?: string;
  /** Whether the sheet puts focus here when it opens; off where another field comes first. */
  autoFocus?: boolean;
}) {
  const hintId = useId();
  const shown = value === "" ? "" : new Intl.NumberFormat("id-ID").format(Number(value));

  // The hint sits outside the label, so it is read once as the description, not as part of the name.
  return (
    <div>
      <label className="block text-sm font-semibold text-text">
        {label}
        <span className="mt-1.5 flex min-h-16 items-center gap-2 rounded-xl border border-control bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary">
          <span aria-hidden="true" className="text-sm font-bold text-text-muted">
            Rp
          </span>
          <input
            data-autofocus={autoFocus ? true : undefined}
            aria-describedby={hint ? hintId : undefined}
            inputMode="numeric"
            autoComplete="off"
            value={shown}
            onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 10))}
            placeholder="0"
            className="min-h-14 w-full min-w-0 bg-transparent font-heading text-[28px] font-bold text-primary tabular-nums placeholder:text-text-muted focus:outline-none"
          />
        </span>
      </label>
      {hint ? (
        <p id={hintId} className="mt-1.5 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** A choice drawn as a pill: the categories, and the type of a screenshot entry. */
export const CHOICE_CHIP_CLASS =
  "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-control bg-transparent px-3.5 text-sm text-text transition-colors duration-200 ease-out has-checked:border-primary has-checked:bg-primary-soft has-checked:font-bold has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary";

/** One half of the type switch at the top of a new entry (DESIGN.md §6 "Kontrol segmen"). */
export const SEGMENT_CLASS =
  "flex min-h-11 cursor-pointer items-center justify-center rounded-full text-sm text-text-muted transition-colors duration-200 ease-out has-checked:bg-surface has-checked:font-bold has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary";
