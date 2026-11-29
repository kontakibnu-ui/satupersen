"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import { archiveGoal } from "../actions";

/**
 * "Arsipkan tujuan" (GOAL-7), asked once in place like archiving a habit
 * (DESIGN.md §15.7, §17.2). Archived, never deleted: the steps and the trail
 * stay, and the goal leaves the list and the daily analysis.
 */
export function ArchiveGoal({ goalId, title }: { goalId: string; title: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | undefined>(undefined);

  async function archive() {
    setPending(true);
    setMessage(undefined);
    const result = await callAction(() => archiveGoal(goalId));
    setPending(false);

    if (result.ok) {
      router.push("/habits");
      return;
    }

    setConfirming(false);
    setMessage(result.message);
  }

  return (
    <div className="flex w-full flex-col items-center text-center">
      {confirming ? (
        <>
          <p className="text-base text-text">
            Arsipkan “{title}”? Hilang dari daftar dan dari analisa. Langkah dan jejaknya tetap tersimpan.
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => void archive()}>
              Ya, arsipkan
            </Button>
            <Button type="button" variant="link" className="min-w-11" onClick={() => setConfirming(false)}>
              Batal
            </Button>
          </div>
        </>
      ) : (
        <Button
          type="button"
          variant="link"
          onClick={() => setConfirming(true)}
          className="text-sm font-semibold text-text-muted"
        >
          Arsipkan tujuan
        </Button>
      )}
      <p role="status" className="mt-1 min-h-5 text-sm text-text-muted">
        {message}
      </p>
    </div>
  );
}
