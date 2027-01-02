// EXPERIMENT: more kernels, working for one (crates/sse-kernel/src/pool.rs). The kernel that is asked, the master, keeps
// the queue of jobs and says which may run now; here are only the workers: started when there is work for them, handed one
// job each, closed when they have had none for a while. A worker is the same worker.js with the same compiled module, so
// it is the same build. Nothing here can change an answer: a worker that stops (out of memory, most often) is not replaced,
// and the master does its job itself; with none left the master works alone. Should the master stop, every ask on it fails,
// its worker says so, and the page asks its first kernel (DL13). A call that comes while a read waits on workers is answered at once, an edit too: the read
// is then answered for the world as changed, as one still queued behind the edit would have been.
import type { FromWorker, Port, ToWorker } from "./messages.ts";

/** The master's side of the pool (crates/sse-wasm). */
export interface PoolKernel {
  handle(request: string): string;
  handle_lane(request: string): string;
  ask(request: string, lane: boolean, ticket?: number): string | undefined;
  ticket(): number;
  workers_wanted(): number;
  next_job(worker: number): Uint8Array | undefined;
  job_done(worker: number, made: Uint8Array): Uint32Array;
  worker_gone(worker: number): Uint32Array;
  went(): string;
}

export interface PoolWorker extends Port {
  onLost(cb: () => void): void;
  close(): void;
}

/** A worker with nothing to do gives its memory back after this long. */
const IDLE_MS = 30_000;

export class Pool {
  /** The pack stack in force, as it was loaded: a worker loads the same before its next job. */
  stack = "";
  #workers = new Map<number, { port: PoolWorker; now: "starting" | "free" | "busy"; stack: string; idle?: ReturnType<typeof setTimeout> }>();
  #waiting = new Map<number, { ready: () => void; stop: (why: unknown) => void }>();
  #started = 0;

  #kernel: PoolKernel;
  #most: number;
  #start: () => PoolWorker;

  constructor(kernel: PoolKernel, most: number, start: () => PoolWorker) {
    this.#kernel = kernel;
    this.#most = most;
    this.#start = start;
  }

  /** `kernel.ask` until there is an answer; `take` runs with it, before the kernel is asked anything else. */
  async ask<T>(request: string, lane: boolean, take: (text: string) => T): Promise<T> {
    for (let ticket: number | undefined; ; ) {
      const alone = !this.#most;
      const text = !alone ? this.#kernel.ask(request, lane, ticket) : lane ? this.#kernel.handle_lane(request) : this.#kernel.handle(request);
      if (text !== undefined) return take(text);
      const n = (ticket = this.#kernel.ticket());
      const ready = new Promise<void>((ready, stop) => this.#waiting.set(n, { ready, stop }));
      this.#safely(() => this.#give());
      await ready;
    }
  }

  /** Every free worker its next job, and more workers if more could start. */
  #give(): void {
    for (const [id, w] of this.#workers) {
      if (w.now !== "free") continue;
      const job = this.#kernel.next_job(id);
      if (!job) continue;
      w.now = "busy";
      clearTimeout(w.idle);
      const post = (m: ToWorker, transfer?: Transferable[]) => w.port.postMessage(m, transfer);
      if (w.stack !== this.stack) post({ kind: "call", id: 0, request: (w.stack = this.stack) });
      post({ kind: "work", job }, [job.buffer as ArrayBuffer]);
    }
    const starting = [...this.#workers.values()].filter((w) => w.now === "starting").length;
    for (let n = this.#kernel.workers_wanted() - starting; n > 0 && this.#workers.size < this.#most; n--) this.#add();
  }

  #add(): void {
    const id = this.#started++;
    const port = this.#start();
    this.#workers.set(id, { port, now: "starting", stack: "" });
    port.onLost(() => this.#safely(() => this.#gone(id, "lost")));
    port.onMessage((raw) => this.#safely(() => {
      const m = raw as FromWorker;
      const w = this.#workers.get(id);
      if (!w || m.kind === "response") return;
      if (m.kind === "made") for (const t of this.#kernel.job_done(id, m.made)) this.#ready(t);
      else if (m.kind !== "ready") return this.#gone(id, "message" in m ? m.message : m.kind);
      w.now = "free";
      this.#give();
      if (this.#workers.get(id)?.now === "free") w.idle = setTimeout(() => this.#safely(() => this.#close(id)), IDLE_MS);
    }));
  }

  /** What the master is told outside an ask. If it stops there, no one waiting would ever hear: each ask is told. */
  #safely(f: () => void): void {
    try {
      f();
    } catch (e) {
      for (const w of this.#waiting.values()) w.stop(e);
      this.#waiting.clear();
    }
  }

  #ready(ticket: number): void {
    this.#waiting.get(ticket)?.ready();
    this.#waiting.delete(ticket);
  }

  #close(id: number): void {
    const w = this.#workers.get(id);
    if (!w) return;
    clearTimeout(w.idle);
    this.#workers.delete(id);
    w.port.close();
    for (const t of this.#kernel.worker_gone(id)) this.#ready(t);
  }

  #gone(id: number, why: string): void {
    if (!this.#workers.has(id)) return;
    this.#most--;
    console.warn(`a kernel's worker stopped (${why}): ${this.#most} at most from here on`);
    this.#close(id);
    if (this.#most) return this.#give();
    // No one is left for the jobs still queued: asked again, each ask is answered by the master itself.
    for (const t of [...this.#waiting.keys()]) this.#ready(t);
  }
}
