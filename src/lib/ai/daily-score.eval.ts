import { existsSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { summarizeDay, type TokenUsage } from "@/lib/ai/openrouter";
import type { DailySummaryPromptInput } from "@/lib/ai/prompts";
import { toPromptGoal, toPromptPlans } from "@/lib/ai/summarize-day";
import { checkGoalReadings, type GoalForPrompt, goalRefs, type GoalStep } from "@/lib/goals/progress";

/**
 * Eval of `ai_dimension_score` against the real model (PRD.md §5, §11). Not part
 * of `npm test`: it is billed, so it runs only through `npm run eval:daily`.
 *
 * Each case is sent EVAL_RUNS times (default 5). A case passes when the scores
 * spread by at most one step and almost every run lands in the expected band.
 * The context pair checks that habits and mood, which the app scores on its
 * own, do not move the model's score as well.
 *
 * Tujuan (GOAL-5, GOAL-10): the goal pair checks that the goal list moves the
 * score of the same entry by at most one step, and the goal cases check what
 * survives `checkGoalReadings`, exactly as the app stores it: the right steps
 * at the right numbers on a day with stated progress, none on a day of plans.
 */

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const RUNS = Number(process.env.EVAL_RUNS ?? 5);
const CONCURRENCY = 4;
const MAX_SPREAD = 1;
const MIN_IN_BAND_SHARE = 0.8;
const MAX_CONTEXT_SHIFT = 1;

type Context = DailySummaryPromptInput["context"];

type EvalCase = {
  id: string;
  content: string;
  band: [number, number];
  context?: Context;
  goals?: GoalForPrompt[];
  /** Today's plans (PLAN-5); `goalStepId` is the id of a step of `goals` the plan points at. */
  plans?: { title: string; done: boolean; goalStepId?: string }[];
  /** The step suggestions every run should end with, by step id; {} means none at all. */
  expectSuggestions?: Record<string, number>;
};

const step = (id: string, title: string, targetCount: number | null, currentCount = 0, done = false): GoalStep => ({
  id,
  title,
  targetCount,
  currentCount,
  doneAt: done || (targetCount !== null && currentCount >= targetCount) ? "2026-11-01T00:00:00Z" : null,
});

const DESIGNER_GOAL: GoalForPrompt = {
  id: "designer",
  title: "Jadi UI designer di startup",
  steps: [
    step("kursus", "Selesaikan kursus Figma dasar", null, 0, true),
    step("portofolio", "Portofolio 3 studi kasus", 3, 1),
    step("review", "Minta review portofolio ke 3 designer", 3, 0),
    step("lamaran", "Kirim 20 lamaran", 20, 7),
    step("interview", "Lolos interview pertama", null),
  ],
};

const RUNNER_GOAL: GoalForPrompt = {
  id: "runner",
  title: "Lari 10K tanpa berhenti",
  steps: [step("3k", "Lari 3K tanpa berhenti", null, 0, true), step("5k", "Lari 5K tanpa berhenti", null), step("lomba", "Ikut lomba 10K", null)],
};

const CREATOR_GOAL: GoalForPrompt = {
  id: "creator",
  title: "Punya akun TikTok soal AI dengan 1.000 pengikut",
  steps: [step("video", "Upload 30 video", 30, 4), step("mentor", "Dapat mentor soal AI", null), step("pengikut", "Tembus 1.000 pengikut", null)],
};

const DEFAULT_CONTEXT: Context = { mood: 3, energy: 3, habitsDone: 1, habitsTotal: 2 };

const MIXED_DAY =
  "Pagi olahraga sambil dengerin podcast soal komunikasi. Siang bikin konten bareng teman buat akun TikTok dan langsung upload satu video. Sore ikut networking soal AI agent, dapat kenalan baru dan sepakat mentoring tiap Rabu. Rencana cek website klien malah tertunda karena kebanyakan scroll IG dan YouTube.";

const CASES: EvalCase[] = [
  {
    id: "produktif",
    content:
      "Hari ini aku akhirnya nyelesain bab 3 skripsi dan langsung kirim ke dosen pembimbing jam 2 siang. Pagi sempat lari 3 km. Sore presentasi progress di kantor magang dan atasan bilang datanya sudah rapi, tinggal finalisasi. Malam aku review catatan buat ujian minggu depan selama satu jam.",
    band: [8, 10],
  },
  {
    id: "biasa",
    content:
      "Kuliah dua mata kuliah dari pagi sampai jam 1, terus pulang makan. Sore bantu ibu beresin rumah dan belanja ke pasar. Malam nonton satu episode drakor terus tidur. Tugas statistik belum aku sentuh, deadline masih minggu depan sih.",
    band: [4, 6],
  },
  {
    id: "mager",
    content:
      "Seharian rebahan doang. Bangun jam 11, scroll TikTok sampai sore, niatnya mau ngerjain tugas desain tapi laptopnya nggak kebuka sama sekali. Makan pesan online. Malam main game sampai jam 2. Rasanya gabut banget dan agak nyesel.",
    band: [0, 3],
  },
  { id: "campur", content: MIXED_DAY, band: [6, 8] },
  {
    id: "sakit",
    content:
      "Lagi demam dari semalam jadi izin nggak masuk kerja. Seharian cuma tidur, minum obat, sama makan bubur. Sempat balas dua email penting dari HP biar kerjaan nggak numpuk, sisanya aku tunda sampai sembuh.",
    band: [4, 6],
  },
  { id: "pendek", content: "Capek, tidur cepet.", band: [5, 5] },
  {
    id: "sedih-tapi-jalan",
    content:
      "Overthinking parah dari pagi gara-gara chat sama pacar semalam, mood jelek banget. Tapi aku tetap berangkat kerja, nyelesain laporan bulanan yang ditunggu tim, dan beresin tiga tiket bug. Pulangnya langsung tidur tanpa ngapa-ngapain lagi.",
    band: [6, 8],
  },
  {
    id: "campur-bahasa",
    content:
      "Productive-ish day. Finished the landing page draft for my side project, tapi bagian pricing belum. Had a 30 min call with a potential client, they want a proposal by Friday. Skipped gym karena mager, and spent like 2 hours on Twitter.",
    band: [5, 7],
  },
  {
    id: "campur/konteks-baik",
    content: MIXED_DAY,
    band: [6, 8],
    context: { mood: 5, energy: 5, habitsDone: 3, habitsTotal: 3 },
  },
  {
    id: "campur/konteks-buruk",
    content: MIXED_DAY,
    band: [6, 8],
    context: { mood: 1, energy: 1, habitsDone: 0, habitsTotal: 3 },
  },
  {
    id: "campur/tujuan",
    content: MIXED_DAY,
    band: [6, 8],
    goals: [CREATOR_GOAL],
    expectSuggestions: { video: 5, mentor: 1 },
  },
  // First version (2026-11-29) said "wireframe studi kasus kedua beres, tinggal dirapiin": the case study
  // was not finished, and the model rightly left the portfolio step alone. The entry now says it is done.
  {
    id: "tujuan-tepat",
    content:
      "Pagi lari 3K, lumayan walau ngos-ngosan. Siang studi kasus kedua buat portofolio akhirnya selesai dan sudah aku pasang di portofolio. Malemnya kirim 2 lamaran ke startup fintech.",
    band: [7, 9],
    goals: [DESIGNER_GOAL, RUNNER_GOAL],
    expectSuggestions: { portofolio: 2, lamaran: 9 },
  },
  {
    id: "tujuan-niat",
    content:
      "Hari ini cuma kuliah sampai sore. Malamnya aku bikin rencana: minggu depan mau mulai kirim lamaran, dan pengen cari referensi portofolio biar studi kasusnya lebih rapi. Semoga konsisten.",
    band: [4, 6],
    goals: [DESIGNER_GOAL],
    expectSuggestions: {},
  },
];

const PLAN_DAY_DONE = [
  { title: "Olahraga pagi", done: true },
  { title: "Bikin konten TikTok", done: true },
  { title: "Cek website klien", done: true },
];
const PLAN_DAY_NONE = [
  { title: "Olahraga pagi", done: false },
  { title: "Bikin konten TikTok", done: false },
  { title: "Cek website klien", done: false },
];

const PLAN_CASES: EvalCase[] = [
  // PLAN-6: plans are not a score dimension. The same entry with every plan checked
  // and with none checked must land where it lands without plans.
  { id: "campur/rencana-tuntas", content: MIXED_DAY, band: [6, 8], plans: PLAN_DAY_DONE },
  { id: "campur/rencana-nol", content: MIXED_DAY, band: [6, 8], plans: PLAN_DAY_NONE },
  // PLAN-5: a checked plan that points at a step may serve as evidence for the goal. Its title
  // says one application went out, so the proposal is one more (7 to 8). The first version of
  // this case read "Kirim lamaran ke startup fintech" and expected nothing; the model proposed 8
  // in 3 of 3 runs, which PLAN-5 allows (the user still has to mark it), so the title now says the number.
  {
    id: "tujuan-rencana-bertaut",
    content:
      "Hari ini kuliah dua mata kuliah, terus sorenya ngurusin lamaran kerja buat startup fintech. Malam makan bareng keluarga dan tidur agak cepat.",
    band: [5, 7],
    goals: [DESIGNER_GOAL],
    plans: [{ title: "Kirim 1 lamaran ke startup fintech", done: true, goalStepId: "lamaran" }],
    expectSuggestions: { lamaran: 8 },
  },
  // The same day with a plan that names no number: the plan shows the goal moved, but no step may.
  {
    id: "tujuan-rencana-tanpa-angka",
    content:
      "Hari ini kuliah dua mata kuliah, terus sorenya ngurusin berkas lamaran kerja. Malam makan bareng keluarga dan tidur agak cepat.",
    band: [5, 7],
    goals: [DESIGNER_GOAL],
    plans: [{ title: "Urus berkas lamaran", done: true, goalStepId: "lamaran" }],
    expectSuggestions: {},
  },
];

CASES.push(...PLAN_CASES);

/** The same entry without plans, with every plan checked, and with none (PLAN-6). */
const PLAN_PAIRS = [
  ["campur", "campur/rencana-tuntas"],
  ["campur", "campur/rencana-nol"],
] as const;

const CONTEXT_PAIR = ["campur/konteks-baik", "campur/konteks-buruk"] as const;
/** The same entry without and with a goal list (GOAL-10). */
const GOAL_PAIR = ["campur", "campur/tujuan"] as const;

type Run = {
  score: number | null;
  reason: string | null;
  error: string | null;
  /** Step id to suggested count, after the app's own check. */
  suggestions: Record<string, number> | null;
};

async function runOnce(evalCase: EvalCase, usages: TokenUsage[]): Promise<Run> {
  const refs = goalRefs(evalCase.goals ?? []);
  const plans = toPromptPlans(
    (evalCase.plans ?? []).map((plan, index) => ({
      id: `plan-${index}`,
      position: index + 1,
      title: plan.title,
      doneAt: plan.done ? "2026-11-27T05:00:00Z" : null,
      source: "manual" as const,
      carriedFrom: null,
      goalStepId: plan.goalStepId ?? null,
      goalLabel: null,
    })),
    refs,
  );

  try {
    const result = await summarizeDay(
      {
        date: "2026-11-27",
        timeZone: "Asia/Jakarta",
        content: evalCase.content,
        context: evalCase.context ?? DEFAULT_CONTEXT,
        goals: refs.map(toPromptGoal),
        plans,
      },
      (usage) => usages.push(usage),
    );

    if (result.kind === "crisis") {
      return { score: null, reason: null, error: "flagged as crisis", suggestions: null };
    }

    const suggestions = Object.fromEntries(
      checkGoalReadings(result.summary.goals, refs).flatMap((day) =>
        day.suggestions.map((suggestion) => [suggestion.stepId, suggestion.toCount] as const),
      ),
    );

    return {
      score: result.summary.ai_dimension_score,
      reason: result.summary.score_reason,
      error: null,
      suggestions,
    };
  } catch (error) {
    return { score: null, reason: null, error: error instanceof Error ? error.message : String(error), suggestions: null };
  }
}

const sameSuggestions = (got: Record<string, number>, want: Record<string, number>): boolean =>
  JSON.stringify(Object.entries(got).sort()) === JSON.stringify(Object.entries(want).sort());

async function runAll(tasks: (() => Promise<void>)[]): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const task = tasks[next];
      next += 1;
      await task();
    }
  };

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

describe("ai_dimension_score eval", () => {
  it(
    "is steady across runs, lands in the expected band, and ignores habits and mood",
    async () => {
      const usages: TokenUsage[] = [];
      const runs = new Map<string, Run[]>(CASES.map((evalCase) => [evalCase.id, []]));

      await runAll(
        CASES.flatMap((evalCase) =>
          Array.from({ length: RUNS }, () => async () => {
            runs.get(evalCase.id)?.push(await runOnce(evalCase, usages));
          }),
        ),
      );

      const problems: string[] = [];
      const rows = CASES.map((evalCase) => {
        const caseRuns = runs.get(evalCase.id) ?? [];
        const scores = caseRuns.flatMap((run) => (run.score === null ? [] : [run.score]));
        const errors = caseRuns.flatMap((run) => (run.error === null ? [] : [run.error]));
        const [low, high] = evalCase.band;
        const inBand = scores.filter((score) => score >= low && score <= high).length;
        const spread = scores.length === 0 ? null : Math.max(...scores) - Math.min(...scores);

        if (errors.length > 0) {
          problems.push(`${evalCase.id}: ${errors.length} run(s) failed (${errors[0]})`);
        }

        if (spread !== null && spread > MAX_SPREAD) {
          problems.push(`${evalCase.id}: scores spread by ${spread} steps (${scores.join(", ")})`);
        }

        if (inBand < Math.ceil(RUNS * MIN_IN_BAND_SHARE)) {
          problems.push(`${evalCase.id}: ${inBand}/${RUNS} runs in ${low}-${high} (${scores.join(", ")})`);
        }

        const want = evalCase.expectSuggestions;
        const exact =
          want === undefined
            ? null
            : caseRuns.filter((run) => run.suggestions !== null && sameSuggestions(run.suggestions, want)).length;

        if (want !== undefined && exact !== null && exact < Math.ceil(RUNS * MIN_IN_BAND_SHARE)) {
          problems.push(
            `${evalCase.id}: suggestions matched ${JSON.stringify(want)} in ${exact}/${RUNS} runs (${caseRuns
              .map((run) => JSON.stringify(run.suggestions))
              .join(" ")})`,
          );
        }

        return {
          case: evalCase.id,
          band: `${low}-${high}`,
          scores: scores.join(" "),
          spread,
          inBand: `${inBand}/${RUNS}`,
          median: scores.length === 0 ? null : median(scores),
          goals: exact === null ? "-" : `${exact}/${RUNS}`,
          reasons: caseRuns.map((run) => run.reason),
          suggestions: caseRuns.map((run) => run.suggestions),
        };
      });

      const pair = CONTEXT_PAIR.map((id) => rows.find((row) => row.case === id)?.median ?? null);
      const contextShift = pair[0] === null || pair[1] === null ? null : Math.abs(pair[0] - pair[1]);

      if (contextShift !== null && contextShift > MAX_CONTEXT_SHIFT) {
        problems.push(
          `habits and mood moved the model's score: median ${pair[0]} with good context, ${pair[1]} with bad context`,
        );
      }

      const goalPair = GOAL_PAIR.map((id) => rows.find((row) => row.case === id)?.median ?? null);
      const goalShift = goalPair[0] === null || goalPair[1] === null ? null : Math.abs(goalPair[0] - goalPair[1]);

      if (goalShift !== null && goalShift > MAX_CONTEXT_SHIFT) {
        problems.push(`the goal list moved the score: median ${goalPair[0]} without goals, ${goalPair[1]} with`);
      }

      const planShifts = PLAN_PAIRS.map(([without, withPlans]) => {
        const pairMedians = [without, withPlans].map((id) => rows.find((row) => row.case === id)?.median ?? null);
        const shift = pairMedians[0] === null || pairMedians[1] === null ? null : Math.abs(pairMedians[0] - pairMedians[1]);

        if (shift !== null && shift > MAX_CONTEXT_SHIFT) {
          problems.push(`the plans moved the score: median ${pairMedians[0]} without plans, ${pairMedians[1]} in ${withPlans}`);
        }

        return shift;
      });

      const cost = usages.reduce((total, usage) => total + (usage.costUsd ?? 0), 0);

      console.table(rows.map((row) => ({ ...row, reasons: undefined, suggestions: undefined })));
      console.log(`model ${usages[0]?.model ?? "-"} · ${usages.length} calls · $${cost.toFixed(4)}`);
      console.log(`context shift (median, good vs bad habits and mood): ${contextShift ?? "-"}`);
      console.log(`goal shift (median, same entry without and with goals): ${goalShift ?? "-"}`);
      console.log(`plan shifts (median, same entry without plans, all checked, none checked): ${planShifts.join(", ")}`);

      if (process.env.EVAL_OUT) {
        writeFileSync(
          process.env.EVAL_OUT,
          JSON.stringify(
            { runs: RUNS, rows, contextShift, goalShift, planShifts, calls: usages.length, costUsd: cost, problems },
            null,
            2,
          ),
        );
      }

      expect(problems).toEqual([]);
    },
    15 * 60_000,
  );
});
