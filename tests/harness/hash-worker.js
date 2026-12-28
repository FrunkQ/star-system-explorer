// The hash harness and the engine scenarios, off the page's thread. Both are long synchronous kernel calls (about
// 20 s in Chromium on CI, more in WebKit); run on the page's thread they held up every reply of the kernel contract's
// workers, which the page drives one request at a time, so the three checks ran one after another and WebKit came
// within seconds of the browser runner's limit (CI on main, 6 Dec 2026). Here they run beside the contract. Where
// they run changes no digest.
import init, * as wasm from "./pkg/sse_harness_wasm.js";
import { provideBuiltin, readBuiltin } from "./pkg/client/builtin.js";

// The files the engine scenarios read that are not built in (a game pack, a test fixture), copied beside the page by
// scripts/build-harness.sh.
async function engineInputs() {
  const out = {};
  for (const p of JSON.parse(wasm.engine_inputs())) out[p] = await (await fetch(new URL(`./pkg/inputs/${p}`, import.meta.url), { cache: "no-store" })).text();
  return JSON.stringify(out);
}

// The message is the kernel's address: the scenarios read the built-in files beside it.
onmessage = async (e) => {
  try {
    const files = readBuiltin(e.data);
    await init();
    // BP1: the kernel compiles in no pack text; hand it the built-in files first.
    const b = await files;
    provideBuiltin(wasm, b.texts);
    // L7: and every on-demand file (measured heights), so a read of a real world answers as natively.
    for (const [path, url] of b.onDemand) wasm.provide_on_demand(path, new Uint8Array(await (await fetch(url)).arrayBuffer()));
    const t0 = performance.now(); // display only; never enters a hash
    const report = wasm.harness_run();
    const ms = performance.now() - t0;
    postMessage({ report, ms, engines: wasm.engines_run(await engineInputs()) });
  } catch (e) {
    postMessage({ error: String(e?.message ?? e) });
  }
};
