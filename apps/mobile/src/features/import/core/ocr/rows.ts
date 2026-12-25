import type { OcrLine } from "./types";

export type OcrPiece = OcrLine & {
  x: number;
  /** Middle of the text, 0 at the bottom of the page. */
  y: number;
  h: number;
  page: number;
};

/**
 * Vision reads "1", "100 kg x 8" in a table as two separate pieces, and a set split that way is lost.
 * Put pieces that sit side by side back on one line, top to bottom, left to right.
 */
export function joinRows(pieces: OcrPiece[]): OcrLine[] {
  const rows: OcrPiece[][] = [];
  for (const p of [...pieces].sort((a, b) => a.page - b.page || b.y - a.y)) {
    const first = rows.at(-1)?.[0];
    if (
      first &&
      first.page === p.page &&
      first.y - p.y < Math.min(first.h, p.h) / 2
    )
      rows.at(-1)!.push(p);
    else rows.push([p]);
  }
  return rows.map((r) => {
    r.sort((a, b) => a.x - b.x);
    return {
      text: r.map((p) => p.text).join(" "),
      confidence: Math.min(...r.map((p) => p.confidence)),
    };
  });
}
