// Release-build perf marks (console.log is dropped in Release): lines land in Documents/frog-perf.log via the native module.
import { perfLog } from "../../engine/native";
export const mark = (label: string, ms: number) => { try { perfLog(`wp6 ${label} ${ms.toFixed(1)}ms @${Date.now()}`); } catch {} };
