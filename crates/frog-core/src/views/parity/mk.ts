import { writeFileSync } from "node:fs";
import { buildDataset } from "./dataset";
const t = buildDataset();
const tz = process.env.TZ ?? "UTC";
writeFileSync(`fixtures/demo.${tz.replace("/", "_")}.json`, JSON.stringify(t));
console.log(tz, Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length])));
