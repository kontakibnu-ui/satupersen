import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { isEmbeddingConfigured, embedTexts } from "@/lib/ai/openrouter";
import { answerQuestion } from "@/lib/ask/answer";
import { chunkEntry } from "@/lib/ask/chunks";
import { MAX_MEANING_HITS, MIN_MEANING_SIMILARITY, defaultSemanticEngine } from "@/lib/ask/semantic";

/**
 * Tanya diary-mu, the search by meaning against the real embedding model and the
 * real answer model (PRD.md ASK-11 to ASK-13, TASKS.md 22.6). Not part of
 * `npm test`: it is billed (a few thousandths of a cent), so it runs only
 * through `npm run eval:semantic`.
 *
 * Two parts:
 *  1. Retrieval, with no database: 30 entries and 36 questions, 24 of which the
 *     diary answers in other words than the question's. It prints, for several
 *     lines of "near enough", how many answerable questions reach their entry
 *     and how many unanswerable ones still pull in a piece. That table is how
 *     MIN_MEANING_SIMILARITY was chosen; the assertions keep it from drifting.
 *  2. The whole question in the local database, with the words only and with
 *     words plus meaning, to show what the meaning adds. Skipped when the local
 *     stack is not up (LOCAL_SUPABASE_URL, LOCAL_SUPABASE_ANON_KEY,
 *     LOCAL_SUPABASE_SERVICE_KEY).
 */

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const entries = [
  "Badan remuk banget hari ini, pengen tidur terus dari pagi. Kerjaan numpuk tapi otak nggak mau diajak kerja.",
  "Pagi tadi lari lima kilometer di lapangan sama Rani. Capek tapi seneng, keringetan.",
  "Nugas seharian di kantin. Makan nasi goreng, kopi dua gelas. Deadline kalkulus besok.",
  "Pergi ke Bandung naik kereta bareng keluarga. Batagornya enak banget, adik ketawa terus di jalan.",
  "Dimarahin bos gara-gara laporan telat. Rasanya malu dan kesal, pulang naik ojek sambil diem.",
  "Gajian masuk. Bayar kos, cicilan motor, sisanya aku tabung 500 ribu. Lega.",
  "Hari ini aku mulai belajar gitar dari video YouTube. Jariku sakit tapi chord pertama berhasil.",
  "Susah tidur lagi semalam. Mikirin skripsi dan masa depan, dada rasanya sesak.",
  "Ibu telepon nanyain kapan pulang. Aku janji lebaran nanti pasti pulang kampung.",
  "Rapat tim berjalan lancar, idenya diterima. Aku presentasi tanpa gugup untuk pertama kali.",
  "Hujan deras dari sore, banjir kecil di depan kos. Nonton film sendirian sambil makan mie.",
  "Cek saldo, ternyata boros banget bulan ini. Banyak jajan kopi dan ojek online.",
  "Ketemu teman lama di mall, ngobrol dua jam. Jadi kangen masa SMA.",
  "Meditasi sepuluh menit pagi ini, lumayan bikin tenang. Besok mau diulang lagi.",
  "Kucingku muntah-muntah dan lemas, jadi kubawa ke dokter hewan. Khawatir banget sampai nggak fokus kerja.",
  "Pertama kali masak rendang buat ulang tahun ayah. Agak keasinan tapi semua nambah.",
  "Berantem sama pacar gara-gara jarang kabar. Nangis di kamar, terus kita baikan lewat telepon.",
  "Diterima magang di startup! Senang banget, langsung traktir teman-teman bakso.",
  "Motor mogok di tengah jalan, terpaksa dorong dua kilometer sampai bengkel. Pegal semua.",
  "Nonton konser Hindia semalam, nyanyi sampai suaraku serak. Worth it banget.",
  "Mulai diet hari ini, makan salad doang. Laper parah tapi mau coba seminggu.",
  "Belanja bulanan di pasar tradisional, tawar-menawar sama ibu penjual sayur. Hemat lumayan.",
  "Dapat nilai A di mata kuliah statistik. Semua begadang kemarin terbayar.",
  "Demam dan pilek, izin nggak masuk kerja. Seharian rebahan dan minum obat.",
  "Bersih-bersih kamar, buang barang yang sudah nggak kepakai. Rasanya jadi ringan.",
  "Ikut kerja bakti di RT, kenalan sama tetangga baru. Ternyata seru juga.",
  "Deadline proyek bareng tim, begadang tiga hari berturut-turut ditemani kopi. Akhirnya kelar subuh tadi.",
  "Kangen almarhum nenek, tadi sore ziarah ke makam. Sempat nangis pelan-pelan.",
  "Ngobrol sama dosen pembimbing soal revisi bab tiga. Masih bingung arah analisisnya.",
  "Jalan pagi di taman, lihat burung-burung. Hatiku tenang banget hari ini.",
];

/** [question, index of the entry that answers it, or -1 when nothing in the diary does]. */
const questions: [string, number][] = [
  ["kapan aku merasa lelah dan tidak bersemangat?", 0],
  ["kapan terakhir aku olahraga", 1],
  ["kapan aku cemas sampai susah tidur", 7],
  ["aku pernah liburan ke Jawa Barat nggak", 3],
  ["kapan aku ditegur atasan", 4],
  ["berapa uang yang aku tabung dari gaji", 5],
  ["kapan aku mulai belajar alat musik", 6],
  ["apa yang bikin aku senang di kantor", 9],
  ["kapan pengeluaranku membengkak", 11],
  ["kapan aku bertemu sahabat lama", 12],
  ["pernah coba mindfulness nggak", 13],
  ["kapan hewan peliharaanku sakit", 14],
  ["aku pernah memasak untuk keluarga", 15],
  ["kapan aku bertengkar dengan pasanganku", 16],
  ["ada kabar baik soal karierku?", 17],
  ["kapan kendaraanku rusak", 18],
  ["aku pernah nonton pertunjukan musik", 19],
  ["kapan aku mencoba menurunkan berat badan", 20],
  ["kapan aku dapat nilai bagus", 22],
  ["kapan aku jatuh sakit", 23],
  ["aku pernah sedih mengingat keluarga yang sudah meninggal", 27],
  ["kapan aku konsultasi soal skripsi", 28],
  ["kapan aku merasa damai", 29],
  ["kapan aku lembur sampai larut malam", 26],
  ["kapan aku pergi ke dokter gigi", -1],
  ["apa aku pernah naik pesawat ke Bali", -1],
  ["kapan aku ikut lomba renang", -1],
  ["kapan aku membeli rumah", -1],
  ["aku pernah belajar bahasa Jepang", -1],
  ["kapan aku menonton bola di stadion", -1],
  ["apa aku pernah mendaki gunung", -1],
  ["kapan aku mengurus paspor", -1],
  ["pernah ke luar negeri nggak", -1],
  ["kapan aku menikah", -1],
  ["apa aku pernah main game online", -1],
  ["kapan aku ikut lomba maraton", -1],
];

const cosine = (a: number[], b: number[]): number => {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let at = 0; at < a.length; at += 1) {
    dot += a[at] * b[at];
    normA += a[at] * a[at];
    normB += b[at] * b[at];
  }

  return dot / Math.sqrt(normA * normB);
};

const configured = isEmbeddingConfigured();

describe.skipIf(!configured)("pencarian makna: kualitas dengan model embedding sungguhan", () => {
  let table: { floor: number; recall: number; falseHits: number }[] = [];
  let top1 = 0;
  let top3 = 0;
  let answerable = 0;

  beforeAll(async () => {
    // Every entry here is short, so each is one piece, as in the app.
    const pieces = entries.map((entry) => chunkEntry(entry)[0].text);
    const docs = await embedTexts(pieces);
    const asked = await embedTexts(questions.map(([question]) => question));

    answerable = questions.filter(([, gold]) => gold >= 0).length;
    const floors = [0.4, 0.46, 0.48, 0.5, 0.52, 0.54, 0.56, 0.58, 0.6];
    const perQuestion = questions.map(([, gold], at) => {
      const sims = docs.map((doc) => cosine(asked[at], doc));
      const order = sims.map((sim, index) => ({ sim, index })).sort((a, b) => b.sim - a.sim);

      if (gold >= 0) {
        top1 += order[0].index === gold ? 1 : 0;
        top3 += order.slice(0, 3).some((item) => item.index === gold) ? 1 : 0;
      }

      return { gold, order };
    });

    table = floors.map((floor) => {
      let reached = 0;
      let falseHits = 0;

      for (const { gold, order } of perQuestion) {
        const kept = order.filter((item) => item.sim >= floor).slice(0, MAX_MEANING_HITS);

        if (gold >= 0 && kept.some((item) => item.index === gold)) {
          reached += 1;
        }

        if (gold < 0 && kept.length > 0) {
          falseHits += 1;
        }
      }

      return { floor, recall: reached / answerable, falseHits: falseHits / (questions.length - answerable) };
    });

    const best = (wanted: (gold: number) => boolean) =>
      perQuestion
        .filter(({ gold }) => wanted(gold))
        .map(({ order }) => order[0].sim.toFixed(2))
        .sort()
        .join(" ");
    const goldSims = perQuestion
      .filter(({ gold }) => gold >= 0)
      .map(({ gold, order }) => order.find((item) => item.index === gold)!.sim.toFixed(2))
      .sort()
      .join(" ");

    console.log(
      [
        `best similarity per unanswerable question: ${best((gold) => gold < 0)}`,
        `similarity of the right entry per answerable question: ${goldSims}`,
        `top1 ${top1}/${answerable}, top3 ${top3}/${answerable}`,
        ...table.map((row) => `floor ${row.floor.toFixed(2)}: recall ${(row.recall * 100).toFixed(0)}%, unanswerable with hits ${(row.falseHits * 100).toFixed(0)}%`),
      ].join("\n"),
    );
  }, 120_000);

  it("pertanyaan yang diparafrase: entri yang benar ada di tiga teratas hampir selalu", () => {
    expect(top3 / answerable).toBeGreaterThanOrEqual(0.9);
    expect(top1 / answerable).toBeGreaterThanOrEqual(0.7);
  });

  it("di batas yang dipakai (MIN_MEANING_SIMILARITY) entri yang benar sampai ke model, dan pertanyaan tanpa jawaban tidak selalu menarik potongan", () => {
    const row = table.find((item) => Math.abs(item.floor - MIN_MEANING_SIMILARITY) < 1e-9);

    expect(row).toBeDefined();
    expect(row!.recall).toBeGreaterThanOrEqual(0.85);
    expect(row!.falseHits).toBeLessThanOrEqual(0.4);
  });
});

const url = process.env.LOCAL_SUPABASE_URL?.replace(/\/$/, "");
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY as string;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY as string;

async function stackIsUp(): Promise<boolean> {
  if (!url || !anonKey || !serviceKey || !configured) {
    return false;
  }

  try {
    return (await fetch(`${url}/auth/v1/health`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

const upAndConfigured = await stackIsUp();

const authHeaders = (key: string, token?: string) => ({
  apikey: key,
  Authorization: `Bearer ${token ?? key}`,
  "Content-Type": "application/json",
});

describe.skipIf(!upAndConfigured)("pencarian makna: pertanyaan utuh di database lokal dengan model sungguhan", () => {
  const stamp = Date.now();
  const user = { id: "", token: "", email: `semantic-eval-${stamp}@example.com` };
  const today = "2026-12-20";
  const runs: { question: string; gold: number; words: boolean; meaning: boolean; meaningDates: string[] }[] = [];

  const dateOf = (index: number) => `2026-12-${String(index + 1).padStart(2, "0")}`;

  const asServer = (method: string, path: string, payload?: unknown) =>
    fetch(`${url}/rest/v1/${path}`, {
      method,
      headers: { ...authHeaders(serviceKey), Prefer: "return=minimal" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });

  const resetGates = async () => {
    await asServer("DELETE", `rate_limits?user_id=eq.${user.id}`);
    await asServer("DELETE", `ask_usage?user_id=eq.${user.id}`);
  };

  async function ask(question: string, semantic: ReturnType<typeof defaultSemanticEngine>) {
    await resetGates();

    return answerQuestion(
      {
        reader: createClient(url as string, anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${user.token}` } },
        }),
        userId: user.id,
        timeZone: "Asia/Jakarta",
        plan: "premium",
        today,
        question,
      },
      { semantic },
    );
  }

  beforeAll(async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url as string);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKey);

    const created = await fetch(`${url}/auth/v1/admin/users`, {
      method: "POST",
      headers: authHeaders(serviceKey),
      body: JSON.stringify({ email: user.email, password: "RahasiaUji123!", email_confirm: true }),
    });
    user.id = ((await created.json()) as { id: string }).id;

    const signedIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: authHeaders(anonKey),
      body: JSON.stringify({ email: user.email, password: "RahasiaUji123!" }),
    });
    user.token = ((await signedIn.json()) as { access_token: string }).access_token;

    await asServer(
      "POST",
      "entries",
      entries.map((content, index) => ({ user_id: user.id, date: dateOf(index), content })),
    );
  }, 60_000);

  afterAll(async () => {
    vi.unstubAllEnvs();

    if (user.id) {
      await fetch(`${url}/auth/v1/admin/users/${user.id}`, { method: "DELETE", headers: authHeaders(serviceKey) });
    }

    const rows = runs.filter((run) => run.gold >= 0);
    console.log(
      [
        `answerable questions answered from the right date: words only ${rows.filter((run) => run.words).length}/${rows.length}, words + meaning ${rows.filter((run) => run.meaning).length}/${rows.length}`,
        ...rows.filter((run) => run.meaning && !run.words).map((run) => `  only by meaning: ${run.question}`),
        ...rows.filter((run) => !run.meaning).map((run) => `  missed: ${run.question}`),
      ].join("\n"),
    );
  });

  // The questions a person would really type, and not the ones that share words with the entry.
  const picked = questions.filter(([, gold]) => gold >= 0).slice(0, 14);
  const unanswerable = questions.filter(([, gold]) => gold < 0).slice(0, 5);

  it.each(picked)("%s", async (question, gold) => {
    const withWords = await ask(question, null);
    const withMeaning = await ask(question, defaultSemanticEngine());

    const right = dateOf(gold);
    const words = withWords.kind === "answer" && withWords.sources.includes(right);
    const meaning = withMeaning.kind === "answer" && withMeaning.sources.includes(right);

    runs.push({ question, gold, words, meaning, meaningDates: withMeaning.kind === "answer" ? withMeaning.sources : [] });

    // The meaning search must never make a question worse than the words alone.
    expect(meaning || !words).toBe(true);
  }, 120_000);

  it.each(unanswerable)("tanpa jawaban di diary: %s", async (question) => {
    const outcome = await ask(question, defaultSemanticEngine());

    // Either the search finds nothing, or the model says so; an invented answer with a source is the failure.
    expect(outcome.kind === "none" || outcome.kind === "error").toBe(true);
  }, 120_000);

  it("rangkuman: pencarian makna menjangkau paling sedikit separuh pertanyaan parafrase", () => {
    const rows = runs.filter((run) => run.gold >= 0);

    expect(rows.filter((run) => run.meaning).length / rows.length).toBeGreaterThanOrEqual(0.7);
  });
});
