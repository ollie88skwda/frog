import { requireNativeModule } from "expo-modules-core";

export type OcrLineRaw = { text: string; confidence: number };
type Native = {
  readImage(uri: string): Promise<OcrLineRaw[]>;
  readPdf(uri: string): Promise<{ text: string; lines: OcrLineRaw[] }>;
};

/** On-device Vision/PDFKit reader. Throws if the native module is missing (older dev build). */
export const FrogOcr = requireNativeModule<Native>("FrogOcr");
