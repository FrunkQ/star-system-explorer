// A kernel in a Node worker thread, for tests.
import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { KernelClient, type Port } from "../../kernel-client/src/index.ts";

const root = new URL("../../../", import.meta.url);

/**
 * A worker holds the test process open only while it owes an answer: a test that throws while it holds a kernel
 * (before its own `finally`, or with none) would otherwise leave the worker running and Node waiting on it, so the run
 * hangs until CI's time limit instead of failing in seconds. Every ask the worker answers (init, call, job) holds it;
 * the answer lets it go. Progress and cancel messages owe nothing.
 */
function heldWhileAsked(worker: Worker): Port {
  let owed = 0;
  worker.unref();
  const hold = (d: number) => {
    owed += d;
    if (owed > 0) worker.ref();
    else worker.unref();
  };
  return {
    postMessage: (m) => {
      const kind = (m as { kind?: string }).kind;
      if (kind !== "cancel") hold(1);
      worker.postMessage(m);
    },
    onMessage: (cb) =>
      worker.on("message", (m: { kind?: string }) => {
        if (m?.kind !== "progress") hold(-1);
        cb(m);
      }),
  };
}

/** A kernel, plus `scratch`, which starts a second one for trials (Session.open's scratch). */
export function nodeKernel(): { client: KernelClient; scratch: (pool?: number) => KernelClient; close: () => Promise<number> } {
  const workers: Worker[] = [];
  const jsUrl = new URL("packages/kernel-client/wasm/sse_wasm.js", root).href;
  const wasmBytes = readFileSync(new URL("packages/kernel-client/wasm/sse_wasm_bg.wasm", root));
  // `SSE_POOL=3`: every test here through a pool of kernels, whose answers are one kernel's.
  const start = (pool = Number(process.env.SSE_POOL ?? 0)) => {
    const worker = new Worker(new URL("packages/kernel-client/src/worker.ts", root));
    workers.push(worker);
    return new KernelClient(heldWhileAsked(worker), { jsUrl, wasmBytes, pool });
  };
  const client = start();
  return { client, scratch: start, close: async () => (await Promise.all(workers.map((w) => w.terminate())))[0]! };
}
