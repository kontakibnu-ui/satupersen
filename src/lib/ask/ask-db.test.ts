import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { TokenUsage } from "@/lib/ai/openrouter";
import type { AskAnswer } from "@/lib/ai/schemas";
import { EMBEDDING_DIMENSIONS } from "@/config/embedding";
import { answerQuestion } from "@/lib/ask/answer";
import { chunkEntry } from "@/lib/ask/chunks";
import { vectorLiteral, type SemanticEngine } from "@/lib/ask/semantic";

/**
 * Tanya diary-mu in the real database (PRD.md ASK-1 to ASK-10): the search only
 * ever returns the caller's own entries, the index follows the entry, the quota
 * holds under concurrency, and answerQuestion keeps its promises with a stand-in
 * model (the real model is tried by hand and noted in TASKS.md 7.6).
 *
 * Runs only against the local Supabase stack, like src/lib/plans-db.test.ts:
 * LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY, LOCAL_SUPABASE_SERVICE_KEY.
 */

const url = process.env.LOCAL_SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY as string;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY as string;

async function isReachable(): Promise<boolean> {
  if (!url || !anonKey || !serviceKey) {
    return false;
  }

  try {
    const response = await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch {
    return false;
  }
}

const stackIsUp = await isReachable();

const headers = (key: string, token?: string) => ({
  apikey: key,
  Authorization: `Bearer ${token ?? key}`,
  "Content-Type": "application/json",
});

type Reply = { status: number; body: unknown };

async function call(method: string, path: string, key: string, token: string | undefined, payload?: unknown): Promise<Reply> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    method,
    headers: { ...headers(key, token), Prefer: "return=representation" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });

  return { status: response.status, body: (await response.json().catch(() => null)) as unknown };
}

const asServer = {
  get: (path: string) => call("GET", path, serviceKey, undefined),
  post: (path: string, payload: unknown) => call("POST", path, serviceKey, undefined, payload),
  patch: (path: string, payload: unknown) => call("PATCH", path, serviceKey, undefined, payload),
  del: (path: string) => call("DELETE", path, serviceKey, undefined),
  rpc: (name: string, payload: unknown) => call("POST", `rpc/${name}`, serviceKey, undefined, payload),
};

const stamp = Date.now();
const password = "RahasiaUji123!";
const today = "2026-12-18";

type TestUser = { email: string; id: string; token: string };
const users: Record<"a" | "b" | "c" | "d" | "e", TestUser> = {
  a: { email: `ask-a-${stamp}@example.com`, id: "", token: "" },
  b: { email: `ask-b-${stamp}@example.com`, id: "", token: "" },
  c: { email: `ask-c-${stamp}@example.com`, id: "", token: "" },
  d: { email: `ask-d-${stamp}@example.com`, id: "", token: "" },
  e: { email: `ask-e-${stamp}@example.com`, id: "", token: "" },
};

async function makeUser(user: TestUser): Promise<void> {
  const created = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: headers(serviceKey),
    body: JSON.stringify({ email: user.email, password, email_confirm: true }),
  });

  if (!created.ok) {
    throw new Error(`Gagal membuat user uji: ${created.status}`);
  }

  user.id = ((await created.json()) as { id: string }).id;

  const signedIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: headers(anonKey),
    body: JSON.stringify({ email: user.email, password }),
  });

  user.token = ((await signedIn.json()) as { access_token: string }).access_token;
}

const readerFor = (user: TestUser): SupabaseClient =>
  createClient(url as string, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${user.token}` } },
  });

const search = (user: TestUser, terms: string[], since: string | null = null) =>
  call("POST", "rpc/search_entries", anonKey, user.token, { p_terms: terms, p_since: since, p_limit: 8 });

type Hit = { entry_date: string; snippet: string; matched: number };

const writeEntry = (user: TestUser, date: string, content: string) =>
  asServer.post("entries", { user_id: user.id, date, content });

async function clearGate(user: TestUser): Promise<void> {
  await asServer.del(`rate_limits?user_id=eq.${user.id}`);
  await asServer.del(`ask_usage?user_id=eq.${user.id}`);
  await asServer.del(`ai_usage?user_id=eq.${user.id}`);
}

const fakeAnswer = (overrides: Partial<AskAnswer> = {}): AskAnswer => ({
  answer: "Dari yang kutemukan, kamu olahraga pada 1 Desember.",
  found: true,
  sources: ["2026-12-01"],
  risk_flag: false,
  language: "id",
  ...overrides,
});

describe.skipIf(!stackIsUp)("Tanya diary-mu di database sungguhan (ASK)", () => {
  beforeAll(async () => {
    // answerQuestion talks to the rate limit and the usage meter with the service role.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url as string);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKey);
    // The word search is what the older tests below prove; the meaning search has its own block.
    vi.stubEnv("AI_MODEL_EMBED", "");

    await makeUser(users.a);
    await makeUser(users.b);
    await makeUser(users.c);
    await makeUser(users.d);
    await makeUser(users.e);

    await writeEntry(users.a, "2026-12-01", "Hari ini aku olahraga pagi di lapangan bersama Rani, lari lima kilometer. Sorenya belajar kalkulus.");
    await writeEntry(users.a, "2026-12-05", "Nugas seharian. Makan nasi goreng di kantin. Tidak sempat berolahraga, badan terasa kaku.");
    await writeEntry(users.a, "2026-12-10", "Pergi ke Bandung naik kereta bersama keluarga. Makan batagor enak sekali.");
    await writeEntry(users.a, "2026-10-20", "Waktu itu aku olahraga renang di kolam kampus. Lama sekali tidak berenang.");
    await writeEntry(users.a, "2026-12-13", "");
    await writeEntry(users.b, "2026-12-02", "Rahasia user B: olahraga malam dan jalan-jalan ke Bandung juga.");
  });

  afterAll(async () => {
    vi.unstubAllEnvs();

    for (const user of Object.values(users)) {
      if (user.id) {
        await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: headers(serviceKey) });
      }
    }
  });

  describe("pencarian dan isolasi (ASK-1, ASK-9, PRD §7)", () => {
    it("menemukan entri lewat kata dasarnya, yang cocok paling banyak di atas, tanpa entri kosong", async () => {
      const { status, body } = await search(users.a, ["olahraga"]);
      const hits = body as Hit[];

      expect(status).toBe(200);
      expect(hits.map((hit) => hit.entry_date)).toEqual(["2026-12-05", "2026-12-01", "2026-10-20"]);
      expect(hits[0].snippet).toContain("berolahraga");
      expect(hits[0].snippet).not.toContain("§§");
    });

    it("entri user lain tidak pernah ikut, walau katanya sama persis", async () => {
      const a = (await search(users.a, ["olahraga", "bandung"])).body as Hit[];
      const b = (await search(users.b, ["olahraga", "bandung"])).body as Hit[];

      expect(a.every((hit) => !hit.snippet.includes("Rahasia user B"))).toBe(true);
      expect(b.map((hit) => hit.entry_date)).toEqual(["2026-12-02"]);
      expect(b[0].snippet).toContain("Rahasia user B");

      expect(((await search(users.c, ["olahraga", "bandung"])).body as Hit[])).toEqual([]);
    });

    it("tanpa login, fungsi pencarian ditolak", async () => {
      const reply = await call("POST", "rpc/search_entries", anonKey, undefined, { p_terms: ["olahraga"], p_since: null, p_limit: 8 });

      expect(reply.status).toBeGreaterThanOrEqual(400);
    });

    it("batas awal (30 hari untuk free) menyingkirkan entri yang lebih lama", async () => {
      const hits = (await search(users.a, ["olahraga"], "2026-11-19")).body as Hit[];

      expect(hits.map((hit) => hit.entry_date)).toEqual(["2026-12-05", "2026-12-01"]);
    });

    it("hanya entri yang memuat paling tidak separuh kata kunci yang ikut", async () => {
      const hits = (await search(users.a, ["olahraga", "kalkulus", "bandung", "renang"])).body as Hit[];

      // Dua dari empat kata: hanya 2026-12-01 (olahraga + kalkulus) dan 2026-10-20 (olahraga + renang).
      expect(hits.map((hit) => hit.entry_date).sort()).toEqual(["2026-10-20", "2026-12-01"]);
      expect(hits.every((hit) => hit.matched === 2)).toBe(true);
    });

    it("kata kunci kosong atau berisi sintaks pencarian tidak merusak apa pun", async () => {
      expect(((await search(users.a, [])).body as Hit[])).toEqual([]);

      const odd = await search(users.a, ["'; drop table entries; --", "a & b | !c", "\\"]);
      expect(odd.status).toBe(200);
      expect((await asServer.get("entries?select=id&limit=1")).status).toBe(200);
    });
  });

  describe("indeks mengikuti entri (ASK-8)", () => {
    it("diedit: kata baru ketemu dan kata lama tidak; dihapus: tidak ketemu lagi", async () => {
      await writeEntry(users.c, "2026-12-03", "Mencoba memanah di lapangan kampus.");
      expect(((await search(users.c, ["memanah"])).body as Hit[]).map((hit) => hit.entry_date)).toEqual(["2026-12-03"]);

      await asServer.patch(`entries?user_id=eq.${users.c.id}&date=eq.2026-12-03`, { content: "Hari ini hanya berenang." });
      expect(((await search(users.c, ["memanah"])).body as Hit[])).toEqual([]);
      expect(((await search(users.c, ["berenang"])).body as Hit[]).map((hit) => hit.entry_date)).toEqual(["2026-12-03"]);

      await asServer.del(`entries?user_id=eq.${users.c.id}&date=eq.2026-12-03`);
      expect(((await search(users.c, ["berenang"])).body as Hit[])).toEqual([]);
    });

    it("kolom indeks tidak bisa ditulis siapa pun", async () => {
      const direct = await asServer.patch(`entries?user_id=eq.${users.a.id}&date=eq.2026-12-01`, {
        search: "'rahasia':1",
      });

      expect(direct.status).toBeGreaterThanOrEqual(400);
    });

    it("hapus akun menghapus entrinya, jadi indeksnya ikut hilang", async () => {
      const extra: TestUser = { email: `ask-x-${stamp}@example.com`, id: "", token: "" };
      await makeUser(extra);
      await writeEntry(extra, "2026-12-04", "Catatan sementara tentang paralayang.");
      expect(((await search(extra, ["paralayang"])).body as Hit[])).toHaveLength(1);

      await fetch(`${url}/auth/v1/admin/users/${extra.id}`, { method: "DELETE", headers: headers(serviceKey) });

      const left = await asServer.get(`entries?select=id&user_id=eq.${extra.id}`);
      expect(left.body).toEqual([]);
    });
  });

  describe("kuota harian (ASK-10)", () => {
    it("enam permintaan serentak dengan batas 3: tepat tiga yang dapat jatah", async () => {
      await clearGate(users.b);
      const replies = await Promise.all(
        Array.from({ length: 6 }, () => asServer.rpc("reserve_ask", { p_user: users.b.id, p_date: today, p_limit: 3 })),
      );
      const taken = replies.map((reply) => reply.body).filter((count) => typeof count === "number");

      expect(taken.sort()).toEqual([1, 2, 3]);
      expect(replies.filter((reply) => reply.body === null)).toHaveLength(3);
    });

    it("jatah yang dikembalikan bisa dipakai lagi, dan tidak turun di bawah nol", async () => {
      await clearGate(users.b);
      await asServer.rpc("reserve_ask", { p_user: users.b.id, p_date: today, p_limit: 1 });
      expect((await asServer.rpc("reserve_ask", { p_user: users.b.id, p_date: today, p_limit: 1 })).body).toBeNull();

      await asServer.rpc("release_ask", { p_user: users.b.id, p_date: today });
      expect((await asServer.rpc("reserve_ask", { p_user: users.b.id, p_date: today, p_limit: 1 })).body).toBe(1);

      await asServer.rpc("release_ask", { p_user: users.b.id, p_date: today });
      await asServer.rpc("release_ask", { p_user: users.b.id, p_date: today });
      const row = (await asServer.get(`ask_usage?select=count&user_id=eq.${users.b.id}&date=eq.${today}`)).body as { count: number }[];
      expect(row[0].count).toBe(0);
    });

    it("user tidak bisa memanggil fungsi kuota dan tidak bisa menulis atau membaca kuota orang lain", async () => {
      for (const name of ["reserve_ask", "release_ask"]) {
        const reply = await call("POST", `rpc/${name}`, anonKey, users.a.token, { p_user: users.a.id, p_date: today, p_limit: 99 });
        expect(reply.status).toBeGreaterThanOrEqual(400);
      }

      expect((await call("POST", "ask_usage", anonKey, users.a.token, { user_id: users.a.id, date: today, count: 0 })).status).toBeGreaterThanOrEqual(400);

      await clearGate(users.b);
      await asServer.rpc("reserve_ask", { p_user: users.b.id, p_date: today, p_limit: 3 });
      const own = await call("GET", "ask_usage?select=count", anonKey, users.b.token);
      const other = await call("GET", "ask_usage?select=count", anonKey, users.a.token);

      expect(own.body).toEqual([{ count: 1 }]);
      expect(other.body).toEqual([]);
    });
  });

  describe("answerQuestion dengan model tiruan (ASK-1 sampai ASK-7)", () => {
    const base = (user: TestUser, question: string, plan: "free" | "premium" = "premium") => ({
      reader: readerFor(user),
      userId: user.id,
      timeZone: "Asia/Jakarta",
      plan,
      today,
      question,
    });

    it("menjawab dari potongan, membuang sumber karangan, dan menghitung satu pertanyaan", async () => {
      await clearGate(users.a);
      const ask = vi.fn(async (_input, check: (answer: AskAnswer) => string | null) => {
        const answer = fakeAnswer({ sources: ["2026-12-01", "2020-01-01", "2026-12-01"] });
        expect(check(answer)).toBeNull();
        return { answer, model: "uji" };
      });

      const outcome = await answerQuestion(base(users.a, "Kapan terakhir aku olahraga?", "free"), { ask });

      expect(outcome).toEqual({
        kind: "answer",
        answer: "Dari yang kutemukan, kamu olahraga pada 1 Desember.",
        sources: ["2026-12-01"],
        left: 2,
      });
      // Yang dikirim ke model hanya potongan entri user ini.
      const sent = ask.mock.calls[0][0] as { snippets: { date: string; text: string }[] };
      expect(sent.snippets.map((snippet) => snippet.date)).toEqual(["2026-12-05", "2026-12-01"]);
      expect(JSON.stringify(sent)).not.toContain("Rahasia user B");
    });

    it("menolak jawaban 'ketemu' yang tidak menyebut tanggal sah (ASK-2)", async () => {
      await clearGate(users.a);
      let verdict: string | null = null;
      const ask = vi.fn(async (_input, check: (answer: AskAnswer) => string | null) => {
        verdict = check(fakeAnswer({ sources: ["2019-05-05"] }));
        return { answer: fakeAnswer(), model: "uji" };
      });

      await answerQuestion(base(users.a, "Kapan terakhir aku olahraga?"), { ask });

      expect(verdict).not.toBeNull();
    });

    it("tidak ketemu di pencarian: jawaban tetap, model tidak dipanggil, kuota tidak terpakai (ASK-3)", async () => {
      await clearGate(users.a);
      const ask = vi.fn();

      const outcome = await answerQuestion(base(users.a, "Apa kabar tentang paralayang?", "free"), { ask });

      expect(outcome).toEqual({ kind: "none", answer: "Aku tidak menemukannya di diary-mu.", left: 3 });
      expect(ask).not.toHaveBeenCalled();
      expect((await asServer.get(`ask_usage?select=count&user_id=eq.${users.a.id}`)).body).toEqual([]);
    });

    it("pertanyaan yang hanya berisi pengisi tidak mencari dan tidak memanggil model", async () => {
      const ask = vi.fn();

      expect((await answerQuestion(base(users.a, "Apa yang pernah aku tulis?"), { ask })).kind).toBe("none");
      expect(ask).not.toHaveBeenCalled();
    });

    it("pertanyaan krisis: teks tetap, model tidak dipanggil, kuota tidak terpakai (ASK-5)", async () => {
      await clearGate(users.a);
      const ask = vi.fn();

      const outcome = await answerQuestion(base(users.a, "Aku ingin bunuh diri, kapan terakhir aku olahraga?"), { ask });

      expect(outcome).toEqual({ kind: "crisis", language: "id" });
      expect(ask).not.toHaveBeenCalled();
      expect((await asServer.get(`ask_usage?select=count&user_id=eq.${users.a.id}`)).body).toEqual([]);
    });

    it("risk_flag dari model menjadi teks krisis dan mengembalikan kuota (ASK-5)", async () => {
      await clearGate(users.a);
      const ask = vi.fn(async () => ({ answer: fakeAnswer({ risk_flag: true, language: "en" }), model: "uji" }));

      const outcome = await answerQuestion(base(users.a, "kapan terakhir aku olahraga"), { ask });

      expect(outcome).toEqual({ kind: "crisis", language: "en" });
      const rows = (await asServer.get(`ask_usage?select=count&user_id=eq.${users.a.id}`)).body as { count: number }[];
      expect(rows[0].count).toBe(0);
    });

    it("model menjawab 'tidak menemukan': jawabannya diteruskan dan jatah pertanyaan dikembalikan (ASK-10)", async () => {
      await clearGate(users.a);
      const ask = vi.fn(async () => ({
        answer: fakeAnswer({ found: false, sources: [], answer: "Aku tidak menemukannya di diary-mu." }),
        model: "uji",
      }));

      const outcome = await answerQuestion(base(users.a, "kapan terakhir aku olahraga", "free"), { ask });

      expect(outcome).toEqual({ kind: "none", answer: "Aku tidak menemukannya di diary-mu.", left: 3 });
      const rows = (await asServer.get(`ask_usage?select=count&user_id=eq.${users.a.id}`)).body as { count: number }[];
      expect(rows[0].count).toBe(0);
    });

    it("model gagal: pesan umum tanpa detail, kuota kembali, dan tidak ada isi yang tercatat (ASK-4, ASK-7)", async () => {
      await clearGate(users.a);
      const logged: unknown[] = [];
      const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
        logged.push(args);
      });
      const ask = vi.fn(async () => {
        throw new Error("OpenRouter refused the request (500): isi diary sangat rahasia");
      });

      const outcome = await answerQuestion(base(users.a, "kapan terakhir aku olahraga", "free"), { ask });
      spy.mockRestore();

      expect(outcome.kind).toBe("error");
      expect(outcome).toMatchObject({ status: 502 });
      expect(JSON.stringify(outcome)).not.toContain("OpenRouter");
      expect(JSON.stringify(logged)).not.toContain("rahasia");
      expect(JSON.stringify(logged)).not.toContain("olahraga");
      const rows = (await asServer.get(`ask_usage?select=count&user_id=eq.${users.a.id}`)).body as { count: number }[];
      expect(rows[0].count).toBe(0);
    });

    it("kuota harian habis: pertanyaan ditolak sebelum pencarian dan model (ASK-10)", async () => {
      await clearGate(users.a);
      for (let index = 0; index < 3; index += 1) {
        await asServer.rpc("reserve_ask", { p_user: users.a.id, p_date: today, p_limit: 3 });
      }
      const ask = vi.fn();

      const outcome = await answerQuestion(base(users.a, "kapan terakhir aku olahraga", "free"), { ask });

      expect(outcome).toMatchObject({ kind: "error", status: 403 });
      expect(ask).not.toHaveBeenCalled();
    });

    it("free hanya mencari 30 hari terakhir, premium seluruh riwayat (ASK-10)", async () => {
      await clearGate(users.a);
      const seen: string[][] = [];
      const ask = vi.fn(async (input: { snippets: { date: string }[] }) => {
        seen.push(input.snippets.map((snippet) => snippet.date));
        return { answer: fakeAnswer({ found: false, sources: [] }), model: "uji" };
      });

      const free = await answerQuestion(base(users.a, "kapan terakhir aku renang", "free"), { ask });
      await clearGate(users.a);
      await answerQuestion(base(users.a, "kapan terakhir aku renang", "premium"), { ask });

      // Entri renang ada di 20 Oktober, di luar 30 hari: free tidak menemukannya dan model tidak dipanggil.
      expect(free.kind).toBe("none");
      expect(seen).toEqual([["2026-10-20"]]);
    });

    it("kuota AI bulanan yang lewat menghentikan pertanyaan (PRD §8)", async () => {
      await clearGate(users.a);
      await asServer.post("ai_usage", {
        user_id: users.a.id,
        feature: "daily",
        model: "uji",
        prompt_tokens: 150_000,
        completion_tokens: 10,
      });
      const ask = vi.fn();

      const outcome = await answerQuestion(base(users.a, "kapan terakhir aku olahraga", "free"), { ask });

      expect(outcome).toMatchObject({ kind: "error", status: 403 });
      expect(ask).not.toHaveBeenCalled();
    });

    it("mencatat pemakaian token sebagai 'ask' tanpa isi apa pun (SUB-4)", async () => {
      await clearGate(users.a);
      const ask = vi.fn(async (_input, _check, onUsage?: (usage: TokenUsage) => void) => {
        onUsage?.({ model: "uji", promptTokens: 120, completionTokens: 30, costUsd: 0.0001 });
        return { answer: fakeAnswer(), model: "uji" };
      });

      await answerQuestion(base(users.a, "kapan terakhir aku olahraga"), { ask });

      const rows = (await asServer.get(`ai_usage?select=feature,prompt_tokens,completion_tokens&user_id=eq.${users.a.id}`)).body;
      expect(rows).toEqual([{ feature: "ask", prompt_tokens: 120, completion_tokens: 30 }]);
    });

    it("lebih dari 5 pertanyaan yang memanggil model dalam semenit: yang keenam disuruh menunggu (RATE-1)", async () => {
      await clearGate(users.a);
      const ask = vi.fn(async () => ({ answer: fakeAnswer(), model: "uji" }));
      const outcomes = [];

      for (let index = 0; index < 6; index += 1) {
        if (index === 5) {
          // The daily allowance is also 5; it is given back so only the per minute limit can refuse the sixth.
          await asServer.del(`ask_usage?user_id=eq.${users.a.id}`);
        }

        outcomes.push(await answerQuestion(base(users.a, "kapan terakhir aku olahraga"), { ask }));
      }

      expect(outcomes.slice(0, 5).every((outcome) => outcome.kind === "answer")).toBe(true);
      expect(outcomes[5]).toMatchObject({ kind: "error", status: 429 });
      expect(ask).toHaveBeenCalledTimes(5);
    });
  });

  describe("pencarian makna (ASK-11 sampai ASK-14)", () => {
    const MODEL = "uji/embed";
    /** A vector that points along one axis: two of them are identical or fully unrelated. */
    const axis = (at: number): number[] => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, position) => (position === at ? 1 : 0));

    type Chunk = { entry_date: string; snippet: string; similarity: number };
    type Row = { id: string; content_hash: string; content: string };

    const entryRow = async (user: TestUser, date: string): Promise<Row> =>
      ((await asServer.get(`entries?select=id,content_hash,content&user_id=eq.${user.id}&date=eq.${date}`)).body as Row[])[0];

    /** Stores the pieces of one entry the way the server does, all with the same vector. */
    async function storePieces(user: TestUser, date: string, at: number, model = MODEL): Promise<boolean> {
      const entry = await entryRow(user, date);
      const chunks = chunkEntry(entry.content).map((chunk) => ({
        index: chunk.index,
        start: chunk.start,
        end: chunk.end,
        embedding: vectorLiteral(axis(at)),
      }));

      return (
        await asServer.rpc("replace_entry_chunks", {
          p_entry: entry.id,
          p_user: user.id,
          p_hash: entry.content_hash,
          p_model: model,
          p_chunks: chunks,
        })
      ).body as boolean;
    }

    const meaning = (user: TestUser, at: number, since: string | null = null, model = MODEL) =>
      call("POST", "rpc/search_entry_chunks", anonKey, user.token, {
        p_embedding: vectorLiteral(axis(at)),
        p_model: model,
        p_since: since,
        p_limit: 8,
      });

    const chunksOf = async (user: TestUser) =>
      (await asServer.get(`entry_chunks?select=id,entry_id&user_id=eq.${user.id}`)).body as { id: string }[];

    beforeAll(async () => {
      await writeEntry(users.d, "2026-12-02", "😀😀 Badan remuk banget hari ini, pengen tidur terus dari pagi 😀");
      await writeEntry(users.d, "2026-12-03", "Pergi ke Bandung naik kereta bersama keluarga.");
      await writeEntry(users.d, "2026-10-01", "Waktu itu juga badan remuk sekali setelah ujian.");
      await writeEntry(users.e, "2026-12-02", "Rahasia user E: badan remuk dan pengen tidur terus.");
    });

    it("potongan yang dicari dipotong dari tulisannya di posisi yang benar, juga bila ada emoji", async () => {
      expect(await storePieces(users.d, "2026-12-02", 5)).toBe(true);

      const hits = (await meaning(users.d, 5)).body as Chunk[];

      expect(hits).toHaveLength(1);
      expect(hits[0]).toMatchObject({ entry_date: "2026-12-02", snippet: "😀😀 Badan remuk banget hari ini, pengen tidur terus dari pagi 😀" });
      expect(hits[0].similarity).toBeCloseTo(1, 3);
    });

    it("urutan dari yang terdekat, dan batas awal plan menyingkirkan yang lebih lama", async () => {
      await storePieces(users.d, "2026-12-03", 6);
      await storePieces(users.d, "2026-10-01", 5);

      const near = (await meaning(users.d, 5)).body as Chunk[];
      const ordered = (await call("POST", "rpc/search_entry_chunks", anonKey, users.d.token, {
        p_embedding: vectorLiteral(axis(5).map((value, position) => (position === 6 ? 0.2 : value))),
        p_model: MODEL,
        p_since: null,
        p_limit: 8,
      })).body as Chunk[];

      expect(near.map((hit) => hit.entry_date).sort()).toEqual(["2026-10-01", "2026-12-02", "2026-12-03"]);
      expect(ordered.at(0)?.similarity).toBeGreaterThan(ordered.at(-1)?.similarity ?? 1);
      expect(((await meaning(users.d, 5, "2026-11-19")).body as Chunk[]).map((hit) => hit.entry_date).sort()).toEqual(["2026-12-02", "2026-12-03"]);
    });

    it("user lain tidak pernah melihat potongannya, walau vektornya persis sama (PRD §7)", async () => {
      await storePieces(users.e, "2026-12-02", 5);

      const forE = (await meaning(users.e, 5)).body as Chunk[];
      const forD = (await meaning(users.d, 5)).body as Chunk[];
      const forA = (await meaning(users.a, 5)).body as Chunk[];

      expect(forE).toHaveLength(1);
      expect(forE[0].snippet).toContain("Rahasia user E");
      expect(forD.every((hit) => !hit.snippet.includes("Rahasia user E"))).toBe(true);
      expect(forA).toEqual([]);
    });

    it("tanpa login fungsi pencarian ditolak, dan user tidak bisa memanggil fungsi server atau menulis tabelnya", async () => {
      const entry = await entryRow(users.d, "2026-12-03");
      const vector = vectorLiteral(axis(5));

      expect((await call("POST", "rpc/search_entry_chunks", anonKey, undefined, { p_embedding: vector, p_model: MODEL, p_since: null, p_limit: 8 })).status).toBeGreaterThanOrEqual(400);

      for (const [name, payload] of [
        ["entries_needing_embedding", { p_user: users.d.id, p_model: MODEL, p_since: null, p_limit: 5 }],
        ["replace_entry_chunks", { p_entry: entry.id, p_user: users.d.id, p_hash: entry.content_hash, p_model: MODEL, p_chunks: [] }],
      ] as const) {
        expect((await call("POST", `rpc/${name}`, anonKey, users.d.token, payload)).status).toBeGreaterThanOrEqual(400);
        expect((await call("POST", `rpc/${name}`, anonKey, undefined, payload)).status).toBeGreaterThanOrEqual(400);
      }

      const forged = await call("POST", "entry_chunks", anonKey, users.d.token, {
        entry_id: entry.id,
        user_id: users.d.id,
        chunk_index: 9,
        start_char: 0,
        end_char: 3,
        content_hash: entry.content_hash,
        model: MODEL,
        embedding: vector,
      });
      expect(forged.status).toBeGreaterThanOrEqual(400);

      // The owner can read the rows of their own pieces and nobody else's.
      const own = await call("GET", "entry_chunks?select=entry_id", anonKey, users.d.token);
      const others = await call("GET", `entry_chunks?select=entry_id&user_id=eq.${users.e.id}`, anonKey, users.d.token);
      expect((own.body as unknown[]).length).toBeGreaterThan(0);
      expect(others.body).toEqual([]);
    });

    it("tulisan diedit: vektor lama tidak dipakai lagi, entri masuk daftar 'perlu vektor', dan simpanan dengan hash lama ditolak (ASK-8, ASK-12)", async () => {
      const before = await entryRow(users.d, "2026-12-03");
      await asServer.patch(`entries?user_id=eq.${users.d.id}&date=eq.2026-12-03`, { content: "Hari ini ke Surabaya naik pesawat." });

      expect(((await meaning(users.d, 6)).body as Chunk[]).filter((hit) => hit.entry_date === "2026-12-03")).toEqual([]);

      const pending = (await asServer.rpc("entries_needing_embedding", { p_user: users.d.id, p_model: MODEL, p_since: null, p_limit: 10 })).body as { entry_date: string }[];
      expect(pending.map((row) => row.entry_date)).toContain("2026-12-03");
      expect(pending.map((row) => row.entry_date)).not.toContain("2026-12-02");

      const chunksBefore = (await chunksOf(users.d)).length;
      const stale = await asServer.rpc("replace_entry_chunks", {
        p_entry: before.id,
        p_user: users.d.id,
        p_hash: before.content_hash,
        p_model: MODEL,
        p_chunks: [{ index: 0, start: 0, end: 5, embedding: vectorLiteral(axis(6)) }],
      });
      expect(stale.body).toBe(false);
      expect((await chunksOf(users.d)).length).toBe(chunksBefore);

      // Made again from the new text, it is found again.
      expect(await storePieces(users.d, "2026-12-03", 6)).toBe(true);
      expect(((await meaning(users.d, 6)).body as Chunk[])[0].snippet).toBe("Hari ini ke Surabaya naik pesawat.");
    });

    it("model embedding lain: potongan lama tidak dicari dan entri dihitung perlu vektor baru", async () => {
      expect(((await meaning(users.d, 5, null, "model/lain")).body as Chunk[])).toEqual([]);

      const pending = (await asServer.rpc("entries_needing_embedding", { p_user: users.d.id, p_model: "model/lain", p_since: null, p_limit: 10 })).body as unknown[];
      expect(pending.length).toBe(3);
    });

    it("potongan yang melewati ujung tulisan ditolak", async () => {
      const entry = await entryRow(users.d, "2026-12-03");
      const bad = await asServer.rpc("replace_entry_chunks", {
        p_entry: entry.id,
        p_user: users.d.id,
        p_hash: entry.content_hash,
        p_model: MODEL,
        p_chunks: [{ index: 0, start: 0, end: 9999, embedding: vectorLiteral(axis(6)) }],
      });

      expect(bad.status).toBeGreaterThanOrEqual(400);
    });

    it("entri dan kolom hash tidak bisa dipalsukan: hash tidak bisa ditulis", async () => {
      const direct = await asServer.patch(`entries?user_id=eq.${users.d.id}&date=eq.2026-12-02`, { content_hash: "palsu" });

      expect(direct.status).toBeGreaterThanOrEqual(400);
    });

    it("hapus entri menghapus potongannya, hapus akun menghapus semuanya (ASK-14)", async () => {
      const before = (await chunksOf(users.d)).length;
      await asServer.del(`entries?user_id=eq.${users.d.id}&date=eq.2026-10-01`);
      expect((await chunksOf(users.d)).length).toBe(before - 1);

      await fetch(`${url}/auth/v1/admin/users/${users.e.id}`, { method: "DELETE", headers: headers(serviceKey) });
      expect(await chunksOf(users.e)).toEqual([]);
      users.e.id = "";
    });

    describe("answerQuestion dengan pencarian makna", () => {
      /** Meaning is decided by the words below, so "lelah" and "remuk" point the same way. */
      const engine = (log: { texts: string[] }[] = []): SemanticEngine => ({
        model: MODEL,
        embed: async (texts, onUsage) => {
          log.push({ texts });
          onUsage?.({ model: MODEL, promptTokens: texts.length * 5, completionTokens: 0, costUsd: 0.0000001 });

          return texts.map((text) =>
            axis(/remuk|lelah|capek/i.test(text) ? 5 : /surabaya|pesawat|liburan/i.test(text) ? 6 : 800 + (text.length % 100)),
          );
        },
      });

      const askAs = (user: TestUser, question: string, plan: "free" | "premium", semantic: SemanticEngine | null | undefined, ask = vi.fn()) =>
        answerQuestion(
          { reader: readerFor(user), userId: user.id, timeZone: "Asia/Jakarta", plan, today, question },
          { ask, semantic },
        );

      const found = (sources: string[]) =>
        vi.fn(async (_input: unknown, check: (answer: AskAnswer) => string | null) => {
          const answer = fakeAnswer({ sources });
          expect(check(answer)).toBeNull();

          return { answer, model: "uji" };
        });

      it("pertanyaan yang tak sekata dengan tulisan tetap ketemu lewat makna, dan vektor dibuat saat bertanya saja", async () => {
        await clearGate(users.d);
        await asServer.del(`entry_chunks?user_id=eq.${users.d.id}`);
        const log: { texts: string[] }[] = [];
        const ask = found(["2026-12-02"]);

        // By words alone this question finds nothing: "lelah" is not in any entry.
        expect((await askAs(users.d, "kapan aku merasa lelah banget", "premium", null)).kind).toBe("none");
        expect(await chunksOf(users.d)).toEqual([]);

        const outcome = await askAs(users.d, "kapan aku merasa lelah banget", "premium", engine(log), ask);

        expect(outcome).toMatchObject({ kind: "answer", sources: ["2026-12-02"] });
        expect(ask).toHaveBeenCalledTimes(1);
        const sent = ask.mock.calls[0][0] as { snippets: { date: string; text: string }[] };
        expect(sent.snippets.map((snippet) => snippet.date)).toEqual(["2026-12-02"]);
        expect(sent.snippets[0].text).toContain("Badan remuk");
        // The vectors of the diary were made now (two entries remain), plus the question's own.
        expect(log.flatMap((call) => call.texts)).toContain("kapan aku merasa lelah banget");
        expect((await chunksOf(users.d)).length).toBe(2);
      });

      it("pemakaian token embedding dicatat sebagai 'ask', tanpa isi apa pun", async () => {
        await clearGate(users.d);
        await askAs(users.d, "kapan aku merasa lelah banget", "premium", engine(), found(["2026-12-02"]));

        const rows = (await asServer.get(`ai_usage?select=feature,prompt_tokens,completion_tokens&user_id=eq.${users.d.id}`)).body as {
          feature: string;
          prompt_tokens: number;
          completion_tokens: number;
        }[];

        expect(rows.length).toBeGreaterThanOrEqual(1);
        expect(rows.every((row) => row.feature === "ask" && row.completion_tokens === 0 && row.prompt_tokens > 0)).toBe(true);
      });

      it("pertanyaan kedua tidak membuat vektor lagi: hanya vektor pertanyaannya", async () => {
        await clearGate(users.d);
        const log: { texts: string[] }[] = [];

        await askAs(users.d, "kapan aku merasa lelah banget", "premium", engine(log), found(["2026-12-02"]));

        expect(log.flatMap((call) => call.texts)).toEqual(["kapan aku merasa lelah banget"]);
      });

      it("tidak ada yang dekat dan tidak ada kata yang cocok: tidak menemukan, model jawaban tidak dipanggil, kuota utuh (ASK-3, ASK-13)", async () => {
        await clearGate(users.d);
        const ask = vi.fn();

        const outcome = await askAs(users.d, "kapan aku pergi ke dokter gigi", "premium", engine(), ask);

        expect(outcome).toEqual({ kind: "none", answer: "Aku tidak menemukannya di diary-mu.", left: 5 });
        expect(ask).not.toHaveBeenCalled();
      });

      it("diedit sesudah divektorkan: bertanya lagi membuat ulang vektornya dari tulisan yang baru", async () => {
        await clearGate(users.d);
        await asServer.patch(`entries?user_id=eq.${users.d.id}&date=eq.2026-12-03`, { content: "Liburan ke Surabaya naik pesawat pagi." });
        const log: { texts: string[] }[] = [];
        const ask = found(["2026-12-03"]);

        const outcome = await askAs(users.d, "kapan aku liburan", "premium", engine(log), ask);

        expect(outcome).toMatchObject({ kind: "answer", sources: ["2026-12-03"] });
        expect(log.flatMap((call) => call.texts)).toContain("Liburan ke Surabaya naik pesawat pagi.");
        expect(log.flatMap((call) => call.texts)).not.toContain("Badan remuk banget hari ini, pengen tidur terus dari pagi 😀");
      });

      it("penyedia embedding gagal: pertanyaan dijawab dari kata saja, tanpa galat dan tanpa isi di log (ASK-13)", async () => {
        await clearGate(users.d);
        const logged: unknown[] = [];
        const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
          logged.push(args);
        });
        const broken: SemanticEngine = {
          model: MODEL,
          embed: async () => {
            throw new Error("OpenRouter refused the request (500): badan remuk rahasia");
          },
        };

        const outcome = await askAs(users.d, "kapan badan remuk", "premium", broken, found(["2026-12-02"]));
        spy.mockRestore();

        expect(outcome).toMatchObject({ kind: "answer", sources: ["2026-12-02"] });
        expect(JSON.stringify(logged)).not.toContain("rahasia");
        expect(JSON.stringify(logged)).not.toContain("remuk");
      });

      it("free hanya memvektorkan 30 hari terakhir: entri yang lebih lama tidak dikirim ke penyedia (ASK-10, ASK-12)", async () => {
        await clearGate(users.d);
        await asServer.post("entries", { user_id: users.d.id, date: "2026-09-15", content: "Catatan lama bulan September yang tidak boleh dikirim." });
        const log: { texts: string[] }[] = [];

        await askAs(users.d, "kapan aku merasa lelah banget", "free", engine(log), found(["2026-12-02"]));

        expect(log.flatMap((call) => call.texts).some((text) => text.includes("September"))).toBe(false);
        const old = await entryRow(users.d, "2026-09-15");
        expect((await asServer.get(`entry_chunks?select=id&entry_id=eq.${old.id}`)).body).toEqual([]);
      });

      it("pertanyaan krisis tidak sampai ke penyedia embedding (ASK-5)", async () => {
        await clearGate(users.d);
        const log: { texts: string[] }[] = [];

        const outcome = await askAs(users.d, "Aku ingin bunuh diri, kapan aku merasa lelah banget?", "premium", engine(log));

        expect(outcome).toMatchObject({ kind: "crisis" });
        expect(log).toEqual([]);
      });
    });
  });

});
