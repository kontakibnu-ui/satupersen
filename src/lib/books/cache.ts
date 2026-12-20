/**
 * The book files of Ruang baca, kept in the browser's Cache Storage on the
 * user's own device (PRD.md READ-9). This is the only copy of a book: nothing
 * is uploaded, so signing out keeps it, and only deleting the book or the
 * account removes it. One cache per user, so a shared phone never mixes
 * accounts. Browser only.
 *
 * Cache Storage exists only on secure origins and can be blocked; saving then
 * reports false and the screen says so.
 */

const PREFIX = "satupersen-books-";

const cacheName = (userId: string) => `${PREFIX}${userId}`;

/** A same-origin address used only as the key; nothing is ever fetched from it. */
const keyFor = (bookId: string) => new Request(`/reader-cache/${bookId}`);

const available = () => typeof window !== "undefined" && "caches" in window;

export async function cachedBook(userId: string, bookId: string): Promise<Blob | null> {
  if (!available()) {
    return null;
  }

  try {
    const cache = await caches.open(cacheName(userId));
    const response = await cache.match(keyFor(bookId));

    return response ? await response.blob() : null;
  } catch (error) {
    console.error("reading a cached book failed", { bookId, kind: (error as Error).name });
    return null;
  }
}

/** Saves a book on this device; false when the browser refuses, for example because it is full. */
export async function storeBook(userId: string, bookId: string, file: Blob): Promise<boolean> {
  if (!available()) {
    return false;
  }

  try {
    const cache = await caches.open(cacheName(userId));
    await cache.put(keyFor(bookId), new Response(file, { headers: { "content-type": file.type } }));
    return true;
  } catch (error) {
    console.error("saving a book on this device failed", { bookId, kind: (error as Error).name });
    return false;
  }
}

/**
 * Asks the browser not to clear this site's storage when the device runs low.
 * The browser may refuse; the book is saved either way.
 */
export async function keepStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch (error) {
    console.error("asking to keep storage failed", { kind: (error as Error).name });
  }
}

export async function forgetBook(userId: string, bookId: string): Promise<void> {
  if (!available()) {
    return;
  }

  try {
    const cache = await caches.open(cacheName(userId));
    await cache.delete(keyFor(bookId));
  } catch (error) {
    console.error("removing a cached book failed", { bookId, kind: (error as Error).name });
  }
}

/** Removes this account's books from this device; used when the account is deleted. */
export async function forgetAccountBooks(userId: string): Promise<void> {
  if (!available()) {
    return;
  }

  try {
    await caches.delete(cacheName(userId));
  } catch (error) {
    console.error("removing an account's books failed", { kind: (error as Error).name });
  }
}
