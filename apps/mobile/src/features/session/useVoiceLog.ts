import { useCallback, useEffect, useRef, useState } from "react";
import { useCall } from "../../engine";
import type { Id, WeightUnit } from "../../engine/types";

import { matchBlocks } from "./matchBlocks";
export { matchBlocks };
type Block = { id: Id; name: string };
/** `weightDisplay` is in `unit` as said; the screen converts it for the exercise it lands on (`spokenWeight`). */
export type VoiceMatch = { blockId: Id; weightDisplay: number | null; unit: WeightUnit; unitExplicit: boolean; reps: number | null; ambiguous: Block[] | null };
type Parsed = { name: string; weightDisplay: number | null; unit: WeightUnit; unitExplicit: boolean; reps: number | null } | null;

export function useVoiceLog({ unit, blocks, onMatch, onMessage }: {
  unit: WeightUnit; blocks: Block[]; onMatch: (r: VoiceMatch) => void; onMessage: (text: string) => void;
}) {
  const call = useCall();
  const [listening, setListening] = useState(false);
  const live = useRef({ unit, blocks, onMatch, onMessage, call });
  live.current = { unit, blocks, onMatch, onMessage, call };
  const subs = useRef<{ remove(): void }[]>([]);

  const cleanup = useCallback(() => { subs.current.forEach((s) => s.remove()); subs.current = []; setListening(false); }, []);
  useEffect(() => () => {
    subs.current.forEach((s) => s.remove());
    subs.current = [];
    try { (require("expo-speech-recognition").ExpoSpeechRecognitionModule).abort(); } catch {}
  }, []);

  const handle = useCallback((text: string) => {
    const l = live.current;
    const p = (l.call as unknown as (m: string, a: unknown) => Parsed)("voice.parse", { text, defaultUnit: l.unit });
    if (!p) return l.onMessage("Didn't catch that");
    const m = matchBlocks(p.name, l.blocks);
    if (!m.length) return l.onMessage(`No exercise called "${p.name}" in this workout`);
    l.onMatch({ blockId: m[0].id, weightDisplay: p.weightDisplay, unit: p.unit, unitExplicit: p.unitExplicit, reps: p.reps, ambiguous: m.length > 1 ? m : null });
  }, []);

  const start = useCallback(async () => {
    if (subs.current.length) return;
    const { ExpoSpeechRecognitionModule: M } = require("expo-speech-recognition") as typeof import("expo-speech-recognition");
    try {
      const perm = await M.requestPermissionsAsync();
      if (!perm.granted) return live.current.onMessage("Allow microphone and speech recognition in Settings to log by voice");
      let got = false;
      subs.current = [
        M.addListener("result", (e) => {
          if (!e.isFinal || got) return;
          got = true;
          const t = e.results[0]?.transcript?.trim();
          if (t) handle(t); else live.current.onMessage("Didn't catch that");
        }),
        M.addListener("error", (e) => {
          if (e.error === "not-allowed") live.current.onMessage("Allow microphone and speech recognition in Settings to log by voice");
          else if (e.error !== "aborted" && !got) live.current.onMessage("Didn't catch that");
          got = true;
        }),
        M.addListener("end", () => {
          if (!got) live.current.onMessage("Didn't catch that");
          cleanup();
        }),
      ];
      setListening(true);
      M.start({ lang: "en-US", interimResults: false, continuous: false, requiresOnDeviceRecognition: M.supportsOnDeviceRecognition() });
    } catch {
      cleanup();
      live.current.onMessage("Voice logging isn't available right now");
    }
  }, [handle, cleanup]);

  const stop = useCallback(() => {
    try { (require("expo-speech-recognition").ExpoSpeechRecognitionModule).stop(); } catch {}
  }, []);

  return { listening, start, stop };
}
