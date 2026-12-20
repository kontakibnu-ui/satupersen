/**
 * Cuts one diary entry into pieces a vector can describe (PRD.md ASK-12).
 *
 * A vector of a whole long entry blurs everything in it into one average, so a
 * question about one thing in the entry would not come close. Pieces of about
 * 750 characters keep one thought each. Cuts fall on paragraph breaks first,
 * then on sentence ends, then on spaces, and only as a last resort in the middle
 * of a word.
 *
 * Positions are counted in code points (an emoji is one), the same way Postgres
 * counts characters, because the database cuts the piece out of `entries.content`
 * with `substr` and no text is stored twice. JavaScript's own string indexes
 * count UTF-16 units, so they are never used for a position here.
 */

/** A piece is at most this long before the overlap is added. */
export const CHUNK_TARGET_CHARS = 750;
/** How much of the previous piece is repeated at the start of the next one, inside a paragraph. */
export const CHUNK_OVERLAP_CHARS = 100;
export const MAX_CHUNK_CHARS = CHUNK_TARGET_CHARS + CHUNK_OVERLAP_CHARS;
/** An entry holds 5000 characters at most (src/lib/entries.ts), so this is never reached by honest text. */
export const MAX_CHUNKS_PER_ENTRY = 10;

export type Chunk = {
  index: number;
  /** Code point offsets into the entry: the piece is `[start, end)`. */
  start: number;
  end: number;
  text: string;
};

type Unit = { start: number; end: number; startsParagraph: boolean };

const SENTENCE_END = new Set([".", "!", "?", "…"]);

export function chunkEntry(content: string): Chunk[] {
  const chars = Array.from(content);
  const isSpace = (position: number): boolean => /\s/u.test(chars[position]);

  let from = 0;
  let to = chars.length;

  while (from < to && isSpace(from)) {
    from += 1;
  }

  while (to > from && isSpace(to - 1)) {
    to -= 1;
  }

  if (from === to) {
    return [];
  }

  const make = (index: number, start: number, end: number): Chunk => ({
    index,
    start,
    end,
    text: chars.slice(start, end).join(""),
  });

  if (to - from <= CHUNK_TARGET_CHARS) {
    return [make(0, from, to)];
  }

  const units = splitIntoUnits(chars, from, to);
  const spans: { start: number; end: number }[] = [];
  let current: { start: number; end: number } | null = null;

  for (const unit of units) {
    if (current && unit.end - current.start <= CHUNK_TARGET_CHARS) {
      current.end = unit.end;
      continue;
    }

    let start = unit.start;

    // Inside a paragraph the next piece begins a little before the cut, so a
    // thought that straddles it is whole in at least one piece.
    if (current && !unit.startsParagraph) {
      start = Math.max(current.end - CHUNK_OVERLAP_CHARS, current.start + 1, unit.end - MAX_CHUNK_CHARS);

      // Begin on the start of a word, never in the middle of one.
      while (start < unit.start && start > 0 && !isSpace(start - 1)) {
        start += 1;
      }

      while (start < unit.start && isSpace(start)) {
        start += 1;
      }
    }

    if (current) {
      spans.push(current);
    }

    current = { start, end: unit.end };
  }

  if (current) {
    spans.push(current);
  }

  return spans.slice(0, MAX_CHUNKS_PER_ENTRY).map((span, index) => make(index, span.start, span.end));
}

/**
 * The entry as pieces no longer than `CHUNK_TARGET_CHARS`: paragraphs, and a
 * paragraph that is too long as sentences, and a sentence that is too long as
 * runs of words.
 */
function splitIntoUnits(chars: string[], from: number, to: number): Unit[] {
  const units: Unit[] = [];

  for (const paragraph of splitParagraphs(chars, from, to)) {
    let first = true;

    for (const sentence of paragraph.end - paragraph.start <= CHUNK_TARGET_CHARS
      ? [paragraph]
      : splitSentences(chars, paragraph.start, paragraph.end)) {
      for (const run of sentence.end - sentence.start <= CHUNK_TARGET_CHARS
        ? [sentence]
        : splitWords(chars, sentence.start, sentence.end)) {
        units.push({ start: run.start, end: run.end, startsParagraph: first });
        first = false;
      }
    }
  }

  return units;
}

type Span = { start: number; end: number };

/** Text between blank lines (a run of white space with two line breaks in it). */
function splitParagraphs(chars: string[], from: number, to: number): Span[] {
  const spans: Span[] = [];
  let start = from;
  let position = from;

  while (position < to) {
    if (/\s/u.test(chars[position])) {
      let end = position;
      let lineBreaks = 0;

      while (end < to && /\s/u.test(chars[end])) {
        if (chars[end] === "\n") {
          lineBreaks += 1;
        }

        end += 1;
      }

      if (lineBreaks >= 2) {
        spans.push({ start, end: position });
        start = end;
      }

      position = end;
      continue;
    }

    position += 1;
  }

  if (start < to) {
    spans.push({ start, end: to });
  }

  return spans.filter((span) => span.end > span.start);
}

/** Sentences end at . ! ? … followed by white space, or at a line break. */
function splitSentences(chars: string[], from: number, to: number): Span[] {
  const spans: Span[] = [];
  let start = from;

  for (let position = from; position < to; position += 1) {
    const endsHere =
      chars[position] === "\n" ||
      (SENTENCE_END.has(chars[position]) && (position + 1 >= to || /\s/u.test(chars[position + 1])));

    if (!endsHere) {
      continue;
    }

    const end = chars[position] === "\n" ? position : position + 1;

    if (end > start) {
      spans.push({ start, end });
    }

    start = position + 1;

    while (start < to && /\s/u.test(chars[start])) {
      start += 1;
    }

    position = start - 1;
  }

  if (start < to) {
    spans.push({ start, end: to });
  }

  return spans;
}

/** Runs of words no longer than the target; a single word longer than that is cut where it stands. */
function splitWords(chars: string[], from: number, to: number): Span[] {
  const spans: Span[] = [];
  let start = from;

  while (to - start > CHUNK_TARGET_CHARS) {
    let end = start + CHUNK_TARGET_CHARS;

    while (end > start + 1 && !/\s/u.test(chars[end - 1]) && !/\s/u.test(chars[end])) {
      end -= 1;
    }

    // No space anywhere in the window: cut inside the word.
    if (end <= start + 1) {
      end = start + CHUNK_TARGET_CHARS;
    }

    let trimmed = end;

    while (trimmed > start && /\s/u.test(chars[trimmed - 1])) {
      trimmed -= 1;
    }

    spans.push({ start, end: trimmed });
    start = end;

    while (start < to && /\s/u.test(chars[start])) {
      start += 1;
    }
  }

  if (start < to) {
    spans.push({ start, end: to });
  }

  return spans;
}
