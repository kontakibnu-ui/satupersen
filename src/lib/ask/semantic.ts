import type { SupabaseClient } from "@supabase/supabase-js";
import {
  embedTexts,
  getEmbeddingModel,
  isEmbeddingConfigured,
  type UsageSink,
} from "@/lib/ai/openrouter";
import { chunkEntry, type Chunk } from "@/lib/ask/chunks";
import type { FoundPiece } from "@/lib/ask/context";

/**
 * Tanya diary-mu, the search by meaning (PRD.md ASK-11 to ASK-14): entries are
 * turned into vectors when a question needs them, and the question's own vector
 * is matched against the asking user's pieces only.
 *
 * Nothing here ever throws to the caller. If the meaning search cannot run (no
 * model configured, the provider is down, a vector comes back wrong) the
 * question is answered from the word search alone, as before ASK-11 (ASK-13).
 * Only the user id and the class of a failure are logged, never an entry, a
 * question, or a vector (ASK-7).
 */

/**
 * Cosine similarity a piece needs to count as "near the question". It is a
 * compromise found by measuring (`npm run eval:semantic`, TASKS.md 22.6): with
 * 30 entries and 36 questions, the best piece for a question the diary cannot
 * answer scored 0.46 to 0.55, and the right entry for one it can answer scored
 * 0.51 to 0.74, so no line separates them. At 0.52, 92% of the answerable
 * questions reach their entry and a third of the unanswerable ones still send
 * a piece to the model, which then says it found nothing (and the question is
 * given back, ASK-10). Raising it to 0.54 cuts that third to 8% but loses a
 * sixth of the questions the search exists for. Another model scores on another
 * scale: measure again before changing `AI_MODEL_EMBED`.
 */
export const MIN_MEANING_SIMILARITY = 0.52;
/** How many near pieces the meaning search adds to the word search's (ASK-13). */
export const MAX_MEANING_HITS = 4;
/** The most pieces sent to be embedded for one question, newest entries first (ASK-12). */
export const MAX_EMBED_CHUNKS_PER_QUESTION = 72;
/** The most entries looked at for missing vectors in one question. */
export const MAX_ENTRIES_PER_SYNC = 40;
/** Pieces per request to the provider; the batches of one question run side by side. */
export const EMBED_BATCH_SIZE = 24;

export type EmbedFn = (texts: string[], onUsage?: UsageSink) => Promise<number[][]>;

/** The model that makes the vectors and the way to call it; tests hand in a stand-in. */
export type SemanticEngine = { model: string; embed: EmbedFn };

/** The engine the environment names, or null when the search by meaning is not configured (ASK-13). */
export function defaultSemanticEngine(): SemanticEngine | null {
  return isEmbeddingConfigured() ? { model: getEmbeddingModel(), embed: embedTexts } : null;
}

type MeaningRow = { entry_date: string; snippet: string; similarity: number };

/**
 * The near pieces: nearest first, only those over the line, and at most
 * `MAX_MEANING_HITS`. The rows come from the database already ordered nearest first.
 */
export function selectMeaningHits(rows: MeaningRow[]): FoundPiece[] {
  return rows
    .filter((row) => row.similarity >= MIN_MEANING_SIMILARITY)
    .slice(0, MAX_MEANING_HITS)
    .map((row) => ({ entry_date: row.entry_date, snippet: row.snippet }));
}

/** How a vector is written for the database: `[0.1,0.2,...]`. */
export const vectorLiteral = (vector: number[]): string => `[${vector.join(",")}]`;

type PendingEntry = { entry_id: string; entry_date: string; entry_content: string; entry_hash: string };

/**
 * Makes vectors for the asking user's entries that have none (or whose text has
 * changed since), inside the plan's window, newest first, within the per-question
 * limits (ASK-12). Every piece of an entry is embedded together and stored in one
 * step that the database refuses if the entry changed meanwhile. Returns how many
 * entries were stored.
 */
export async function syncEntryEmbeddings(input: {
  admin: SupabaseClient;
  userId: string;
  since: string | null;
  engine: SemanticEngine;
  onUsage?: UsageSink;
}): Promise<number> {
  const { admin, userId, since, engine, onUsage } = input;

  const { data, error } = await admin.rpc("entries_needing_embedding", {
    p_user: userId,
    p_model: engine.model,
    p_since: since,
    p_limit: MAX_ENTRIES_PER_SYNC,
  });

  if (error) {
    throw new Error("listing entries without vectors failed");
  }

  const pending: { entry: PendingEntry; chunks: Chunk[] }[] = [];
  let total = 0;

  for (const entry of (data ?? []) as PendingEntry[]) {
    const chunks = chunkEntry(entry.entry_content);

    // A whole entry or none: its pieces are stored in one step.
    if (chunks.length === 0 || (pending.length > 0 && total + chunks.length > MAX_EMBED_CHUNKS_PER_QUESTION)) {
      continue;
    }

    pending.push({ entry, chunks });
    total += chunks.length;
  }

  if (pending.length === 0) {
    return 0;
  }

  const texts = pending.flatMap(({ chunks }) => chunks.map((chunk) => chunk.text));
  const batches: string[][] = [];

  for (let at = 0; at < texts.length; at += EMBED_BATCH_SIZE) {
    batches.push(texts.slice(at, at + EMBED_BATCH_SIZE));
  }

  const vectors = (await Promise.all(batches.map((batch) => engine.embed(batch, onUsage)))).flat();

  if (vectors.length !== texts.length) {
    throw new Error("the provider returned a different number of vectors than pieces");
  }

  let stored = 0;
  let offset = 0;

  for (const { entry, chunks } of pending) {
    const payload = chunks.map((chunk, position) => ({
      index: chunk.index,
      start: chunk.start,
      end: chunk.end,
      embedding: vectorLiteral(vectors[offset + position]),
    }));

    offset += chunks.length;

    const { data: replaced, error: replaceError } = await admin.rpc("replace_entry_chunks", {
      p_entry: entry.entry_id,
      p_user: userId,
      p_hash: entry.entry_hash,
      p_model: engine.model,
      p_chunks: payload,
    });

    if (replaceError) {
      throw new Error("storing vectors failed");
    }

    // false: the entry changed while its vectors were made; the next question makes them again.
    if (replaced === true) {
      stored += 1;
    }
  }

  return stored;
}

/**
 * The pieces of the asking user's diary nearest to the question's meaning
 * (ASK-11). The vectors that are missing are made first, side by side with the
 * question's own vector; whatever was made before is searched even if making
 * more failed. Any failure ends in an empty list, and only its class is logged.
 */
export async function findByMeaning(input: {
  reader: SupabaseClient;
  admin: SupabaseClient;
  userId: string;
  question: string;
  since: string | null;
  engine: SemanticEngine;
  onUsage?: UsageSink;
}): Promise<FoundPiece[]> {
  const { reader, admin, userId, question, since, engine, onUsage } = input;

  const [asked, synced] = await Promise.allSettled([
    engine.embed([question], onUsage),
    syncEntryEmbeddings({ admin, userId, since, engine, onUsage }),
  ]);

  // A failed sync is not the end: the vectors made earlier can still answer.
  if (synced.status === "rejected") {
    console.error("making diary vectors failed", { userId, kind: errorKind(synced.reason) });
  }

  if (asked.status === "rejected" || asked.value.length !== 1) {
    console.error("embedding a diary question failed", {
      userId,
      kind: asked.status === "rejected" ? errorKind(asked.reason) : "count",
    });

    return [];
  }

  const { data, error } = await reader.rpc("search_entry_chunks", {
    p_embedding: vectorLiteral(asked.value[0]),
    p_model: engine.model,
    p_since: since,
    p_limit: MAX_MEANING_HITS * 2,
  });

  if (error) {
    console.error("searching the diary by meaning failed", { userId });
    return [];
  }

  return selectMeaningHits((data ?? []) as MeaningRow[]);
}

const errorKind = (reason: unknown): string => (reason instanceof Error ? reason.name : "unknown");
