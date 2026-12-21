"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import { CHOICE_CHIP_CLASS, SEGMENT_CLASS } from "./money-fields";

/** Pieces the forms behind Uang share (DESIGN.md §24), on top of money-fields.tsx. */

export const FIELD_LABEL = "block text-sm font-semibold text-text";

export const OPTIONAL = <span className="font-normal text-text-muted"> (boleh kosong)</span>;

export type ToolResult = { ok: true } | { ok: false; message: string };

/**
 * One write at a time with its message: `run` shows what went wrong and calls
 * `onDone` only when it was saved.
 */
export function useToolAction(onDone: () => void) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);

  async function run(action: () => Promise<ToolResult>) {
    setPending(true);
    setMessage(undefined);
    const result = await callAction(action);
    setPending(false);

    if (result.ok) {
      onDone();
    } else {
      setMessage(result.message);
    }
  }

  return { pending, message, setMessage, run };
}

export function Status({ message }: { message?: string }) {
  return (
    <p role="status" className="min-h-5 text-sm text-text-muted">
      {message}
    </p>
  );
}

export type Option = { value: string; label: string; icon?: React.ReactNode };

/** A row of pills, one chosen: categories, wallets. */
export function ChipChoice({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: React.ReactNode;
  name: string;
  options: readonly Option[];
  value: string | null;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className={FIELD_LABEL}>{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className={`${CHOICE_CHIP_CLASS} min-w-0 max-w-full`}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.icon}
            <span className="truncate">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export type WalletOption = { id: string; name: string; archived?: boolean };

/**
 * Which wallet the money goes through (EXP-12). Not shown to someone without
 * wallets, so the form stays as short as it was. A wallet archived since the
 * entry was written stays in the row, so saving never moves the money.
 */
export function WalletChoice({
  wallets,
  value,
  onChange,
}: {
  wallets: readonly WalletOption[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [initial] = useState(value);
  const offered = wallets.filter((wallet) => !wallet.archived || wallet.id === initial);

  if (offered.length === 0) {
    return null;
  }

  return (
    <ChipChoice
      label="Dompet"
      name="wallet"
      options={[
        ...offered.map((wallet) => ({ value: wallet.id, label: wallet.name })),
        { value: "", label: "Tanpa dompet" },
      ]}
      value={value ?? ""}
      onChange={(next) => onChange(next === "" ? null : next)}
    />
  );
}

/** Two halves of one switch, like "Uang keluar | Uang masuk" (DESIGN.md §15.3). */
export function Segments<T extends string>({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 rounded-full bg-surface-muted p-1">
      {options.map((option) => (
        <label key={option.value} className={SEGMENT_CLASS}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  );
}

/** A red link that asks its question in place before anything is deleted (DESIGN.md §18.3). */
export function ConfirmDelete({
  label,
  question,
  pending,
  onConfirm,
}: {
  label: string;
  question: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button variant="link" onClick={() => setAsking(true)} className="self-center text-danger">
        {label}
      </Button>
    );
  }

  return (
    <div>
      <p className="text-sm text-text">{question}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant="secondary" disabled={pending} onClick={onConfirm} className="border-danger text-danger">
          Ya, hapus
        </Button>
        <Button variant="link" className="min-w-11" onClick={() => setAsking(false)}>
          Batal
        </Button>
      </div>
    </div>
  );
}
