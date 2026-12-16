import { FrogOcr } from "../../../modules/frog-ocr/src";
import type { OcrLine } from "./core/ocr/types";

/** Image or PDF -> text lines, read on this device (Vision / PDF text layer). */
export async function readWithVision(uri: string, kind: "image" | "pdf"): Promise<OcrLine[]> {
  if (kind === "image") {
    const r = await FrogOcr.readImage(uri);
    return r.map((l) => ({ text: l.text, confidence: l.confidence }));
  }
  const r = await FrogOcr.readPdf(uri);
  if (r.text) return r.text.split("\n").filter((t) => t.trim()).map((text) => ({ text, confidence: 1 }));
  return r.lines.map((l) => ({ text: l.text, confidence: l.confidence }));
}
