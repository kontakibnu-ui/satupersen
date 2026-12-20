import type { SupabaseClient } from "@supabase/supabase-js";
import { crisisLanguageOf, detectCrisis } from "@/config/crisis";
import { tokenStanding, type Plan } from "@/config/plans";
import { AiConfigError, askDiary, type TokenUsage } from "@/lib/ai/openrouter";
import type { AskAnswer } from "@/lib/ai/schemas";
import { recordUsage, tokensUsedThisMonth } from "@/lib/ai/usage";
import {
  ASK_NOT_FOUND,
  askLeft,
  askLimit,
  askWindowStart,
  buildSnippets,
  fuseHits,
  MAX_SNIPPETS,
  validSources,
  type Snippet,
} from "@/lib/ask/context";
import { defaultSemanticEngine, findByMeaning, type SemanticEngine } from "@/lib/ask/semantic";
import { extractSearchTerms } from "@/lib/ask/terms";
import type { DateKey } from "@/lib/dates";
import { rateLimitMessage, takeAiRateLimit } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Tanya diary-mu, one question from start to finish (PRD.md ASK-1 to ASK-10).
 *
 * In order: the crisis filter (nothing else runs on a crisis question, and it
 * never costs quota); the monthly token cap; the search, with the user's own
 * session, so row level security and the search functions both keep it to their
 * rows: by words and by meaning side by side, then fused into one list (ASK-11);
 * "not found" without any model call when nothing matched; the rate limit
 * (only a tap that is about to call the model counts, RATE-2); one question
 * taken from today's quota under a lock; the model; and the quota given back if
 * the model failed or flagged a crisis.
 *
 * The question, the excerpts, and the answer are never stored and never logged:
 * only the user id and a class of failure reach the log, and the only thing
 * kept is the count of questions per day (ASK-7).
 */

export type AskOutcome =
  | { kind: "answer"; answer: string; sources: DateKey[]; left: number }
  /** Nothing in the diary answers it: the fixed sentence, or the model's own (a refusal to diagnose). */
  | { kind: "none"; answer: string; left: number }
  | { kind: "crisis"; language: "id" | "en" }
  /** `status` is the HTTP status the route answers with. The message is safe to show. */
  | { kind: "error"; status: number; message: string; wait?: number };

const fail = (status: number, message: string, wait?: number): AskOutcome => ({ kind: "error", status, message, wait });

export const ASK_TOKEN_CAP_MESSAGE =
  "Kuota AI bulan ini sudah habis. Tanya diary-mu bisa lagi tanggal 1.";

export function askQuotaUsedUpMessage(plan: Plan): string {
  return plan === "premium"
    ? `Kamu sudah bertanya ${askLimit(plan)} kali hari ini. Besok bisa lagi.`
    : `Kamu sudah bertanya ${askLimit(plan)} kali hari ini. Besok bisa lagi, atau Premium memberi ${askLimit("premium")} pertanyaan sehari.`;
}

const NOT_CONFIGURED = "Tanya diary-mu belum bisa dipakai sekarang. Coba lagi nanti.";
const SEARCH_FAILED = "Pencariannya belum berhasil. Coba lagi sebentar lagi.";
const ANSWER_FAILED = "Jawabannya belum berhasil dibuat, dan kuotamu tidak terpakai. Coba lagi sebentar lagi.";

type SearchRow = { entry_date: string; snippet: string };

/** What the function needs besides the user, so tests can stand in for the model. */
export type AskDependencies = {
  ask?: typeof askDiary;
  admin?: SupabaseClient;
  /** The search by meaning: omitted, the environment decides; `null`, it is off (ASK-13). */
  semantic?: SemanticEngine | null;
};

export async function answerQuestion(
  input: {
    /** The user's own session: the search runs with it, never with the service role. */
    reader: SupabaseClient;
    userId: string;
    timeZone: string;
    plan: Plan;
    today: DateKey;
    question: string;
  },
  dependencies: AskDependencies = {},
): Promise<AskOutcome> {
  const { reader, userId, timeZone, plan, today, question } = input;
  const ask = dependencies.ask ?? askDiary;
  const admin = dependencies.admin ?? createSupabaseAdminClient();

  // ASK-5: a crisis question gets the fixed text, before anything is read or sent.
  if (detectCrisis(question)) {
    return { kind: "crisis", language: crisisLanguageOf(question) };
  }

  // An unreadable total lets the question through: the cap is soft (PRD.md §8).
  const used = await tokensUsedThisMonth(reader, userId, timeZone);

  if (used !== null && tokenStanding(plan, used).overCap) {
    return fail(403, ASK_TOKEN_CAP_MESSAGE);
  }

  const terms = extractSearchTerms(question);
  const usedToday = await readUsedToday(reader, userId, today);

  if (usedToday === null) {
    return fail(500, SEARCH_FAILED);
  }

  // A used up day stops here, so a question that could not be answered is not shown as if it could.
  if (askLeft(plan, usedToday) === 0) {
    return fail(403, askQuotaUsedUpMessage(plan));
  }

  if (terms.length === 0) {
    return { kind: "none", answer: ASK_NOT_FOUND, left: askLeft(plan, usedToday) };
  }

  const since = askWindowStart(plan, today);
  const engine = dependencies.semantic === undefined ? defaultSemanticEngine() : dependencies.semantic;
  const embedUsages: TokenUsage[] = [];

  // ASK-11: the words and the meaning are looked for side by side. The meaning
  // search never fails the question: without it the words answer alone (ASK-13).
  const [byWords, byMeaning] = await Promise.all([
    reader.rpc("search_entries", { p_terms: terms, p_since: since, p_limit: MAX_SNIPPETS }),
    engine
      ? findByMeaning({ reader, admin, userId, question, since, engine, onUsage: (usage) => embedUsages.push(usage) })
      : Promise.resolve([]),
  ]);

  // The vectors were billed whatever happens next, so they are metered first.
  await recordUsage(userId, "ask", embedUsages);

  if (byWords.error) {
    console.error("searching the diary failed", { userId });
    return fail(500, SEARCH_FAILED);
  }

  const snippets = buildSnippets(fuseHits((byWords.data ?? []) as SearchRow[], byMeaning));

  // ASK-3: nothing relevant was found, so the model is not called.
  if (snippets.length === 0) {
    return { kind: "none", answer: ASK_NOT_FOUND, left: askLeft(plan, usedToday) };
  }

  // RATE-1: taps in quick succession wait here, before the quota is touched.
  const wait = await takeAiRateLimit(userId);

  if (wait > 0) {
    return fail(429, rateLimitMessage(wait), wait);
  }

  const taken = await reserveQuestion(admin, userId, today, askLimit(plan));

  if (taken === "error") {
    return fail(500, SEARCH_FAILED);
  }

  if (taken === "full") {
    return fail(403, askQuotaUsedUpMessage(plan));
  }

  const usages: TokenUsage[] = [];

  try {
    const { answer } = await ask({ question, snippets }, (candidate) => rejectAnswer(candidate, snippets), (usage) =>
      usages.push(usage),
    );

    // ASK-5: the model's own flag also ends in the fixed text, and that costs no quota.
    if (answer.risk_flag) {
      await releaseQuestion(admin, userId, today);

      return { kind: "crisis", language: answer.language === "en" ? "en" : "id" };
    }

    const left = askLeft(plan, taken);

    // ASK-10: "I did not find it" is not a question answered, so it is given back.
    // Part of what the meaning search pulls in is only the nearest of nothing, and
    // the person who asked should not pay a question for the model saying so.
    if (!answer.found) {
      await releaseQuestion(admin, userId, today);

      return { kind: "none", answer: answer.answer, left: askLeft(plan, taken - 1) };
    }

    return { kind: "answer", answer: answer.answer, sources: validSources(answer.sources, snippets), left };
  } catch (error) {
    // Only the class of the failure is logged, never what the diary or the question said (ASK-7).
    console.error("answering a diary question failed", { userId, kind: (error as Error).name });
    await releaseQuestion(admin, userId, today);

    return error instanceof AiConfigError ? fail(503, NOT_CONFIGURED) : fail(502, ANSWER_FAILED);
  } finally {
    await recordUsage(userId, "ask", usages);
  }
}

/** ASK-2: an answer that claims to be found must cite at least one date it was shown. */
function rejectAnswer(answer: AskAnswer, snippets: Snippet[]): string | null {
  if (answer.risk_flag || !answer.found) {
    return null;
  }

  return validSources(answer.sources, snippets).length === 0
    ? "The answer says it found something but cites no date from the excerpts"
    : null;
}

async function readUsedToday(reader: SupabaseClient, userId: string, today: DateKey): Promise<number | null> {
  const { data, error } = await reader
    .from("ask_usage")
    .select("count")
    .eq("user_id", userId)
    .eq("date", today)
    .maybeSingle();

  if (error) {
    console.error("reading ask usage failed", { userId });
    return null;
  }

  return Number(data?.count ?? 0);
}

/** The count after taking one question, "full" when the day is used up, "error" when it cannot be read. */
async function reserveQuestion(
  admin: SupabaseClient,
  userId: string,
  today: DateKey,
  limit: number,
): Promise<number | "full" | "error"> {
  const { data, error } = await admin.rpc("reserve_ask", { p_user: userId, p_date: today, p_limit: limit });

  if (error) {
    console.error("reserving a diary question failed", { userId });
    return "error";
  }

  return typeof data === "number" ? data : "full";
}

async function releaseQuestion(admin: SupabaseClient, userId: string, today: DateKey): Promise<void> {
  const { error } = await admin.rpc("release_ask", { p_user: userId, p_date: today });

  if (error) {
    console.error("giving back a diary question failed", { userId });
  }
}
