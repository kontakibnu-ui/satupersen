import type { DateKey } from "@/lib/dates";
import { FINISHED_STEP, isDue, REVIEW_GAPS, reviewDayLabel, type MaterialState } from "@/lib/study/schedule";

/**
 * What the sticky notes of "Review hari ini" on /learn show (DESIGN.md §20):
 * one note per material with questions due today, in the order the materials
 * are listed. Everything here is read from the schedule the code keeps
 * (LEARN-3); nothing is guessed.
 */

export type DeckQuestion = {
  materialId: string;
  position: number;
  prompt: string;
  step: number;
  dueDate: DateKey | null;
};

export type DeckMaterial = { id: string; title: string; status: "draft" | "active" };

export type DeckNote = {
  id: string;
  title: string;
  dueCount: number;
  /** The shortest gap among the due questions, in days: where the material stands on 1, 3, 7, 14, 30. */
  gapDays: number;
  /** The first card of the session, which runs in position order. */
  firstPrompt: string;
};

export function reviewDeck(materials: DeckMaterial[], questions: DeckQuestion[], today: DateKey): DeckNote[] {
  const notes: DeckNote[] = [];

  for (const material of materials) {
    if (material.status !== "active") {
      continue;
    }

    const due = questions
      .filter((question) => question.materialId === material.id && isDue(question.dueDate, today))
      .filter((question) => question.step >= 0 && question.step < FINISHED_STEP)
      .sort((a, b) => a.position - b.position);

    if (due.length === 0) {
      continue;
    }

    const lowestStep = Math.min(...due.map((question) => question.step));

    notes.push({
      id: material.id,
      title: material.title,
      dueCount: due.length,
      gapDays: REVIEW_GAPS[lowestStep],
      firstPrompt: due[0].prompt,
    });
  }

  return notes;
}

/** "Jarak sekarang 3 hari", the line under the count on a note. */
export function gapLine(gapDays: number): string {
  return `Jarak sekarang ${gapDays} hari`;
}

/** "5 pertanyaan", the aside of the "Review hari ini" head. */
export function questionCount(count: number): string {
  return `${count} pertanyaan`;
}

/**
 * The next day with reviews after today, as one quiet line under the button:
 * "Besok ada 4 lagi dari Sejarah Majapahit." or "Jumat, 18 Desember ada 6 lagi
 * dari 2 materi." Null when nothing is scheduled after today.
 */
export function nextReviewLine(materials: DeckMaterial[], questions: DeckQuestion[], today: DateKey): string | null {
  const active = new Map(materials.filter((material) => material.status === "active").map((material) => [material.id, material.title]));
  const later = questions.filter(
    (question): question is DeckQuestion & { dueDate: DateKey } =>
      question.dueDate !== null && question.dueDate > today && active.has(question.materialId),
  );

  if (later.length === 0) {
    return null;
  }

  const day = later.map((question) => question.dueDate).sort()[0];
  const onDay = later.filter((question) => question.dueDate === day);
  const materialIds = [...new Set(onDay.map((question) => question.materialId))];
  const label = reviewDayLabel(day, today);
  const when = label.charAt(0).toUpperCase() + label.slice(1);
  const from = materialIds.length === 1 ? active.get(materialIds[0]) : `${materialIds.length} materi`;

  return `${when} ada ${onDay.length} lagi dari ${from}.`;
}

/**
 * Which of the three steps (Tempel bahan, Jelaskan, Review) a material is on,
 * 1-based: a draft is at step 2, an active material at step 3, and a finished
 * one is past all three (4). Shared by the steps on a material's page and the
 * small marks on its row in Materimu (DESIGN.md §15.8, §20).
 */
export function learnStep(state: MaterialState["kind"]): 2 | 3 | 4 {
  return state === "draft" ? 2 : state === "finished" ? 4 : 3;
}

export const LEARN_STEP_LABELS = ["Tempel bahan", "Jelaskan", "Review"] as const;
