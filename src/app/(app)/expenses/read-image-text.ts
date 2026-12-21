import { cleanPhoto, fitWithin } from "@/lib/photo-text";

/**
 * Reads the text of a screenshot or a photo of a receipt on the phone (PRD.md
 * EXP-7), so the picture itself is never uploaded. tesseract.js runs in a web
 * worker; its engine and the Indonesian language data are served from /ocr on
 * this site (scripts/copy-ocr-assets.mjs), because the Content-Security-Policy
 * allows no other origin. The library is loaded only when a picture is chosen,
 * so the Uang screen does not carry it otherwise. The language data is about
 * 1 MB and the engine about 4 MB, both cached by the browser after the first
 * read.
 *
 * The picture is made paper-and-ink first (src/lib/photo-text.ts), and the
 * engine reads it as one block of text with its small tilt straightened. On
 * twelve fictional photos (four receipts, each straight, tilted and in shadow)
 * this read the day on all twelve and the total on nine; the engine's own
 * defaults read the day on one and the total on none. On three fictional bank
 * screenshots (light, dark, coloured header) it read the day and the total on
 * all three; the defaults read the total on one. The three misses are the
 * three photos of one café receipt, whose total the engine printed wrongly
 * (79.695 as 19.695).
 */

export type ReadStage = "preparing" | "reading";

/**
 * The picture as clean pixels, scaled down to what the engine needs. When the
 * browser cannot decode or draw it, the original goes to the engine as it is:
 * a screenshot still reads, and a photo that truly cannot be read ends in the
 * screen's own "tidak terbaca" answer.
 */
async function cleanedImage(image: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(image);

    try {
      const { width, height } = fitWithin(bitmap.width, bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });

      if (context === null) {
        return image;
      }

      context.drawImage(bitmap, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      context.putImageData(new ImageData(cleanPhoto(pixels.data, width, height), width, height), 0, 0);

      return await new Promise<Blob>((resolve) => {
        canvas.toBlob((blob) => resolve(blob ?? image), "image/png");
      });
    } finally {
      bitmap.close();
    }
  } catch {
    return image;
  }
}

export async function readImageText(
  image: Blob,
  onProgress: (stage: ReadStage, fraction: number) => void,
): Promise<string> {
  const tesseract = await import("tesseract.js");

  onProgress("preparing", 0);

  const cleaned = await cleanedImage(image);

  const worker = await tesseract.createWorker("ind", tesseract.OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/core",
    langPath: "/ocr/lang",
    // A worker from this origin, not a blob: URL, so the CSP needs no blob: source.
    workerBlobURL: false,
    logger: (message) => {
      onProgress(message.status === "recognizing text" ? "reading" : "preparing", message.progress);
    },
  });

  try {
    await worker.setParameters({ tessedit_pageseg_mode: tesseract.PSM.SINGLE_BLOCK });
    const { data } = await worker.recognize(cleaned, { rotateAuto: true });
    return data.text;
  } finally {
    await worker.terminate();
  }
}
