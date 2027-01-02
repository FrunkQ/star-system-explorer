import type { JobSpec } from "../../contracts/src/index.ts";

/**
 * A kernel as a worker compiled it, and its build id (the hash of the bytes it came from). Handed to another worker, it
 * is not fetched, hashed or compiled again, and the browser shares the machine code it makes as it runs: WebKit has room
 * for only so much of that, and slows every kernel several times over once separate copies fill it.
 */
export interface CompiledKernel {
  module: WebAssembly.Module;
  build: string;
}

/** Main thread to worker. */
export type ToWorker =
  | { kind: "init"; jsUrl: string; wasmBytes?: Uint8Array; compiled?: CompiledKernel; pool?: number; budget?: number }
  | { kind: "call"; id: number; request: string; lane?: boolean }
  | { kind: "job"; id: number; job: JobSpec; budget: number }
  | { kind: "cancel"; id: number }
  /** To one of a pool's workers (pool.ts): a job, answered by `made`. */
  | { kind: "work"; job: Uint8Array };

/**
 * Worker to main thread. Responses carry the kernel's JSON text unchanged,
 * plus two measurements read outside the kernel (PF1): `ms`, the time the
 * kernel itself spent on it (a job: all its steps), and `mem`, the size of the
 * kernel's WebAssembly memory afterwards in bytes. Neither enters a hash.
 * With a pool, `went` says how its work has gone so far (crates/sse-kernel/src/pool.rs `Went`, JSON).
 * A call asked on the binary lane (OT2) also carries `lanes`, the answer's
 * byte segments in order, transferred rather than copied.
 */
export type FromWorker =
  | { kind: "ready"; compiled?: CompiledKernel }
  | { kind: "init_failed"; message: string }
  /** The kernel stopped in the middle of a call (out of memory, say): that call has no answer, and it can't be trusted with another. */
  | { kind: "crashed"; message: string }
  | { kind: "response"; id: number; response: string; ms?: number; mem?: number; lanes?: ArrayBuffer[]; went?: string }
  | { kind: "progress"; id: number; done: number; total: number }
  | { kind: "made"; made: Uint8Array };

/** Anything that can carry messages both ways (Web Worker, Node worker thread). */
export interface Port {
  postMessage(m: unknown, transfer?: Transferable[]): void;
  onMessage(cb: (m: unknown) => void): void;
}
