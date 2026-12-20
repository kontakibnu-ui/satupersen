import { describe, expect, it } from "vitest";
import {
  CHUNK_OVERLAP_CHARS,
  CHUNK_TARGET_CHARS,
  chunkEntry,
  MAX_CHUNK_CHARS,
  MAX_CHUNKS_PER_ENTRY,
} from "@/lib/ask/chunks";

const sentence = (n: number) => `Hari ke-${n} aku jalan kaki ke kampus lalu makan siang bareng teman-teman.`;
const longParagraph = Array.from({ length: 30 }, (_, n) => sentence(n)).join(" ");

/** The code points of the entry that no piece covers, ignoring white space. */
function uncovered(content: string, pieces: { start: number; end: number }[]): number[] {
  const chars = Array.from(content);

  return chars
    .map((char, position) => ({ char, position }))
    .filter(({ char, position }) => !/\s/u.test(char) && !pieces.some((piece) => position >= piece.start && position < piece.end))
    .map(({ position }) => position);
}

describe("chunkEntry (ASK-12)", () => {
  it("tulisan kosong atau hanya spasi tidak menghasilkan potongan", () => {
    expect(chunkEntry("")).toEqual([]);
    expect(chunkEntry("  \n \t ")).toEqual([]);
  });

  it("tulisan pendek menjadi satu potongan tanpa spasi di ujung, dengan posisi yang benar", () => {
    const chunks = chunkEntry("  Hari ini capek banget.\n");

    expect(chunks).toEqual([{ index: 0, start: 2, end: 24, text: "Hari ini capek banget." }]);
  });

  it("satu paragraf panjang dipotong di akhir kalimat, tiap potongan tidak lebih dari batas, tanpa ada yang hilang", () => {
    const chunks = chunkEntry(longParagraph);

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((chunk) => Array.from(chunk.text).length <= MAX_CHUNK_CHARS)).toBe(true);
    expect(chunks.map((chunk) => chunk.index)).toEqual(chunks.map((_, index) => index));
    expect(chunks[0].start).toBe(0);
    expect(chunks.at(-1)?.end).toBe(Array.from(longParagraph).length);
    expect(uncovered(longParagraph, chunks)).toEqual([]);
    // Cut at the end of a sentence, so every piece but the last ends on a full stop.
    expect(chunks.slice(0, -1).every((chunk) => chunk.text.endsWith("."))).toBe(true);
  });

  it("di dalam paragraf, potongan berikutnya mengulang sedikit ekor potongan sebelumnya", () => {
    const chunks = chunkEntry(longParagraph);

    for (let index = 1; index < chunks.length; index += 1) {
      const overlap = chunks[index - 1].end - chunks[index].start;

      expect(overlap).toBeGreaterThan(0);
      expect(overlap).toBeLessThanOrEqual(CHUNK_OVERLAP_CHARS + 1);
    }
  });

  it("potongan tidak dimulai di tengah kata", () => {
    const chars = Array.from(longParagraph);

    for (const chunk of chunkEntry(longParagraph)) {
      expect(chunk.start === 0 || /\s/u.test(chars[chunk.start - 1])).toBe(true);
      expect(/\s/u.test(chunk.text[0])).toBe(false);
    }
  });

  it("paragraf yang dipisah baris kosong dipotong di sana tanpa tumpang", () => {
    const first = "Pagi ini lari bareng Rani. ".repeat(20).trim();
    const second = "Sore harinya belajar kalkulus sampai malam. ".repeat(12).trim();
    const chunks = chunkEntry(`${first}\n\n${second}`);

    expect(chunks).toHaveLength(2);
    expect(chunks[0].text).toBe(first);
    expect(chunks[1].text).toBe(second);
    expect(chunks[1].start).toBe(chunks[0].end + 2);
  });

  it("paragraf pendek digabung selama muat dalam satu potongan", () => {
    const chunks = chunkEntry(["Satu.", "Dua.", "Tiga.", "x".repeat(900)].join("\n\n"));

    expect(chunks[0].text).toBe("Satu.\n\nDua.\n\nTiga.");
  });

  it("satu kata raksasa tanpa spasi dipotong juga, dan semuanya tertutup", () => {
    const word = "a".repeat(2000);
    const chunks = chunkEntry(word);

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks.every((chunk) => Array.from(chunk.text).length <= MAX_CHUNK_CHARS)).toBe(true);
    expect(uncovered(word, chunks)).toEqual([]);
  });

  it("posisi dihitung per karakter Unicode (emoji = satu), bukan per unit UTF-16", () => {
    const content = `${"😀".repeat(5)} halo ${sentence(1).repeat(14)}`;
    const chunks = chunkEntry(content);
    const chars = Array.from(content);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].start).toBe(0);

    for (const chunk of chunks) {
      expect(chars.slice(chunk.start, chunk.end).join("")).toBe(chunk.text);
    }

    // An emoji counts one position, so the content is shorter in code points than in UTF-16 units.
    expect(chars.length).toBeLessThan(content.length);
    expect(chunks.at(-1)?.end).toBe(chars.length);
  });

  it("tulisan 5000 karakter tidak melewati batas jumlah potongan", () => {
    const chunks = chunkEntry(longParagraph.repeat(4).slice(0, 5000));

    expect(chunks.length).toBeLessThanOrEqual(MAX_CHUNKS_PER_ENTRY);
    expect(chunks.length).toBeGreaterThanOrEqual(5000 / CHUNK_TARGET_CHARS);
  });

  it("hasilnya sama setiap kali (vektor lama tetap cocok dengan potongan yang sama)", () => {
    expect(chunkEntry(longParagraph)).toEqual(chunkEntry(longParagraph));
  });
});
