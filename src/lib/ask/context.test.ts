import { describe, expect, it } from "vitest";
import {
  askLeft,
  askLimit,
  askQuotaLine,
  askScopeLine,
  askWindowStart,
  buildSnippets,
  fuseHits,
  MAX_CONTEXT_CHARS,
  MAX_SNIPPET_CHARS,
  MAX_SNIPPETS,
  validSources,
} from "@/lib/ask/context";

const row = (date: string, snippet: string) => ({ entry_date: date, snippet });

describe("buildSnippets (ASK-9)", () => {
  it("meratakan spasi dan baris baru, dan membuang potongan kosong", () => {
    expect(buildSnippets([row("2026-12-01", "  lari \n\n pagi  "), row("2026-12-02", "   ")])).toEqual([
      { date: "2026-12-01", text: "lari pagi" },
    ]);
  });

  it("memotong satu potongan yang terlalu panjang", () => {
    const [snippet] = buildSnippets([row("2026-12-01", "a".repeat(MAX_SNIPPET_CHARS + 500))]);

    expect(snippet.text.length).toBeLessThanOrEqual(MAX_SNIPPET_CHARS + 3);
    expect(snippet.text.endsWith("...")).toBe(true);
  });

  it("memuat paling banyak 8 potongan", () => {
    const rows = Array.from({ length: 12 }, (_, index) => row(`2026-12-${String(index + 1).padStart(2, "0")}`, "teks"));

    expect(buildSnippets(rows)).toHaveLength(MAX_SNIPPETS);
  });

  it("menjaga total konteks, dan yang dibuang adalah yang paling lemah di belakang", () => {
    const rows = Array.from({ length: 8 }, (_, index) =>
      row(`2026-12-${String(index + 1).padStart(2, "0")}`, "x".repeat(MAX_SNIPPET_CHARS)),
    );
    const snippets = buildSnippets(rows);
    const total = snippets.reduce((sum, snippet) => sum + snippet.text.length, 0);

    expect(total).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(snippets.map((snippet) => snippet.date)).toEqual(rows.slice(0, snippets.length).map((item) => item.entry_date));
  });
});

describe("validSources (ASK-2)", () => {
  const snippets = [
    { date: "2026-12-05", text: "a" },
    { date: "2026-12-01", text: "b" },
  ];

  it("membuang tanggal yang tidak ada di hasil pencarian", () => {
    expect(validSources(["2026-12-05", "2026-11-30", "2025-01-01"], snippets)).toEqual(["2026-12-05"]);
  });

  it("tanpa pengulangan dan urut dari yang paling lama", () => {
    expect(validSources(["2026-12-05", "2026-12-01", "2026-12-05"], snippets)).toEqual(["2026-12-01", "2026-12-05"]);
  });

  it("kosong bila tidak satu pun sah", () => {
    expect(validSources(["2024-02-02"], snippets)).toEqual([]);
  });
});

describe("kuota dan cakupan (ASK-10)", () => {
  it("free: 3 per hari dan 30 hari terakhir; premium: 5 per hari dan seluruh riwayat", () => {
    expect(askLimit("free")).toBe(3);
    expect(askLimit("premium")).toBe(5);
    expect(askWindowStart("free", "2026-12-18")).toBe("2026-11-19");
    expect(askWindowStart("premium", "2026-12-18")).toBeNull();
  });

  it("sisa tidak pernah di bawah nol", () => {
    expect(askLeft("free", 0)).toBe(3);
    expect(askLeft("free", 2)).toBe(1);
    expect(askLeft("free", 9)).toBe(0);
    expect(askLeft("free", -4)).toBe(3);
  });

  it("kalimat di samping judul dan di bawah field", () => {
    expect(askQuotaLine("free", 1)).toBe("Sisa 2 dari 3 hari ini");
    expect(askQuotaLine("free", 3)).toBe("Sudah 3 dari 3 hari ini");
    expect(askScopeLine("free")).toBe("Yang dicari 30 hari terakhir. Premium mencari seluruh riwayat.");
    expect(askScopeLine("premium")).toBeNull();
  });
});

describe("fuseHits (ASK-11)", () => {
  it("satu jalur saja: urutannya tetap, teksnya tetap", () => {
    const words = [row("2026-12-05", "kata satu"), row("2026-12-01", "kata dua")];

    expect(fuseHits(words, [])).toEqual(words);
    expect(fuseHits([], words)).toEqual(words);
  });

  it("entri yang ketemu dua jalur mengalahkan yang hanya satu jalur", () => {
    const words = [row("2026-12-09", "hanya kata"), row("2026-12-01", "kata dan makna")];
    const meaning = [row("2026-12-01", "kata dan makna, lengkap")];

    expect(fuseHits(words, meaning).map((hit) => hit.entry_date)).toEqual(["2026-12-01", "2026-12-09"]);
  });

  it("satu entri tampil satu kali: potongan makna dulu, kutipan kata ditambahkan bila belum ada di dalamnya", () => {
    const meaning = [row("2026-12-01", "Badan remuk banget hari ini, pengen tidur terus.")];
    const words = [row("2026-12-01", "pengen tidur terus"), row("2026-12-02", "lain")];
    const fused = fuseHits(words, meaning);

    expect(fused.filter((hit) => hit.entry_date === "2026-12-01")).toEqual([
      { entry_date: "2026-12-01", snippet: "Badan remuk banget hari ini, pengen tidur terus." },
    ]);

    const extra = fuseHits([row("2026-12-01", "kalimat lain di entri yang sama")], meaning);

    expect(extra).toEqual([
      { entry_date: "2026-12-01", snippet: "Badan remuk banget hari ini, pengen tidur terus. ... kalimat lain di entri yang sama" },
    ]);
  });

  it("skor seimbang: yang sama-sama peringkat satu di jalurnya masing-masing, yang lebih baru lebih dulu", () => {
    const fused = fuseHits([row("2026-11-01", "kata")], [row("2026-12-01", "makna")]);

    expect(fused.map((hit) => hit.entry_date)).toEqual(["2026-12-01", "2026-11-01"]);
  });

  it("potongan kosong dibuang dan entri tanpa isi tidak muncul", () => {
    expect(fuseHits([row("2026-12-01", "   ")], [row("2026-12-02", "")])).toEqual([]);
  });

  it("dua potongan dari entri yang sama tidak menggandakan skornya per entri", () => {
    const meaning = [row("2026-12-03", "satu"), row("2026-12-03", "dua"), row("2026-12-04", "tiga")];

    expect(fuseHits([], meaning).map((hit) => hit.entry_date)).toEqual(["2026-12-03", "2026-12-04"]);
  });
});
