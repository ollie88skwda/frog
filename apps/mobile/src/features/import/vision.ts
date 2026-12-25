import { FrogOcr } from "../../../modules/frog-ocr/src";
import { joinRows } from "./core/ocr/rows";
import type { OcrLine } from "./core/ocr/types";

/** Image or PDF -> text lines, read on this device (Vision / PDF text layer). */
export async function readWithVision(
  uri: string,
  kind: "image" | "pdf",
): Promise<OcrLine[]> {
  if (kind === "image") return joinRows(await FrogOcr.readImage(uri));
  const r = await FrogOcr.readPdf(uri);
  if (r.text)
    return r.text
      .split("\n")
      .filter((t) => t.trim())
      .map((text) => ({ text, confidence: 1 }));
  return joinRows(r.lines);
}
