import { revalidatePath } from "next/cache";
import type { z } from "zod";
import { moneyFailure } from "@/lib/money-tools";
import { getActionContext, type ActionContext } from "@/lib/session";

/**
 * The steps every action behind Uang repeats (EXP-12 to EXP-16): check the
 * input, find out on the server who is asking, do the one write, and turn a
 * database refusal into a sentence. Names, notes, and amounts are never logged.
 */

export type ToolActionResult = { ok: true } | { ok: false; message: string };

const SESSION_ENDED = "Sesi kamu sudah berakhir. Masuk lagi dulu.";

type WriteError = { message?: string; code?: string } | null;

/** What a write answers: the database error, "stale" when no row was touched, or a message of its own. */
export type WriteOutcome = { error: WriteError } | { refused: string };

export const STALE = "Ini sudah berubah atau dihapus. Muat ulang halamannya dulu.";

export async function runToolAction<S extends z.ZodType>(
  what: string,
  schema: S,
  input: unknown,
  write: (fields: z.output<S>, context: ActionContext) => Promise<WriteOutcome>,
): Promise<ToolActionResult> {
  const parsed = schema.safeParse(input);

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? moneyFailure(null).message };
  }

  const context = await getActionContext();

  if (!context) {
    return { ok: false, message: SESSION_ENDED };
  }

  const outcome = await write(parsed.data, context);

  if ("refused" in outcome) {
    return { ok: false, message: outcome.refused };
  }

  if (outcome.error) {
    const failure = moneyFailure(outcome.error);

    if (!failure.known) {
      console.error(`${what} failed`, { userId: context.userId, code: outcome.error.code });
    }

    return { ok: false, message: failure.message };
  }

  // Uang, its card lines, and every screen behind it read these rows.
  revalidatePath("/expenses", "layout");
  return { ok: true };
}

/** An update or delete that asked for its rows back: none means the row is gone or not the user's. */
export function touched(result: { error: WriteError; data: unknown[] | null }): WriteOutcome {
  if (!result.error && (result.data ?? []).length === 0) {
    return { refused: STALE };
  }

  return { error: result.error };
}
