// Worker entry: owns one kernel instance. Works as a browser module worker
// and as a Node worker thread. The kernel is loaded on the first message, so
// this file has no static import of the generated wasm glue.
import type { Request, Response } from "../../contracts/src/index.ts";
import type { FromWorker, Port, ToWorker } from "./messages.ts";
import { provideBuiltin, provideWanted, readBuiltin, readIndex, type BuiltinGlue, type OnDemandGlue } from "./builtin.ts";
import { keptBudget } from "./budget.ts";
import { Pool, type PoolKernel, type PoolWorker } from "./pool.ts";

interface KernelLike {
  handle(request: string): string;
  /** OT2: the same answer with byte fields set aside; `lane_count` segments wait for `lane_take`. */
  handle_lane(request: string): string;
  lane_count(): number;
  lane_take(i: number): Uint8Array;
  /** KR2: the kept-results store's byte budget (absent in an older kernel build). */
  set_budget?(bytes: number): void;
  /** The build id (launch review 3.1): the SHA-256 of the wasm bytes, set before the first call. */
  set_stamp?(stamp: string): void;
  /** On one of a pool's workers: a job in, its result out. */
  run_job(job: Uint8Array): Uint8Array;
}

/** Hex SHA-256 of the kernel's wasm bytes: the build id every save, room and kept result is stamped with. */
async function buildId(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The kernel's module from what `init` was given: made already, bytes, or a download compiled as it arrives. */
async function compiledFrom(source: WebAssembly.Module | Uint8Array | Response): Promise<WebAssembly.Module> {
  if (source instanceof WebAssembly.Module) return source;
  if (!(source instanceof Response)) return WebAssembly.compile(source as BufferSource);
  // A site that sends the file under another type still loads, as it did through the glue.
  if (source.headers.get("content-type") !== "application/wasm") return WebAssembly.compile(await source.arrayBuffer());
  return WebAssembly.compileStreaming(source);
}

const yieldToEvents = () => new Promise<void>((r) => setTimeout(r, 0));
// Display only (PF1): how long the kernel took, read here, never inside it.
const now = () => (typeof performance !== "undefined" ? performance.now() : 0);

async function serve(port: Port, another: () => PoolWorker) {
  let kernel: KernelLike | undefined;
  let glueRef: OnDemandGlue | undefined;
  let onDemand = new Map<string, URL>();
  let pool: Pool | undefined;
  let memory: { buffer: ArrayBuffer } | undefined;
  const mem = () => memory?.buffer.byteLength;
  const cancelled = new Set<number>();
  const send = (m: FromWorker, transfer?: Transferable[]) => port.postMessage(m, transfer);
  const call = (req: Request): Response => JSON.parse(kernel!.handle(JSON.stringify(req))) as Response;

  /** L7: fetch the measured heights the last ask needed and does not hold. True: ask again. */
  const fetched = async (): Promise<boolean> => {
    if (!glueRef) return false;
    try {
      return (await provideWanted(glueRef, onDemand)) > 0;
    } catch (e) {
      console.warn(`measured heights not loaded: ${String(e)}`);
      return false;
    }
  };
  const answer = async (m: Extract<ToWorker, { kind: "call" }>, k: KernelLike) => {
    const t0 = now();
    const ask = () => (m.lane ? k.handle_lane(m.request) : k.handle(m.request));
    let response = ask();
    // L7: a request that touched a real world whose measured heights are not held yet was refused (or answered
    // without those tiles); fetch the files it asked for and ask again. Each file is fetched once per kernel.
    for (let tries = 0; tries < 3 && (await fetched()); tries++) response = ask();
    if (m.lane) {
      // OT2: the byte segments leave the kernel's memory once, as fresh buffers handed over, not copied again.
      const lanes: ArrayBuffer[] = [];
      for (let i = 0, n = k.lane_count(); i < n; i++) lanes.push(k.lane_take(i).buffer as ArrayBuffer);
      send({ kind: "response", id: m.id, response, ms: now() - t0, mem: mem(), lanes }, lanes);
      return;
    }
    send({ kind: "response", id: m.id, response, ms: now() - t0, mem: mem() });
  };
  /** A call whose slow parts other kernels work out. The answer and its segments are taken together, as other calls come between. */
  const pooled = async (k: KernelLike & PoolKernel, p: Pool, m: Extract<ToWorker, { kind: "call" }>) => {
    const t0 = now();
    const ask = () =>
      p.ask(m.request, !!m.lane, (text) => {
        const lanes = m.lane ? Array.from({ length: k.lane_count() }, (_, i) => k.lane_take(i).buffer as ArrayBuffer) : undefined;
        return { text, lanes, more: fetched() };
      });
    let a = await ask();
    for (let tries = 0; tries < 3 && (await a.more); tries++) a = await ask();
    if (a.text.startsWith('{"type":"stack_loaded"')) p.stack = m.request;
    send({ kind: "response", id: m.id, response: a.text, ms: now() - t0, mem: mem(), went: k.went(), ...(a.lanes ? { lanes: a.lanes } : {}) }, a.lanes);
  };

  port.onMessage(async (raw) => {
    const m = raw as ToWorker;
    if (m.kind === "init") {
      try {
        // BP1: the built-in packs download while the kernel compiles, and are handed over before it makes anything.
        const index = readIndex(m.jsUrl);
        const files = readBuiltin(m.jsUrl, index);
        files.catch(() => {}); // reported below, once the kernel says it needs them
        // A site names its kernel by its hash in that index; a kernel handed over as bytes, or not hashed, is the pair at jsUrl.
        const named = m.wasmBytes ? undefined : (await index).kernel;
        const glued = import(named ? new URL(named.glue, m.jsUrl).href : m.jsUrl);
        glued.catch(() => {}); // reported where it is awaited
        // The build id is the hash of the very bytes compiled: given bytes are hashed as they are; otherwise the wasm is
        // fetched once and the response cloned, one copy to streaming compile, one to the hash.
        let build: Promise<string>;
        let source: WebAssembly.Module | Uint8Array | Response;
        if (m.compiled) {
          // Another worker on this page fetched, hashed and compiled it.
          build = Promise.resolve(m.compiled.build);
          source = m.compiled.module;
        } else if (m.wasmBytes) {
          build = buildId(m.wasmBytes);
          source = m.wasmBytes;
        } else {
          const res = await fetch(new URL(named?.wasm ?? "sse_wasm_bg.wasm", m.jsUrl));
          if (!res.ok) throw new Error(`the kernel did not download (${res.status}); reload the page`);
          build = res.clone().arrayBuffer().then(buildId);
          source = res;
        }
        const glue = await glued;
        // The module is made here rather than by the glue, so that it can be handed on.
        const module = await compiledFrom(source);
        const exports = await glue.default({ module_or_path: module });
        // Wherever it came from (the site, its bucket, a cache), it runs only if it is the very kernel this site names.
        if (named && (await build) !== named.sha256) throw new Error("the kernel did not arrive as it was built; reload the page");
        memory = exports?.memory;
        if (JSON.parse((glue as BuiltinGlue).builtin_missing()).length) provideBuiltin(glue as BuiltinGlue, (await files).texts);
        // L7: older glue (or a test kernel) may lack the on-demand pair; then nothing is fetched later.
        if (typeof glue.on_demand_wanted === "function") {
          glueRef = glue as OnDemandGlue;
          onDemand = (await files).onDemand;
        }
        kernel = new glue.Kernel() as KernelLike;
        kernel.set_stamp?.(await build);
        // KR2: the kept-results store's budget from this device's memory (a worker sees navigator.deviceMemory too).
        kernel.set_budget?.(m.budget ?? keptBudget((globalThis as { navigator?: { deviceMemory?: number } }).navigator?.deviceMemory));
        const compiled = { module, build: await build };
        if (m.pool) {
          const start = () => {
            const w = another();
            // A worker keeps little: what it makes is kept by the kernel that asked, so here are only the last few worlds' atlases.
            w.postMessage({ kind: "init", jsUrl: m.jsUrl, compiled, budget: keptBudget(2) / 2 } satisfies ToWorker);
            return w;
          };
          pool = new Pool(kernel as KernelLike & PoolKernel, m.pool, start);
        }
        send({ kind: "ready", compiled });
      } catch (e) {
        send({ kind: "init_failed", message: String(e) });
      }
      return;
    }
    if (!kernel) return;
    if (m.kind === "cancel") {
      cancelled.add(m.id);
      return;
    }
    if (m.kind === "work") {
      try {
        let made = kernel.run_job(m.job);
        for (let tries = 0; tries < 3 && (await fetched()); tries++) made = kernel.run_job(m.job);
        send({ kind: "made", made }, [made.buffer as ArrayBuffer]);
      } catch (e) {
        // A kernel that trapped is not to be asked again: the pool closes this worker, and its master does the job.
        send({ kind: "crashed", message: String(e) });
      }
      return;
    }
    if (m.kind === "call") {
      try {
        if (pool) await pooled(kernel as KernelLike & PoolKernel, pool, m);
        else await answer(m, kernel);
      } catch (e) {
        send({ kind: "crashed", message: String(e) });
        throw e;
      }
      return;
    }
    // A long job runs in budgeted steps; between steps the worker yields to
    // its event loop, which is when a cancel message can arrive.
    let spent = 0;
    const t0 = now();
    const started = call({ op: "start_job", job: m.job });
    spent += now() - t0;
    if (started.type !== "job_started") {
      send({ kind: "response", id: m.id, response: JSON.stringify(started) });
      return;
    }
    const job = started.job;
    for (;;) {
      if (cancelled.delete(m.id)) {
        send({ kind: "response", id: m.id, response: kernel.handle(JSON.stringify({ op: "cancel_job", job })), ms: spent, mem: mem() });
        return;
      }
      const s0 = now();
      const text = kernel.handle(JSON.stringify({ op: "step_job", job, budget: m.budget }));
      spent += now() - s0;
      const r = JSON.parse(text) as Response;
      if (r.type === "job_progress") {
        send({ kind: "progress", id: m.id, done: r.done_units, total: r.total_units });
        await yieldToEvents();
        continue;
      }
      send({ kind: "response", id: m.id, response: text, ms: spent, mem: mem() });
      return;
    }
  });
}

const isNode = typeof process !== "undefined" && !!process.versions?.node;
if (isNode) {
  const { parentPort, Worker } = await import("node:worker_threads");
  if (parentPort) {
    const p = parentPort;
    const another = (): PoolWorker => {
      const w = new Worker(new URL(import.meta.url));
      return {
        postMessage: (m, transfer) => w.postMessage(m, transfer as never),
        onMessage: (cb) => w.on("message", cb),
        onLost: (cb) => void w.on("error", cb).on("exit", cb),
        close: () => void w.terminate(),
      };
    };
    serve({ postMessage: (m, transfer) => p.postMessage(m, transfer as never), onMessage: (cb) => p.on("message", cb) }, another);
  }
} else {
  const g = globalThis as unknown as { postMessage(m: unknown, transfer?: Transferable[]): void; addEventListener(t: string, cb: (e: MessageEvent) => void): void };
  const another = (): PoolWorker => {
    const w = new Worker(import.meta.url, { type: "module" });
    return {
      postMessage: (m, transfer) => w.postMessage(m, transfer ?? []),
      onMessage: (cb) => w.addEventListener("message", (e) => cb(e.data)),
      onLost: (cb) => {
        // Seen to here: left alone it would go on up to the page as an error of its own.
        w.addEventListener("error", (e) => (e.preventDefault(), cb()));
        w.addEventListener("messageerror", cb);
      },
      close: () => w.terminate(),
    };
  };
  serve({ postMessage: (m, transfer) => g.postMessage(m, transfer ?? []), onMessage: (cb) => g.addEventListener("message", (e) => cb(e.data)) }, another);
}
