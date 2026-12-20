import { PLAN_LIMITS, type Plan } from "@/config/plans";
import { addDays, type DateKey } from "@/lib/dates";

/**
 * Tanya diary-mu, the pure rules around one question (PRD.md ASK-1, ASK-2,
 * ASK-9, ASK-10): what the model may be shown, which sources survive, how far
 * back a plan searches, and what is left of today's quota.
 */

/** ASK-9: pieces of entries sent to the model, and the size of what is sent. */
export const MAX_SNIPPETS = 8;
export const MAX_SNIPPET_CHARS = 900;
export const MAX_CONTEXT_CHARS = 6000;

export type Snippet = { date: DateKey; text: string };

type SearchRow = { entry_date: string; snippet: string };

/**
 * The search rows as the model will see them: whitespace flattened, each piece
 * cut to `MAX_SNIPPET_CHARS`, the best matches kept first, and the total held
 * under `MAX_CONTEXT_CHARS`. Rows come ordered best match first, so what is
 * dropped for size is always the weakest.
 */
export function buildSnippets(rows: SearchRow[]): Snippet[] {
  const snippets: Snippet[] = [];
  let used = 0;

  for (const row of rows.slice(0, MAX_SNIPPETS)) {
    const flat = row.snippet.replace(/\s+/g, " ").trim();

    if (flat === "") {
      continue;
    }

    const text = flat.length > MAX_SNIPPET_CHARS ? `${flat.slice(0, MAX_SNIPPET_CHARS).trimEnd()}...` : flat;

    if (used + text.length > MAX_CONTEXT_CHARS) {
      break;
    }

    used += text.length;
    snippets.push({ date: row.entry_date, text });
  }

  return snippets;
}

/** One piece of an entry that a search found, from either way of searching. */
export type FoundPiece = { entry_date: string; snippet: string };

/** Reciprocal rank fusion: the usual constant that keeps one list's top spot from drowning the other (ASK-11). */
const FUSION_RANK_CONSTANT = 60;
const MAX_PIECES_PER_DATE = 3;

const flatten = (text: string): string => text.replace(/\s+/g, " ").trim();

/**
 * ASK-11: the two ways of searching, as one list. Each list is ranked by entry
 * (best first); an entry's score is the sum of 1/(60 + rank) over the lists that
 * found it, so an entry both ways beats one found by only one way, and one list
 * alone keeps its own order. An entry found both ways shows the piece the
 * meaning search cut first (it is the longer, whole-thought one), then the words'
 * excerpt when it is not already inside it. Ties go to the newer date.
 */
export function fuseHits(byWords: FoundPiece[], byMeaning: FoundPiece[]): FoundPiece[] {
  const entries = new Map<string, { score: number; pieces: string[] }>();

  for (const list of [byMeaning, byWords]) {
    const ranked = new Set<string>();

    for (const row of list) {
      const entry = entries.get(row.entry_date) ?? { score: 0, pieces: [] };

      if (!ranked.has(row.entry_date)) {
        entry.score += 1 / (FUSION_RANK_CONSTANT + ranked.size + 1);
        ranked.add(row.entry_date);
      }

      const piece = flatten(row.snippet);

      if (piece !== "" && !entry.pieces.some((existing) => existing.includes(piece))) {
        entry.pieces = entry.pieces.filter((existing) => !piece.includes(existing));

        if (entry.pieces.length < MAX_PIECES_PER_DATE) {
          entry.pieces.push(piece);
        }
      }

      entries.set(row.entry_date, entry);
    }
  }

  return [...entries.entries()]
    .filter(([, entry]) => entry.pieces.length > 0)
    .sort(([dateA, a], [dateB, b]) => b.score - a.score || (dateA < dateB ? 1 : dateA > dateB ? -1 : 0))
    .map(([entry_date, entry]) => ({ entry_date, snippet: entry.pieces.join(" ... ") }));
}

/**
 * ASK-2: the dates the model cited, kept only when they were in what it was
 * shown, without repeats, oldest first. A date it made up never reaches the screen.
 */
export function validSources(cited: string[], snippets: Snippet[]): DateKey[] {
  const shown = new Set(snippets.map((snippet) => snippet.date));

  return [...new Set(cited)].filter((date) => shown.has(date)).sort();
}

/** The first day a plan's search covers (ASK-10), or null for the whole history. */
export function askWindowStart(plan: Plan, today: DateKey): DateKey | null {
  const days = PLAN_LIMITS[plan].askHistoryDays;

  return days === null ? null : addDays(today, -(days - 1));
}

export function askLimit(plan: Plan): number {
  return PLAN_LIMITS[plan].askPerDay;
}

/** Questions that can still be asked today, never below zero. */
export function askLeft(plan: Plan, used: number): number {
  return Math.max(0, askLimit(plan) - Math.max(0, used));
}

/** The line next to "Tanya diary-mu" (DESIGN.md §21.1). */
export function askQuotaLine(plan: Plan, used: number): string {
  const limit = askLimit(plan);

  return askLeft(plan, used) === 0
    ? `Sudah ${limit} dari ${limit} hari ini`
    : `Sisa ${askLeft(plan, used)} dari ${limit} hari ini`;
}

/** Under the field, only where the search is limited (DESIGN.md §21.1). */
export function askScopeLine(plan: Plan): string | null {
  const days = PLAN_LIMITS[plan].askHistoryDays;

  return days === null ? null : `Yang dicari ${days} hari terakhir. Premium mencari seluruh riwayat.`;
}

export const ASK_NOT_FOUND = "Aku tidak menemukannya di diary-mu.";
