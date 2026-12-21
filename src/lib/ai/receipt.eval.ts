import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readReceipt } from "@/lib/ai/openrouter";
import cases from "./receipt-eval-texts.json";

/**
 * Eval of "Isi dari screenshot" (PRD.md EXP-7) against the real model: the
 * form it fills from OCR text of a shop receipt photo and of a bank screenshot.
 * Not part of `npm test`: it is billed, so it runs only through
 * `npm run eval:receipt`.
 *
 * The texts are what the phone's OCR reads from fictional pictures (a drawn
 * receipt photographed badly: straight, tilted and shaded, and three fictional
 * bank screenshots), so no real shop or person is in them. Each case is sent
 * EVAL_RUNS times (default 3) and passes when nearly every run gets the day and
 * the amount right. In three café photos the OCR itself printed the total
 * wrongly (79.695 read as 19.695 or 719.695, sometimes on two lines); those
 * cases also accept any total the OCR printed, because the model must not
 * invent a number the text does not show, and the user corrects it in
 * "Cek hasil".
 */

if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const RUNS = Number(process.env.EVAL_RUNS ?? 3);
const TODAY = "2026-12-21";
const MIN_RIGHT_SHARE = 0.8;

/** The totals the OCR printed where they differ from the receipt (79.695), one per misread line. */
const OCR_PRINTED_TOTALS: Record<string, number[]> = {
  "kafe-lurus": [19695],
  "kafe-miring": [19695, 719695],
  "kafe-gelap": [719695],
};

type Case = (typeof cases)[number];

describe("receipt reading against the real model", () => {
  for (const item of cases as Case[]) {
    it(`${item.kind} ${item.id}`, { timeout: 180_000 }, async () => {
      const readings = await Promise.all(
        Array.from({ length: RUNS }, () => readReceipt({ text: item.text, today: TODAY })),
      );

      const accepted = [item.expect.amount, ...(OCR_PRINTED_TOTALS[item.id] ?? [])];
      const right = readings.filter(({ reading }) => {
        return (
          reading.found &&
          reading.type === item.expect.type &&
          reading.date === item.expect.date &&
          reading.amount !== null &&
          accepted.includes(reading.amount)
        );
      });

      const exact = readings.filter(({ reading }) => reading.amount === item.expect.amount).length;
      console.log(
        `${item.id.padEnd(18)} right ${right.length}/${RUNS}, exact total ${exact}/${RUNS}`,
        readings.map(({ reading }) => `${reading.found ? "found" : "NOT-FOUND"} ${reading.amount} ${reading.date} "${reading.note}"`).join(" | "),
      );

      expect(right.length / RUNS).toBeGreaterThanOrEqual(MIN_RIGHT_SHARE);
    });
  }
});
