// A kernel that stops in the middle of a call (a trap: out of memory, say) says so to the page, which would otherwise
// wait for an answer that never comes. The real worker, with a stand-in kernel that stops when asked to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { KernelClient } from "../src/index.ts";

test("a kernel that stops in a call tells the page why", async () => {
  const glue = `export default async () => ({}); export const builtin_missing = () => "[]"; export class Kernel { handle(r) { if (r.includes("stop")) throw new Error("unreachable"); return '{"type":"fine"}'; } }`;
  const dir = mkdtempSync(join(tmpdir(), "crash-"));
  writeFileSync(join(dir, "glue.mjs"), glue);
  const worker = new Worker(new URL("../src/worker.ts", import.meta.url));
  worker.on("error", () => {}); // Node ends a worker for the error a browser only prints
  try {
    const client = new KernelClient({ postMessage: (m) => worker.postMessage(m), onMessage: (cb) => void worker.on("message", cb) }, { jsUrl: pathToFileURL(join(dir, "glue.mjs")).href, wasmBytes: new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]) });
    const why = new Promise<string>((r) => (client.onCrash = r));
    assert.equal(await client.callRaw('{"op":"hello"}'), '{"type":"fine"}');
    void client.callRaw('{"op":"stop"}');
    assert.match(await why, /unreachable/);
  } finally {
    await worker.terminate();
    rmSync(dir, { recursive: true });
  }
});
