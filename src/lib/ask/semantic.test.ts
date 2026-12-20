import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { EMBEDDING_DIMENSIONS } from "@/config/embedding";
import {
  EMBED_BATCH_SIZE,
  findByMeaning,
  MAX_EMBED_CHUNKS_PER_QUESTION,
  MAX_MEANING_HITS,
  MIN_MEANING_SIMILARITY,
  selectMeaningHits,
  syncEntryEmbeddings,
  vectorLiteral,
  type SemanticEngine,
} from "@/lib/ask/semantic";

/**
 * The search by meaning without a database or a provider (PRD.md ASK-11 to
 * ASK-13): the rules for which pieces count, what is sent to be embedded and in
 * what order, and that a failure never reaches the question. The real database
 * is in ask-db.test.ts and the real model in semantic.eval.ts.
 */

const vec = (seed: number): number[] => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, at) => (at === 0 ? seed : 0));

type Rpc = (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>;

const clientWith = (rpc: Rpc): SupabaseClient => ({ rpc }) as unknown as SupabaseClient;

const engineWith = (embed: SemanticEngine["embed"]): SemanticEngine => ({ model: "uji/embed", embed });

/** An embedder that returns one distinct vector per text and remembers what it was given. */
function recordingEmbed() {
  const calls: string[][] = [];
  const embed: SemanticEngine["embed"] = async (texts) => {
    calls.push(texts);
    return texts.map((_, at) => vec(calls.length * 1000 + at));
  };

  return { calls, embed };
}

const longEntry = (word: string) => `${word} `.repeat(400).trim();

describe("selectMeaningHits (ASK-13)", () => {
  const row = (date: string, similarity: number) => ({ entry_date: date, snippet: `isi ${date}`, similarity });

  it("hanya yang di atas batas kemiripan, paling banyak empat, urutan dari database dijaga", () => {
    const rows = [
      row("2026-12-05", 0.9),
      row("2026-12-04", 0.8),
      row("2026-12-03", 0.7),
      row("2026-12-02", 0.6),
      row("2026-12-01", MIN_MEANING_SIMILARITY),
      row("2026-11-30", MIN_MEANING_SIMILARITY - 0.01),
    ];

    expect(selectMeaningHits(rows).map((hit) => hit.entry_date)).toEqual([
      "2026-12-05",
      "2026-12-04",
      "2026-12-03",
      "2026-12-02",
    ]);
    expect(MAX_MEANING_HITS).toBe(4);
  });

  it("semua di bawah batas: kosong, jadi model tidak perlu dipanggil", () => {
    expect(selectMeaningHits([row("2026-12-05", 0.1), row("2026-12-04", MIN_MEANING_SIMILARITY - 0.001)])).toEqual([]);
    expect(selectMeaningHits([])).toEqual([]);
  });

  it("tidak membawa angka kemiripan ke luar", () => {
    expect(Object.keys(selectMeaningHits([row("2026-12-05", 0.9)])[0]).sort()).toEqual(["entry_date", "snippet"]);
  });
});

describe("vectorLiteral", () => {
  it("menulis vektor seperti yang dibaca Postgres", () => {
    expect(vectorLiteral([0.5, -1, 0])).toBe("[0.5,-1,0]");
  });
});

describe("syncEntryEmbeddings (ASK-12)", () => {
  const pendingRow = (id: string, date: string, content: string) => ({
    entry_id: id,
    entry_date: date,
    entry_content: content,
    entry_hash: `hash-${id}`,
  });

  it("memotong tiap entri, memvektorkan semua potongan, dan menyimpan per entri dengan hash dan modelnya", async () => {
    const stored: Record<string, unknown>[] = [];
    const admin = clientWith(async (name, args) => {
      if (name === "entries_needing_embedding") {
        expect(args).toMatchObject({ p_user: "u1", p_model: "uji/embed", p_since: "2026-11-21" });

        return { data: [pendingRow("e1", "2026-12-02", "Lari pagi."), pendingRow("e2", "2026-12-01", "Nugas seharian.")], error: null };
      }

      stored.push(args);

      return { data: true, error: null };
    });
    const { calls, embed } = recordingEmbed();

    const count = await syncEntryEmbeddings({ admin, userId: "u1", since: "2026-11-21", engine: engineWith(embed) });

    expect(count).toBe(2);
    expect(calls).toEqual([["Lari pagi.", "Nugas seharian."]]);
    expect(stored).toHaveLength(2);
    expect(stored[0]).toMatchObject({ p_entry: "e1", p_user: "u1", p_hash: "hash-e1", p_model: "uji/embed" });
    expect(stored[0].p_chunks).toEqual([{ index: 0, start: 0, end: 10, embedding: vectorLiteral(vec(1000)) }]);
    // Each entry gets its own vector, not its neighbour's.
    expect(stored[1].p_chunks).toEqual([{ index: 0, start: 0, end: 15, embedding: vectorLiteral(vec(1001)) }]);
  });

  it("tidak ada yang perlu dikerjakan: tidak memanggil penyedia", async () => {
    const admin = clientWith(async () => ({ data: [], error: null }));
    const embed = vi.fn();

    expect(await syncEntryEmbeddings({ admin, userId: "u1", since: null, engine: engineWith(embed) })).toBe(0);
    expect(embed).not.toHaveBeenCalled();
  });

  it("entri tanpa isi yang bisa dipotong dilewati", async () => {
    const admin = clientWith(async (name) => ({ data: name === "entries_needing_embedding" ? [pendingRow("e1", "2026-12-02", "  \n ")] : true, error: null }));
    const embed = vi.fn();

    expect(await syncEntryEmbeddings({ admin, userId: "u1", since: null, engine: engineWith(embed) })).toBe(0);
    expect(embed).not.toHaveBeenCalled();
  });

  it("batas potongan per pertanyaan: entri utuh atau tidak sama sekali, entri baru dulu, batch per 24 berjalan serentak", async () => {
    // Each long entry is 4 or more pieces, so the cap falls between entries.
    const entries = Array.from({ length: 30 }, (_, at) => pendingRow(`e${at}`, `2026-11-${String(30 - at).padStart(2, "0")}`, longEntry(`kata${at}`)));
    const stored: string[] = [];
    const admin = clientWith(async (name, args) => {
      if (name === "entries_needing_embedding") {
        return { data: entries, error: null };
      }

      stored.push(String(args.p_entry));

      return { data: true, error: null };
    });
    const { calls, embed } = recordingEmbed();

    await syncEntryEmbeddings({ admin, userId: "u1", since: null, engine: engineWith(embed) });

    const sent = calls.flat().length;

    expect(sent).toBeLessThanOrEqual(MAX_EMBED_CHUNKS_PER_QUESTION);
    expect(sent).toBeGreaterThan(MAX_EMBED_CHUNKS_PER_QUESTION - 10);
    expect(calls.every((batch) => batch.length <= EMBED_BATCH_SIZE)).toBe(true);
    expect(calls.length).toBeGreaterThan(1);
    // The newest come first, and the oldest are left for the next question.
    expect(stored[0]).toBe("e0");
    expect(stored).not.toContain("e29");
  });

  it("entri berubah saat vektornya dibuat: tidak dihitung tersimpan", async () => {
    const admin = clientWith(async (name) =>
      name === "entries_needing_embedding"
        ? { data: [pendingRow("e1", "2026-12-02", "Lari pagi.")], error: null }
        : { data: false, error: null },
    );

    expect(await syncEntryEmbeddings({ admin, userId: "u1", since: null, engine: engineWith(recordingEmbed().embed) })).toBe(0);
  });

  it("jumlah vektor dari penyedia tidak sama dengan potongan: ditolak, tidak ada yang disimpan", async () => {
    const rpc = vi.fn<Rpc>(async (name) => ({
      data: name === "entries_needing_embedding" ? [pendingRow("e1", "2026-12-02", "Lari pagi.")] : true,
      error: null,
    }));

    await expect(
      syncEntryEmbeddings({ admin: clientWith(rpc), userId: "u1", since: null, engine: engineWith(async () => []) }),
    ).rejects.toThrow(/different number/);
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["entries_needing_embedding"]);
  });
});

describe("findByMeaning (ASK-11, ASK-13)", () => {
  const rowsFor = (similarity: number) => [{ entry_date: "2026-12-01", snippet: "Badan remuk banget.", similarity }];

  it("mencari dengan vektor pertanyaan, model yang sama, dan batas awal plan, memakai sesi pembaca", async () => {
    const reader = vi.fn<Rpc>(async () => ({ data: rowsFor(0.8), error: null }));
    const admin = clientWith(async () => ({ data: [], error: null }));
    const { embed } = recordingEmbed();

    const hits = await findByMeaning({
      reader: clientWith(reader),
      admin,
      userId: "u1",
      question: "kapan aku capek banget",
      since: "2026-11-21",
      engine: engineWith(embed),
    });

    expect(hits).toEqual([{ entry_date: "2026-12-01", snippet: "Badan remuk banget." }]);
    expect(reader).toHaveBeenCalledWith("search_entry_chunks", {
      p_embedding: vectorLiteral(vec(1000)),
      p_model: "uji/embed",
      p_since: "2026-11-21",
      p_limit: MAX_MEANING_HITS * 2,
    });
  });

  it("penyedia gagal: daftar kosong, pertanyaan tidak gagal, dan yang dicatat hanya jenis kegagalannya", async () => {
    const logged: unknown[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
      logged.push(args);
    });
    const reader = vi.fn<Rpc>(async () => ({ data: rowsFor(0.9), error: null }));
    const failing = async () => {
      throw new Error("OpenRouter refused the request (500): isi diary sangat rahasia");
    };

    const hits = await findByMeaning({
      reader: clientWith(reader),
      admin: clientWith(async () => ({ data: [], error: null })),
      userId: "u1",
      question: "kapan aku capek banget",
      since: null,
      engine: engineWith(failing),
    });
    spy.mockRestore();

    expect(hits).toEqual([]);
    expect(reader).not.toHaveBeenCalled();
    expect(JSON.stringify(logged)).not.toContain("rahasia");
    expect(JSON.stringify(logged)).not.toContain("capek");
  });

  it("membuat vektor gagal tetapi pertanyaan bisa divektorkan: yang sudah ada tetap dicari", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reader = vi.fn<Rpc>(async () => ({ data: rowsFor(0.8), error: null }));
    const admin = clientWith(async () => ({ data: null, error: { message: "boom" } }));

    const hits = await findByMeaning({
      reader: clientWith(reader),
      admin,
      userId: "u1",
      question: "kapan aku capek banget",
      since: null,
      engine: engineWith(recordingEmbed().embed),
    });
    spy.mockRestore();

    expect(hits).toHaveLength(1);
  });

  it("pencarian di database gagal: kosong, bukan error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const reader = clientWith(async () => ({ data: null, error: { message: "boom" } }));

    const hits = await findByMeaning({
      reader,
      admin: clientWith(async () => ({ data: [], error: null })),
      userId: "u1",
      question: "kapan aku capek banget",
      since: null,
      engine: engineWith(recordingEmbed().embed),
    });
    spy.mockRestore();

    expect(hits).toEqual([]);
  });

  it("memberi tahu pemakaian token ke pencatat", async () => {
    const usages: unknown[] = [];
    const embed: SemanticEngine["embed"] = async (texts, onUsage) => {
      onUsage?.({ model: "uji/embed", promptTokens: 7, completionTokens: 0, costUsd: 0.0000001 });

      return texts.map(() => vec(1));
    };

    await findByMeaning({
      reader: clientWith(async () => ({ data: [], error: null })),
      admin: clientWith(async () => ({ data: [], error: null })),
      userId: "u1",
      question: "kapan aku capek banget",
      since: null,
      engine: engineWith(embed),
      onUsage: (usage) => usages.push(usage),
    });

    expect(usages).toEqual([{ model: "uji/embed", promptTokens: 7, completionTokens: 0, costUsd: 0.0000001 }]);
  });
});
