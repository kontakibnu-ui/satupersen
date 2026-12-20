"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { callAction } from "@/lib/call-action";
import { formatRupiah } from "@/lib/format";
import { joinAffiliate, requestPayout } from "./actions";

/** How long "Tersalin" stays on the button. */
const COPIED_MS = 2_500;

/** "Jadi afiliator": one tap makes the code; the page then shows the link (AFF-1). */
export function JoinButton() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function join() {
    setPending(true);
    setMessage("");

    const result = await callAction(() => joinAffiliate());

    // On success the action refreshes the page, which replaces this card with the link.
    if (!result.ok) {
      setMessage(result.message);
    }

    setPending(false);
  }

  return (
    <>
      <Button onClick={() => void join()} disabled={pending} className="mt-5 w-full max-w-sm">
        {pending ? "Menyiapkan…" : "Jadi afiliator"}
      </Button>
      <p role="status" className="mt-2 min-h-5 text-sm text-text-muted">
        {message}
      </p>
    </>
  );
}

/** "Salin tautan", the one primary button of the screen (DESIGN.md §23.1). */
export function CopyLinkButton({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!copied) {
      return;
    }

    const timer = setTimeout(() => setCopied(false), COPIED_MS);

    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    setMessage("");

    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch (error) {
      console.error("copying the affiliate link failed", { kind: (error as Error).name });
      setMessage("Belum tersalin. Tekan lama tautannya untuk menyalin.");
    }
  }

  return (
    <>
      <Button onClick={() => void copy()} className="mt-6 w-full">
        {copied ? (
          <Check aria-hidden="true" size={18} strokeWidth={1.8} />
        ) : (
          <Copy aria-hidden="true" size={18} strokeWidth={1.8} />
        )}
        {copied ? "Tersalin" : "Salin tautan"}
      </Button>
      <p role="status" className="mt-2 min-h-5 text-sm text-text-muted">
        {message}
      </p>
    </>
  );
}

/** "Ajukan pencairan": confirms in a sheet, then locks what can be paid out into one request (AFF-5). */
export function PayoutButton({ amount }: { amount: number }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function submit() {
    setPending(true);
    setMessage("");

    const result = await callAction(() => requestPayout());

    setPending(false);

    if (result.ok) {
      setOpen(false);
    } else {
      setMessage(result.message);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className="mt-5 w-full">
        Ajukan pencairan {formatRupiah(amount)}
      </Button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Ajukan pencairan">
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-base text-text">
            Komisi {formatRupiah(amount)} kami proses lalu kami hubungi lewat email akunmu untuk transfernya.
          </p>
          <p role="status" className="min-h-5 text-sm text-text-muted">
            {message}
          </p>
          <Button onClick={() => void submit()} disabled={pending} className="w-full">
            {pending ? "Mengajukan…" : "Ajukan"}
          </Button>
        </div>
      </Sheet>
    </>
  );
}
