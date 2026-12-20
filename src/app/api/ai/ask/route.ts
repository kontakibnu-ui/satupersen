import { NextResponse } from "next/server";
import { answerQuestion, type AskOutcome } from "@/lib/ask/answer";
import { MAX_QUESTION_LENGTH } from "@/lib/ask/terms";
import { todayKey } from "@/lib/dates";
import { getActionContext } from "@/lib/session";
import { z } from "zod";

/**
 * POST /api/ai/ask (ASK-1 to ASK-10), "Tanya diary-mu".
 *
 * The body carries one question and nothing else: who is asking, the plan, the
 * day, and how far back to search all come from the server (PRD.md §7). The
 * search runs with the user's own session, so no one's question can reach
 * another user's entries. The response holds only what the screen shows, never
 * the model id, a prompt, or a stack trace. The question and the answer are not
 * stored and not logged; only the count of questions per day is kept (ASK-7).
 *
 * The quota, the rate limit (RATE-1), and the monthly token cap are checked in
 * answerQuestion, in that order, before the model is called.
 */

const bodySchema = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION_LENGTH),
});

/** What the screen receives: an error carries only its message. */
type AskResponse = Exclude<AskOutcome, { kind: "error" }> | { kind: "error"; message: string };

const fail = (status: number, message: string, headers?: HeadersInit) =>
  NextResponse.json<AskResponse>({ kind: "error", message }, { status, headers });

export async function POST(request: Request) {
  const parsedBody = bodySchema.safeParse(await request.json().catch(() => null));

  if (!parsedBody.success) {
    return fail(400, `Tulis pertanyaanmu dulu, paling banyak ${MAX_QUESTION_LENGTH} karakter.`);
  }

  const context = await getActionContext();

  if (!context) {
    return fail(401, "Sesi kamu sudah berakhir. Masuk lagi dulu.");
  }

  const outcome = await answerQuestion({
    reader: context.supabase,
    userId: context.userId,
    timeZone: context.timeZone,
    plan: context.plan,
    today: todayKey(context.timeZone),
    question: parsedBody.data.question,
  });

  if (outcome.kind === "error") {
    // Retry-After tells the screen that, unlike a used up quota, trying again soon helps.
    return fail(
      outcome.status,
      outcome.message,
      outcome.wait === undefined ? undefined : { "Retry-After": String(outcome.wait) },
    );
  }

  return NextResponse.json<AskResponse>(outcome);
}
