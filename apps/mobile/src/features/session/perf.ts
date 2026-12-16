// Release-build perf marks (console.log is dropped in Release): lines land in Documents/frog-perf.log via the native module.
import { perfLog } from "../../engine/native";
export const mark = (label: string, ms: number) => { try { perfLog(`wp6 ${label} ${ms.toFixed(1)}ms @${Date.now()}`); } catch {} };
let tLog = 0;
export const markLogStart = () => { tLog = performance.now(); };
/** Called after the page committed a new logged row (layout effect). */
export const markRowVisible = () => { if (tLog) { requestAnimationFrame(() => { mark("tap-log-to-row-frame", performance.now() - tLog); tLog = 0; }); } };
