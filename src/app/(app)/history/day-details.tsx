import { ScribbleTick, SectionHead } from "@/components/notebook";
import { feelingLine } from "@/lib/feelings";
import { loadPlansOfDay } from "@/lib/plans-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * What else was kept about a past day (PRD.md DIARY-5, DESIGN.md §21.4), read
 * under the sheet of its writing: how the day felt, the plans of that day and
 * whether they were done, and the summary of that day's analysis. All of it is
 * read from what is already stored; nothing is generated here. A day marked as
 * a crisis has no analysis text, and a score is never drawn (SCORE-2).
 */
export async function DayDetails({
  userId,
  date,
  mood,
  energy,
}: {
  userId: string;
  date: string;
  mood: number | null;
  energy: number | null;
}) {
  const supabase = await createSupabaseServerClient();
  const [summary, plans] = await Promise.all([
    supabase
      .from("daily_summaries")
      .select("summary, status, risk_flag")
      .eq("user_id", userId)
      .eq("date", date)
      .maybeSingle(),
    loadPlansOfDay(supabase, userId, date),
  ]);

  if (summary.error) {
    throw new Error("Analisa tanggal ini tidak bisa dibaca");
  }

  const row = summary.data;
  const analysis = row && row.status === "done" && row.risk_flag === false ? (row.summary ?? "").trim() : "";
  const feeling = feelingLine(mood, energy);

  if (!feeling && plans.length === 0 && analysis === "") {
    return null;
  }

  return (
    <div className="mt-8 flex flex-col gap-8">
      {feeling || plans.length > 0 ? (
        <section aria-label="Hari itu">
          <SectionHead title="Hari itu" />
          <ul>
            {feeling ? (
              <li className="flex min-h-14 items-center justify-between gap-3 border-b border-rule">
                <span className="text-base text-text">Perasaan</span>
                <span className="text-right text-base font-semibold text-text">{feeling}</span>
              </li>
            ) : null}
            {plans.map((plan) => (
              <li key={plan.id} className="flex min-h-14 items-center justify-between gap-3 border-b border-rule py-2">
                <span className="min-w-0 text-base text-text">{plan.title}</span>
                {plan.doneAt ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-sm text-text-muted">
                    <ScribbleTick className="size-4" strokeWidth={2.6} />
                    Selesai
                  </span>
                ) : (
                  <span className="shrink-0 text-sm text-text-muted">Belum</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {analysis !== "" ? (
        <section aria-label="Analisa hari itu">
          <SectionHead title="Analisa hari itu" />
          <p className="mt-3 whitespace-pre-line text-base text-text">{analysis}</p>
        </section>
      ) : null}
    </div>
  );
}
