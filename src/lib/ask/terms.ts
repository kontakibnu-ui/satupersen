/**
 * Tanya diary-mu, step one: the key words of a question (PRD.md ASK-9).
 *
 * Postgres' `indonesian` search configuration stems words ("berolahraga" and
 * "olahraga" meet) but has no stop word list, so without this step "aku" and
 * "dan" would match nearly every entry. Pure, so the rules are tested without a
 * database. Only the words go to the search function, never the whole sentence.
 */

export const MAX_QUESTION_LENGTH = 300;

/** Key words past this count add noise, not precision. */
const MAX_TERMS = 12;
const MIN_WORD_LENGTH = 3;

/**
 * Words that say nothing about which entry is meant: pronouns, question words,
 * connectors, and the filler of "when did I last ..." questions. Indonesian and
 * English, because entries and questions are often mixed. A word that could be
 * a topic ("minggu", "kerja", "makan") is deliberately not here.
 */
const STOP_WORDS: ReadonlySet<string> = new Set([
  // pronouns and address
  "aku", "saya", "gue", "gua", "kamu", "kau", "engkau", "dia", "ia", "kita", "kami", "kalian", "mereka", "nya", "diriku", "ku",
  // question words
  "apa", "apakah", "siapa", "siapakah", "kapan", "kapankah", "dimana", "mana", "kemana", "darimana", "kenapa", "mengapa",
  "bagaimana", "gimana", "berapa", "seberapa", "bisa", "tolong",
  // connectors and prepositions
  "yang", "dan", "atau", "tapi", "tetapi", "namun", "karena", "sebab", "jadi", "maka", "lalu", "kemudian", "sambil", "serta",
  "dengan", "tanpa", "untuk", "buat", "bagi", "pada", "dari", "dalam", "oleh", "antara", "sampai", "hingga", "sejak", "tentang",
  "soal", "mengenai", "terhadap", "kepada", "ke", "di", "se", "per",
  // demonstratives, quantity, negation, aspect
  "ini", "itu", "sini", "situ", "sana", "ada", "adalah", "ialah", "juga", "pun", "saja", "aja", "doang", "hanya", "cuma",
  "semua", "setiap", "tiap", "banyak", "sedikit", "beberapa", "sering", "jarang", "selalu", "kadang", "pernah", "sudah",
  "udah", "belum", "masih", "lagi", "sedang", "akan", "mau", "ingin", "pengen", "harus", "perlu", "boleh", "tidak", "nggak",
  "gak", "ga", "bukan", "jangan", "sangat", "sekali", "lebih", "paling", "agak", "cukup",
  // filler of "when did I last ..." and "how many times" questions
  "terakhir", "kemarin", "dulu", "pertama", "kali", "hari", "waktu", "saat", "ketika", "selama", "sering", "catatan",
  "tulisan", "diary", "jurnal", "entri", "tulis", "menulis", "ceritakan", "cerita", "ingat", "ingatkan", "sebutkan", "tunjukkan",
  "cari", "carikan", "lihat", "jelaskan",
  // english
  "the", "and", "for", "with", "was", "were", "are", "have", "has", "had", "did", "does", "what", "when", "where", "which",
  "who", "whom", "why", "how", "many", "much", "last", "time", "times", "ever", "my", "mine", "you", "your", "about", "from",
  "that", "this", "these", "those", "any", "into", "can", "could", "would", "should", "tell", "show", "find", "diary",
  "entry", "entries", "wrote", "write", "written",
]);

/** Letters and digits of any script, so "kalkulus," and "kalkulus" are one word. */
const WORD_PATTERN = /[\p{L}\p{N}]+/gu;

/**
 * The words of the question that can point at an entry, lower case, in the order
 * asked and without repeats. Empty when the question holds nothing to search for
 * (only filler), which the caller treats as "not found" without calling the model.
 */
export function extractSearchTerms(question: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];

  for (const match of question.toLowerCase().matchAll(WORD_PATTERN)) {
    const word = match[0];
    const isNumber = /^\d+$/.test(word);

    if (STOP_WORDS.has(word) || seen.has(word)) {
      continue;
    }

    // A short number ("10") can be the topic; a short word almost never is.
    if (word.length < MIN_WORD_LENGTH && !(isNumber && word.length >= 2)) {
      continue;
    }

    seen.add(word);
    terms.push(word);

    if (terms.length >= MAX_TERMS) {
      break;
    }
  }

  return terms;
}
