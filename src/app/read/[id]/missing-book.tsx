"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { keepStorage, storeBook } from "@/lib/books/cache";
import {
  ACCEPT_ATTRIBUTE,
  BOOK_HEAD_BYTES,
  CONTENT_TYPES,
  detectBookFormat,
  formatBytes,
  FORMAT_LABELS,
  type BookFormat,
} from "@/lib/books/rules";

/**
 * A book that is listed but not saved on this device (PRD.md READ-9; DESIGN.md
 * §6 "Pembaca"): added on another device, or cleared by the browser. Picking the
 * same file saves it here again, and the reading position comes back with it.
 * "The same" means the same format and size; the file is never sent anywhere.
 */
export function MissingBook({
  book,
  userId,
}: {
  book: { id: string; title: string; format: BookFormat; sizeBytes: number };
  userId: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  async function save(file: File) {
    setPending(true);
    setMessage("");

    const head = new Uint8Array(await file.slice(0, BOOK_HEAD_BYTES).arrayBuffer());

    if (detectBookFormat(file.name, head) !== book.format || file.size !== book.sizeBytes) {
      setMessage("Ini bukan file yang sama dengan buku ini.");
    } else if (await storeBook(userId, book.id, new Blob([file], { type: CONTENT_TYPES[book.format] }))) {
      void keepStorage();
      // A new document, so the reader opens the book from the start of its own flow (READ-8).
      window.location.reload();
      return;
    } else {
      setMessage("Buku belum bisa disimpan di perangkat ini. Periksa sisa ruangnya.");
    }

    setPending(false);
  }

  function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (file) {
      void save(file);
    }
  }

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 overflow-y-auto bg-background p-6 text-center">
      <h1 className="text-xl font-bold text-balance text-text">Buku ini tidak ada di perangkat ini</h1>
      <p className="max-w-sm text-base text-text-muted [overflow-wrap:anywhere]">
        Pilih file “{book.title}” yang sama ({FORMAT_LABELS[book.format]}, {formatBytes(book.sizeBytes)}). Posisi bacamu
        tetap tersimpan.
      </p>
      <input ref={input} id="missing-book-file" type="file" accept={ACCEPT_ATTRIBUTE} hidden onChange={pick} />
      <Button onClick={() => input.current?.click()} disabled={pending}>
        {pending ? "Menyimpan…" : "Pilih file"}
      </Button>
      <p role="status" className="min-h-5 text-sm text-text">
        {message}
      </p>
      <Link href="/learn" className={buttonVariants({ variant: "link" })}>
        Kembali ke Belajar
      </Link>
    </div>
  );
}
