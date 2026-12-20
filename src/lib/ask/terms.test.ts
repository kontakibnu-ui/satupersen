import { describe, expect, it } from "vitest";
import { extractSearchTerms } from "@/lib/ask/terms";

describe("extractSearchTerms (ASK-9)", () => {
  it("membuang kata tanya, kata ganti, dan pengisi pertanyaan", () => {
    expect(extractSearchTerms("Kapan terakhir aku olahraga?")).toEqual(["olahraga"]);
    expect(extractSearchTerms("Apa yang aku tulis tentang Bandung dan keluarga?")).toEqual(["bandung", "keluarga"]);
  });

  it("memakai huruf kecil, tanpa tanda baca, dan tanpa kata yang berulang", () => {
    expect(extractSearchTerms("KALKULUS, kalkulus! Kalkulus?")).toEqual(["kalkulus"]);
  });

  it("menjaga urutan kata dalam pertanyaan", () => {
    expect(extractSearchTerms("ujian kalkulus bersama Rani")).toEqual(["ujian", "kalkulus", "bersama", "rani"]);
  });

  it("membuang kata pendek, tetapi angka dua digit boleh jadi kata kunci", () => {
    expect(extractSearchTerms("ke gym 10 kali")).toEqual(["gym", "10"]);
    expect(extractSearchTerms("a b 5")).toEqual([]);
  });

  it("memahami pertanyaan berbahasa Inggris dan campuran", () => {
    expect(extractSearchTerms("What did I write about my thesis?")).toEqual(["thesis"]);
    expect(extractSearchTerms("kapan terakhir aku meeting dengan dosen pembimbing?")).toEqual([
      "meeting",
      "dosen",
      "pembimbing",
    ]);
  });

  it("kosong bila pertanyaan hanya berisi pengisi", () => {
    expect(extractSearchTerms("Apa yang pernah aku tulis?")).toEqual([]);
    expect(extractSearchTerms("???")).toEqual([]);
  });

  it("membatasi jumlah kata kunci", () => {
    const question = Array.from({ length: 30 }, (_, index) => `topik${index}`).join(" ");

    expect(extractSearchTerms(question)).toHaveLength(12);
  });

  it("tidak membawa tanda kutip atau sintaks pencarian ke hasil", () => {
    expect(extractSearchTerms(`'; drop table x; -- a & b | !c`)).toEqual(["drop", "table"]);
  });
});
