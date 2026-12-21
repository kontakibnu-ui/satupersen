/**
 * Makes a photo of a paper receipt readable for OCR (PRD.md EXP-7). A photo has
 * what a screenshot never has: one side of the page in shadow, paper that is
 * grey instead of white, and noise. The OCR engine chooses its own black and
 * white threshold for the whole picture, so a shadow turns half the receipt
 * into a dark block. Here every pixel is compared with the paper around it
 * instead, so a letter stays a letter in the bright corner and in the shadow.
 *
 * Pure functions on pixel arrays, so they are tested without a browser. The
 * browser side (decoding the file, drawing to a canvas) is in
 * src/app/(app)/expenses/read-image-text.ts.
 */

/** The longest side the OCR reads. Larger pictures are scaled down first. */
export const MAX_PHOTO_SIDE = 2000;

/** The size of a picture scaled down to fit `max` on its longest side, never up. */
export function fitWithin(width: number, height: number, max: number = MAX_PHOTO_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));

  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A pixel at or above this share of the paper around it is paper; at or below INK it is ink. */
const PAPER_SHARE = 0.95;
const INK_SHARE = 0.6;

/**
 * Returns RGBA pixels of the same size: white paper and dark ink, grey only on
 * the soft edge of a letter. Each pixel is turned into grey, divided by the
 * average grey of the square around it (a side of about 1/24 of the picture),
 * and stretched so that INK_SHARE of the surroundings and below is black and
 * PAPER_SHARE and above is white.
 */
export function cleanPhoto(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray<ArrayBuffer> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) {
    throw new Error("cleanPhoto: the size must be whole, non-negative numbers");
  }

  const pixels = width * height;

  if (rgba.length !== pixels * 4) {
    throw new Error(`cleanPhoto: ${rgba.length} values do not fit ${width} by ${height} RGBA pixels`);
  }

  const grey = new Uint8Array(pixels);

  for (let i = 0, p = 0; i < pixels; i += 1, p += 4) {
    grey[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }

  // Running sums, so the average of any square is four lookups however big it is.
  const stride = width + 1;
  const sums = new Float64Array(stride * (height + 1));

  for (let y = 0; y < height; y += 1) {
    let row = 0;

    for (let x = 0; x < width; x += 1) {
      row += grey[y * width + x];
      sums[(y + 1) * stride + x + 1] = sums[y * stride + x + 1] + row;
    }
  }

  const radius = Math.max(8, Math.round(Math.max(width, height) / 48));
  const span = PAPER_SHARE - INK_SHARE;
  const out = new Uint8ClampedArray(pixels * 4);

  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);

    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const total = sums[bottom * stride + right] - sums[top * stride + right] - sums[bottom * stride + left] + sums[top * stride + left];
      const mean = total / ((bottom - top) * (right - left));
      const share = mean > 0 ? grey[y * width + x] / mean : 1;
      const value = ((share - INK_SHARE) / span) * 255;
      const at = (y * width + x) * 4;

      out[at] = value;
      out[at + 1] = value;
      out[at + 2] = value;
      out[at + 3] = 255;
    }
  }

  return out;
}
