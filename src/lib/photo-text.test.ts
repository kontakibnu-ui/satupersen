import { describe, expect, it } from "vitest";
import { cleanPhoto, fitWithin, MAX_PHOTO_SIDE } from "./photo-text";

/** A picture of `paper(x)` grey with dark bars on it, as RGBA. */
function picture(width: number, height: number, paper: (x: number) => number, bars: { x: number; y: number; w: number; h: number; share: number }[]) {
  const rgba = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const bar = bars.find((candidate) => x >= candidate.x && x < candidate.x + candidate.w && y >= candidate.y && y < candidate.y + candidate.h);
      const grey = Math.round(paper(x) * (bar ? bar.share : 1));
      const at = (y * width + x) * 4;

      rgba[at] = grey;
      rgba[at + 1] = grey;
      rgba[at + 2] = grey;
      rgba[at + 3] = 255;
    }
  }

  return rgba;
}

const redOf = (rgba: Uint8ClampedArray, width: number, x: number, y: number) => rgba[(y * width + x) * 4];

describe("cleanPhoto", () => {
  it("turns plain grey paper white, whatever its grey is", () => {
    for (const grey of [90, 170, 235]) {
      const out = cleanPhoto(picture(120, 80, () => grey, []), 120, 80);

      expect(redOf(out, 120, 10, 10)).toBe(255);
      expect(redOf(out, 120, 60, 40)).toBe(255);
      expect(redOf(out, 120, 110, 70)).toBe(255);
    }
  });

  it("keeps a letter dark in the bright corner and in the shadow alike", () => {
    // Paper goes from bright (235) on the left to deep shadow (70) on the right;
    // a bar of ink is 45% of the paper wherever it sits.
    const width = 240;
    const height = 80;
    const paper = (x: number) => 235 - (165 * x) / (width - 1);
    const bars = [
      { x: 30, y: 30, w: 3, h: 20, share: 0.45 },
      { x: 120, y: 30, w: 3, h: 20, share: 0.45 },
      { x: 205, y: 30, w: 3, h: 20, share: 0.45 },
    ];
    const out = cleanPhoto(picture(width, height, paper, bars), width, height);

    for (const bar of bars) {
      expect(redOf(out, width, bar.x + 1, 40), `ink at x=${bar.x}`).toBeLessThan(40);
    }

    // The paper beside each bar, bright or shadowed, is white.
    for (const x of [15, 60, 105, 150, 190, 225]) {
      expect(redOf(out, width, x, 40), `paper at x=${x}`).toBeGreaterThan(245);
    }
  });

  it("leaves a mid grey on the soft edge of a letter, not a hard step", () => {
    const out = cleanPhoto(picture(120, 80, () => 200, [{ x: 50, y: 30, w: 3, h: 20, share: 0.8 }]), 120, 80);
    const edge = redOf(out, 120, 51, 40);

    expect(edge).toBeGreaterThan(60);
    expect(edge).toBeLessThan(220);
  });

  it("gives opaque grey pixels of the same size", () => {
    const out = cleanPhoto(picture(60, 40, (x) => 100 + x, [{ x: 20, y: 10, w: 4, h: 12, share: 0.5 }]), 60, 40);

    expect(out).toHaveLength(60 * 40 * 4);

    for (let at = 0; at < out.length; at += 4) {
      expect(out[at + 3]).toBe(255);
      expect(out[at]).toBe(out[at + 1]);
      expect(out[at]).toBe(out[at + 2]);
    }
  });

  it("copes with a black picture and with a picture smaller than its own window", () => {
    expect(redOf(cleanPhoto(new Uint8ClampedArray(10 * 10 * 4), 10, 10), 10, 5, 5)).toBe(255);
    expect(cleanPhoto(picture(3, 2, () => 150, []), 3, 2)).toHaveLength(3 * 2 * 4);
    expect(cleanPhoto(new Uint8ClampedArray(0), 0, 0)).toHaveLength(0);
  });

  it("refuses pixels that do not fit the size, instead of reading past the end", () => {
    expect(() => cleanPhoto(new Uint8ClampedArray(10), 3, 3)).toThrow(/do not fit/);
    expect(() => cleanPhoto(new Uint8ClampedArray(16), 2.5, 2)).toThrow(/whole/);
    expect(() => cleanPhoto(new Uint8ClampedArray(0), -1, 0)).toThrow(/whole/);
  });
});

describe("fitWithin", () => {
  it("scales a big picture down to the longest side and keeps its shape", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: MAX_PHOTO_SIDE, height: 1500 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1500, height: MAX_PHOTO_SIDE });
    expect(fitWithin(9000, 3000, 900)).toEqual({ width: 900, height: 300 });
  });

  it("never scales a picture up", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(2000, 2000)).toEqual({ width: 2000, height: 2000 });
  });

  it("never returns a side below one pixel", () => {
    expect(fitWithin(10_000, 1, 100)).toEqual({ width: 100, height: 1 });
  });
});
