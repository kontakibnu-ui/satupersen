/**
 * The words of mood and energy (MOOD-1): five steps each, from the heaviest to
 * the lightest. One list, so Hari Ini and the Riwayat of a past day (DIARY-5)
 * call the same value by the same word.
 */

export const MOOD_WORDS = ["Berat", "Kurang", "Biasa", "Baik", "Senang"] as const;
export const ENERGY_WORDS = ["Habis", "Lelah", "Cukup", "Segar", "Penuh"] as const;

export type Feeling = "mood" | "energy";

/** The word for a chosen mood or energy (1 to 5), or null when none is chosen or the value is out of range. */
export function feelingWord(field: Feeling, value: number | null): string | null {
  if (value === null) {
    return null;
  }

  return (field === "mood" ? MOOD_WORDS : ENERGY_WORDS)[value - 1] ?? null;
}

/** "Baik · Segar", or the one word that is set, or null when neither is (DESIGN.md §21.4). */
export function feelingLine(mood: number | null, energy: number | null): string | null {
  const words = [feelingWord("mood", mood), feelingWord("energy", energy)].filter((word): word is string => word !== null);

  return words.length === 0 ? null : words.join(" · ");
}
