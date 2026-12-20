"use client";

import { ChevronRight, Library, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { SectionHead } from "@/components/notebook";
import type { Plan } from "@/config/plans";
import { addBook } from "@/lib/books/actions";
import { forgetBook, keepStorage, storeBook } from "@/lib/books/cache";
import {
  ACCEPT_ATTRIBUTE,
  BOOK_HEAD_BYTES,
  bookRoom,
  CONTENT_TYPES,
  detectBookFormat,
  formatBytes,
  FORMAT_LABELS,
  progressPercent,
  titleFromFileName,
  type BookFormat,
} from "@/lib/books/rules";
import { callAction } from "@/lib/call-action";

export type ShelfBook = {
  id: string;
  title: string;
  format: BookFormat;
  sizeBytes: number;
  progress: number | null;
  /** When the reader last opened it; null for a book never opened. */
  openedAt: string | null;
};

type AddState = { kind: "idle" } | { kind: "saving"; title: string } | { kind: "failed"; message: string };

/** "Ruang baca" with its library icon, as the section head of §14.3. */
function ShelfTitle() {
  return (
    <span className="inline-flex items-center gap-2">
      <Library aria-hidden="true" size={18} strokeWidth={1.6} className="text-text-muted" />
      Ruang baca
    </span>
  );
}

/** The error state of the shelf: the books could not be read, the rest of Belajar still works. */
export function BookShelfUnavailable() {
  return (
    <section className="mt-6" aria-labelledby="reading-room">
      <SectionHead id="reading-room" title={<ShelfTitle />} />
      <p role="alert" className="mt-3 text-sm text-text">
        Ruang baca belum bisa dibuka. Coba muat ulang halaman ini sebentar lagi.
      </p>
    </section>
  );
}

/**
 * The book opened last, as a plain card above the others (DESIGN.md §20): one
 * tap back to where the user stopped reading. A plain link, like every book,
 * so the reader loads as a new document (READ-8).
 */
function ContinueReading({ book }: { book: ShelfBook }) {
  const percent = progressPercent(book.progress);

  return (
    <a
      href={`/read/${book.id}`}
      className="mt-3 mb-1 flex min-h-[72px] items-center gap-3 rounded-[14px] border border-border bg-surface px-4 py-3.5 hover:border-control focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft">
        <Library size={18} strokeWidth={1.8} className="text-primary" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-text-muted">Lanjut baca</span>
        <span className="block truncate text-base font-semibold text-text">{book.title}</span>
        <span className="block text-sm text-text-muted tabular-nums">
          {FORMAT_LABELS[book.format]}
          {percent === null ? "" : ` · ${percent}%`}
        </span>
      </span>
      <ChevronRight aria-hidden="true" size={18} strokeWidth={1.6} className="shrink-0 text-text-muted" />
    </a>
  );
}

/**
 * Ruang baca on /learn (PRD.md READ-1, READ-2; DESIGN.md §6 "Lembaran Ruang
 * baca", §14.2, §20). Laid straight on the page under its section head, below the
 * materials: the book opened last as a plain card "Lanjut baca", the other
 * books, then "Tambah buku" as a link that opens the file picker. The file is
 * checked and saved on this device; only its title, format, and size go to the
 * server, which checks the plan again (READ-9).
 *
 * Each book opens with a plain link, not a client-side navigation, so the
 * reader loads as a new document with its own Content-Security-Policy (READ-8).
 */
export function BookShelf({
  books,
  plan,
  booksCreated,
  userId,
}: {
  books: ShelfBook[];
  plan: Plan;
  booksCreated: number;
  userId: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<AddState>({ kind: "idle" });

  const roomForAny = bookRoom({ plan, booksCreated, size: 1 });

  async function add(file: File) {
    const title = titleFromFileName(file.name);
    const head = new Uint8Array(await file.slice(0, BOOK_HEAD_BYTES).arrayBuffer());
    const format = detectBookFormat(file.name, head);

    if (!format) {
      setState({
        kind: "failed",
        message: "File ini bukan PDF, EPUB, DOCX, atau TXT yang bisa dibaca. Pilih file lain.",
      });
      return;
    }

    const room = bookRoom({ plan, booksCreated, size: file.size });

    if (!room.ok) {
      setState({ kind: "failed", message: room.message });
      return;
    }

    setState({ kind: "saving", title });

    // The device keeps the file before the server counts it, so a full phone never uses up the free slot.
    const bookId = crypto.randomUUID();

    if (!(await storeBook(userId, bookId, new Blob([file], { type: CONTENT_TYPES[format] })))) {
      setState({ kind: "failed", message: "Buku belum bisa disimpan di perangkat ini. Periksa sisa ruangnya." });
      return;
    }

    const added = await callAction(() => addBook({ bookId, fileName: file.name, format, size: file.size }));

    if (!added.ok) {
      await forgetBook(userId, bookId);
      setState({ kind: "failed", message: added.message });
      return;
    }

    void keepStorage();
    setState({ kind: "idle" });
    router.refresh();
  }

  function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared so picking the same file again after a failure still fires a change.
    event.target.value = "";

    if (file) {
      void add(file);
    }
  }

  const lastRead = books.reduce<ShelfBook | null>(
    (latest, book) => (book.openedAt !== null && (latest === null || book.openedAt > (latest.openedAt ?? "")) ? book : latest),
    null,
  );
  const others = lastRead ? books.filter((book) => book.id !== lastRead.id) : books;

  return (
    <section className="mt-6" aria-labelledby="reading-room">
      <SectionHead
        id="reading-room"
        title={<ShelfTitle />}
        aside={books.length > 0 ? `${books.length} buku` : undefined}
      />

      {books.length === 0 ? (
        <p className="mt-3 text-sm text-text-muted">
          Tambahkan PDF, EPUB, DOCX, atau TXT untuk dibaca di sini, lalu jadikan bagian pentingnya materi.
        </p>
      ) : null}

      {lastRead ? <ContinueReading book={lastRead} /> : null}

      {others.length > 0 ? (
        <ul className="flex flex-col">
          {others.map((book) => {
            const percent = progressPercent(book.progress);

            return (
              <li key={book.id} className="border-b border-rule">
                <a
                  href={`/read/${book.id}`}
                  className="flex min-h-14 items-center gap-3 py-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold text-text">{book.title}</span>
                    <span className="block text-sm text-text-muted tabular-nums">
                      {FORMAT_LABELS[book.format]} · {formatBytes(book.sizeBytes)}
                      {percent === null ? "" : ` · ${percent}%`}
                    </span>
                  </span>
                  <ChevronRight aria-hidden="true" size={18} strokeWidth={1.6} className="shrink-0 text-text-muted" />
                </a>
              </li>
            );
          })}
        </ul>
      ) : null}

      {/* Opened by the "Unggah buku" button; hidden, so it is never a second control. */}
      <input ref={input} id="book-file" type="file" accept={ACCEPT_ATTRIBUTE} hidden onChange={pick} />

      <div aria-live="polite">
        {state.kind === "saving" ? (
          <p className="py-3 text-sm text-text">Menyimpan {state.title}…</p>
        ) : roomForAny.ok ? (
          <Button
            variant="link"
            onClick={() => input.current?.click()}
            className="gap-2 text-sm font-semibold text-primary"
          >
            <Upload aria-hidden="true" size={18} strokeWidth={1.8} />
            Tambah buku
          </Button>
        ) : (
          <p className="py-3 text-sm text-text-muted">
            {roomForAny.message}{" "}
            <Link
              href="/settings/plan"
              className={buttonVariants({ variant: "link", size: "inline", className: "font-semibold text-primary" })}
            >
              Lihat paket
            </Link>
          </p>
        )}

        {state.kind === "failed" ? (
          <p role="alert" className="pb-2 text-sm text-text">
            {state.message}
          </p>
        ) : null}
        {books.length > 0 ? (
          <p className="pb-2 text-sm text-text-muted">Buku disimpan di perangkat ini saja. Simpan juga file aslinya.</p>
        ) : null}
      </div>
    </section>
  );
}
