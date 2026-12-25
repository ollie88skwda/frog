import { requireNativeModule } from "expo-modules-core";

/** One piece of text and where it sits: fractions of the page, `y` (its middle) counted from the bottom. */
export type OcrLineRaw = { text: string; confidence: number; x: number; y: number; h: number; page: number };
type Native = {
  readImage(uri: string): Promise<OcrLineRaw[]>;
  readPdf(uri: string): Promise<{ text: string; lines: OcrLineRaw[] }>;
};

/** On-device Vision/PDFKit reader. Throws if the native module is missing (older dev build). */
export const FrogOcr = requireNativeModule<Native>("FrogOcr");
