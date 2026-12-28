// Run the wasm harness in Node and compare with the golden file. Exit 1 on mismatch.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const wasm = await import(join(here, "pkg/sse_harness_wasm.js"));
const { initSync, harness_run, engines_run } = wasm;
initSync({ module: readFileSync(join(here, "pkg/sse_harness_wasm_bg.wasm")) });
// BP1: no pack text is compiled in; hand over the built-in files from the repo.
for (const p of JSON.parse(wasm.builtin_missing())) wasm.provide_builtin(p, readFileSync(join(here, "../..", p), "utf8"));
// L7: and every on-demand file (measured heights), so a read of a real world answers as natively.
for (const p of readFileSync(join(here, "../..", "crates/sse-builtin/on-demand.txt"), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")))
  wasm.provide_on_demand(p, readFileSync(join(here, "../..", p)));
const r = JSON.parse(harness_run());
const g = JSON.parse(readFileSync(join(here, "../golden/harness.json"), "utf8"));
const ok = r.overall === g.overall && r.encoding_failures === 0;
console.log(`node ${process.version}: ${ok ? "PASS" : "FAIL"} overall ${r.overall}`);
// Every engine scenario against its native golden file: one per file in
// tests/golden/ (but the hash harness's), so a golden the browser never runs fails here.
const inputs = {};
for (const p of JSON.parse(wasm.engine_inputs())) inputs[p] = readFileSync(join(here, "../..", p), "utf8");
const e = JSON.parse(engines_run(JSON.stringify(inputs)));
const names = readdirSync(join(here, "../golden")).filter((f) => f.endsWith(".json") && f !== "harness.json").map((f) => f.slice(0, -5)).sort();
const bad = names.filter((k) => JSON.stringify(e[k]) !== JSON.stringify(JSON.parse(readFileSync(join(here, `../golden/${k}.json`), "utf8"))));
console.log(`node engines: ${bad.length ? "FAIL " + bad.join(", ") : "PASS " + names.join(", ")}`);
process.exit(ok && !bad.length ? 0 : 1);
