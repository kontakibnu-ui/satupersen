import { describe, expect, it } from "vitest";
import { feelingLine, feelingWord } from "@/lib/feelings";

describe("feelingWord", () => {
  it("memberi kata dari langkah 1 sampai 5", () => {
    expect([1, 2, 3, 4, 5].map((value) => feelingWord("mood", value))).toEqual(["Berat", "Kurang", "Biasa", "Baik", "Senang"]);
    expect([1, 2, 3, 4, 5].map((value) => feelingWord("energy", value))).toEqual(["Habis", "Lelah", "Cukup", "Segar", "Penuh"]);
  });

  it("null bila belum dipilih atau di luar rentang", () => {
    expect(feelingWord("mood", null)).toBeNull();
    expect(feelingWord("mood", 0)).toBeNull();
    expect(feelingWord("energy", 6)).toBeNull();
  });
});

describe("feelingLine (DIARY-5)", () => {
  it("menggabungkan mood dan energi, atau satu kata saja, atau tidak ada", () => {
    expect(feelingLine(4, 3)).toBe("Baik · Cukup");
    expect(feelingLine(4, null)).toBe("Baik");
    expect(feelingLine(null, 5)).toBe("Penuh");
    expect(feelingLine(null, null)).toBeNull();
  });
});
