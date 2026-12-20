import { describe, expect, it } from "vitest";
import { gapLine, learnStep, nextReviewLine, questionCount, reviewDeck, type DeckMaterial, type DeckQuestion } from "./deck";

const today = "2026-12-16";

const materials: DeckMaterial[] = [
  { id: "bab3", title: "Bab 3 Make It Stick", status: "active" },
  { id: "sql", title: "Dasar SQL: JOIN", status: "active" },
  { id: "foto", title: "Fotosintesis", status: "draft" },
  { id: "maja", title: "Sejarah Majapahit", status: "active" },
  { id: "eko", title: "Pengantar Ekonomi Mikro", status: "active" },
];

function q(materialId: string, position: number, step: number, dueDate: string | null, prompt = `${materialId}-${position}`): DeckQuestion {
  return { materialId, position, prompt, step, dueDate };
}

const questions: DeckQuestion[] = [
  q("bab3", 2, 2, today, "Apa bedanya latihan berjarak dengan kebut semalam?"),
  q("bab3", 1, 1, "2026-12-14", "Kenapa menguji diri lebih kuat daripada membaca ulang?"),
  q("bab3", 3, 3, "2026-12-30"),
  q("sql", 1, 0, today, "Kapan LEFT JOIN berbeda dari INNER JOIN?"),
  q("sql", 2, 0, today),
  q("maja", 1, 2, "2026-12-18"),
  q("maja", 2, 2, "2026-12-18"),
  q("eko", 1, 5, null),
];

describe("deret catatan Review hari ini (DESIGN §20)", () => {
  it("satu catatan per materi yang jatuh tempo, urut seperti daftar materi", () => {
    expect(reviewDeck(materials, questions, today)).toEqual([
      {
        id: "bab3",
        title: "Bab 3 Make It Stick",
        dueCount: 2,
        gapDays: 3,
        firstPrompt: "Kenapa menguji diri lebih kuat daripada membaca ulang?",
      },
      { id: "sql", title: "Dasar SQL: JOIN", dueCount: 2, gapDays: 1, firstPrompt: "Kapan LEFT JOIN berbeda dari INNER JOIN?" },
    ]);
  });

  it("pertanyaan yang terlambat ikut dihitung, yang besok tidak", () => {
    const [note] = reviewDeck([materials[0]], [q("bab3", 1, 0, "2026-12-10"), q("bab3", 2, 0, "2026-12-17")], today);
    expect(note.dueCount).toBe(1);
  });

  it("draf dan materi yang selesai tidak punya catatan", () => {
    const deck = reviewDeck(materials, [...questions, q("foto", 1, 0, today)], today);
    expect(deck.map((note) => note.id)).toEqual(["bab3", "sql"]);
  });

  it("kosong bila tidak ada yang jatuh tempo", () => {
    expect(reviewDeck(materials, [q("maja", 1, 2, "2026-12-18")], today)).toEqual([]);
  });

  it("menulis jarak dan jumlah sebagai kalimat pendek", () => {
    expect(gapLine(3)).toBe("Jarak sekarang 3 hari");
    expect(questionCount(5)).toBe("5 pertanyaan");
  });
});

describe("kalimat review berikutnya", () => {
  it("menyebut hari dan materinya", () => {
    expect(nextReviewLine(materials, questions, today)).toBe("Jumat, 18 Desember ada 2 lagi dari Sejarah Majapahit.");
  });

  it("menulis besok dan jumlah materi bila lebih dari satu", () => {
    const tomorrow = [q("bab3", 1, 0, "2026-12-17"), q("sql", 1, 0, "2026-12-17"), q("sql", 2, 0, "2026-12-17")];
    expect(nextReviewLine(materials, tomorrow, today)).toBe("Besok ada 3 lagi dari 2 materi.");
  });

  it("tidak ada kalimat bila tidak ada jadwal setelah hari ini", () => {
    expect(nextReviewLine(materials, [q("bab3", 1, 0, today), q("eko", 1, 5, null)], today)).toBeNull();
  });

  it("mengabaikan materi yang tidak ada di daftar", () => {
    expect(nextReviewLine(materials, [q("hilang", 1, 0, "2026-12-17")], today)).toBeNull();
  });
});

describe("langkah materi (DESIGN §15.8)", () => {
  it("draf di Jelaskan, aktif di Review, selesai melewati ketiganya", () => {
    expect(learnStep("draft")).toBe(2);
    expect(learnStep("due")).toBe(3);
    expect(learnStep("waiting")).toBe(3);
    expect(learnStep("finished")).toBe(4);
  });
});
