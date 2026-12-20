"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BOOK_FORMATS, MAX_BOOK_BYTES, titleFromFileName } from "@/lib/books/rules";
import { getActionContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Ruang baca (PRD.md READ-2, READ-10).
 *
 * A book's file never reaches the server: the device saves it (lib/books/cache)
 * and only its title, format, and size are recorded here. The plan, the user,
 * and the free slot are always read on the server; the database repeats the
 * limit under a per user lock (add_device_book). Books uploaded before this
 * still have a file in Storage, which deleting removes.
 *
 * Book titles and contents are never logged: only ids and the class of a failure.
 */

type Failure = { ok: false; message: string };

const BUCKET = "books";
const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";
const GENERIC_FAILURE = "Buku belum berhasil ditambahkan. Coba lagi sebentar lagi.";
const NOT_FOUND = "Buku ini tidak ditemukan. Mungkin sudah dihapus.";
const LIMIT = "Paket gratis memuat 1 buku. Buku lebih banyak ada di Premium.";
const TOO_LARGE = "Ukuran file maksimal 50 MB.";
const NOT_DELETED = "Buku belum terhapus. Coba lagi sebentar lagi.";

const fail = (message: string): Failure => ({ ok: false, message });

const addSchema = z.object({
  bookId: z.uuid(),
  fileName: z.string().trim().min(1).max(255),
  format: z.enum(BOOK_FORMATS),
  size: z.number().int().min(1, TOO_LARGE).max(MAX_BOOK_BYTES, TOO_LARGE),
});

const bookIdSchema = z.object({ bookId: z.uuid() });

function refresh(): void {
  revalidatePath("/learn");
}

/** Records a book the device has just saved under `bookId`. */
export async function addBook(input: {
  bookId: string;
  fileName: string;
  format: string;
  size: number;
}): Promise<{ ok: true } | Failure> {
  const parsed = addSchema.safeParse(input);

  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message === TOO_LARGE ? TOO_LARGE : "File ini tidak bisa ditambahkan.");
  }

  const context = await getActionContext();

  if (!context) {
    return fail(SESSION_ENDED);
  }

  const { error } = await createSupabaseAdminClient().rpc("add_device_book", {
    p_user: context.userId,
    p_book: parsed.data.bookId,
    p_title: titleFromFileName(parsed.data.fileName),
    p_format: parsed.data.format,
    p_size: parsed.data.size,
  });

  if (error) {
    if (error.message.includes("book_limit_reached")) {
      return fail(LIMIT);
    }

    console.error("adding a book failed", { userId: context.userId, code: error.code });
    return fail(GENERIC_FAILURE);
  }

  refresh();
  return { ok: true };
}

/** Deletes a book's record, and its file when it still has one (READ-10). On free, the slot does not come back. */
export async function deleteBook(input: { bookId: string }): Promise<{ ok: true } | Failure> {
  const parsed = bookIdSchema.safeParse(input);

  if (!parsed.success) {
    return fail(NOT_FOUND);
  }

  const context = await getActionContext();

  if (!context) {
    return fail(SESSION_ENDED);
  }

  const admin = createSupabaseAdminClient();
  const { data: book, error: readError } = await admin
    .from("books")
    .select("id, storage_path")
    .eq("id", parsed.data.bookId)
    .eq("user_id", context.userId)
    .maybeSingle();

  if (readError) {
    console.error("reading a book to delete it failed", { userId: context.userId, bookId: parsed.data.bookId });
    return fail(NOT_DELETED);
  }

  if (!book) {
    return fail(NOT_FOUND);
  }

  // The file goes first: a file without a row would stay in Storage with nothing pointing at it.
  if (book.storage_path) {
    const { error: storageError } = await admin.storage.from(BUCKET).remove([book.storage_path as string]);

    if (storageError) {
      console.error("deleting a book file failed", { userId: context.userId, bookId: book.id, kind: storageError.name });
      return fail(NOT_DELETED);
    }
  }

  const { error } = await admin.from("books").delete().eq("id", book.id).eq("user_id", context.userId);

  if (error) {
    console.error("deleting a book row failed", { userId: context.userId, bookId: book.id, code: error.code });
    return fail(NOT_DELETED);
  }

  refresh();
  return { ok: true };
}
