import type { Answer, Ask, Cost, JobSpec, Op, Request, Response, TierDef } from "../../contracts/src/index.ts";
import type { CompiledKernel, FromWorker, Port, ToWorker } from "./messages.ts";

export type { Port } from "./messages.ts";

export interface JobOptions {
  /** Work units per step; smaller means more responsive cancellation. */
  budget?: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export interface Capability {
  tier: string;
  unitsPerSecond: number;
  runsUpTo: Cost;
}

export interface Edge {
  ok: boolean;
  /** Why not, and what would lift it. Shown to the user at the edge. */
  reason?: string;
}

const COST_ORDER: Cost[] = ["trivial", "light", "medium", "heavy"];

/**
 * One kernel call as the performance readout sees it (PF1). Times are read
 * on the page and in the worker, never inside the kernel, and never enter a
 * hash. `kernel_ms` is the kernel's own time; `total_ms` adds the trip to
 * the worker and any wait behind earlier calls.
 */
export interface CallTiming {
  op: string;
  /** The request's `detail` or `level`, when it names one (Orbit, Survey, ...). */
  detail?: string;
  /** A job (start, steps and finish together) rather than one call. */
  job: boolean;
  total_ms: number;
  kernel_ms?: number;
  bytes_in: number;
  bytes_out: number;
  /** The WebAssembly memory of every kernel the page is running, after the call, bytes. */
  wasm_bytes?: number;
}

/** Each running kernel's memory as it last said it. */
const held = new Map<KernelClient, number>();

let observer: ((t: CallTiming) => void) | null = null;

/** Watch every kernel call from every client on this page; null stops. Off by default: unwatched calls cost nothing extra. */
export function setCallObserver(fn: ((t: CallTiming) => void) | null): void {
  observer = fn;
}

const clock = () => (typeof performance !== "undefined" ? performance.now() : 0);
// Every caller writes the top-level op first, so a match near the start is enough for a readout
// (and a pack load of several megabytes is never scanned whole).
const opOf = (req: string) => /"op"\s*:\s*"([a-z_]+)"/.exec(req.slice(0, 256))?.[1] ?? "unknown";
const detailOf = (req: string) => /"(?:detail|level)"\s*:\s*"([A-Za-z_-]+)"/.exec(req.slice(0, 512))?.[1];

type Done = { response: string; ms?: number; mem?: number; lanes?: ArrayBuffer[] };

/** A byte field on the binary lane, as the kernel writes it (crates/sse-kernel/src/lane.rs). */
const LANE_TYPES = { u8: Uint8Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array } as const;
export type LaneArray = Uint8Array | Uint16Array | Int32Array | Uint32Array;

/**
 * Parse an answer asked on the binary lane (OT2): each `{"$lane": i, "type": t}` becomes segment `i` as a typed array of
 * type `t` (little-endian, as every platform the app runs on). Off the lane the same field is base64 text.
 */
export function parseLane(text: string, lanes: readonly ArrayBuffer[]): unknown {
  if (!lanes.length) return JSON.parse(text);
  return JSON.parse(text, (_k, v: unknown) => {
    if (v === null || typeof v !== "object" || !("$lane" in v)) return v;
    const { $lane, type } = v as { $lane: number; type: keyof typeof LANE_TYPES };
    const make = LANE_TYPES[type];
    const buf = lanes[$lane];
    if (!make || !buf) throw new Error(`lane segment ${$lane} (${String(type)}) is missing`);
    return new make(buf);
  });
}

/** Runs of the benchmark before a device is taken to be in the lowest tier. */
export const MEASURE_TRIES = 5;

/** Typed client for a kernel behind a worker port. */
export class KernelClient {
  private port: Port;
  private next = 1;
  private pending = new Map<number, { resolve: (d: Done) => void; progress?: (d: number, t: number) => void }>();
  private ready: Promise<void>;
  private hello?: Extract<Response, { type: "hello" }>;
  capability?: Capability;
  /** The kernel as this worker compiled it, once it has answered: give it to the next `KernelClient` on this page. */
  compiled?: CompiledKernel;
  /** Told when the kernel stops in the middle of a call; what it still owes is never answered. */
  onCrash?: (message: string) => void;
  /** Ends the kernel's worker and gives its memory back, where whoever started it says how. */
  stop?: () => void;

  /** How many more kernels may work for this one (pool.ts): so many reads are worth having in flight. */
  readonly workers: number;

  constructor(port: Port, init: { jsUrl: string; wasmBytes?: Uint8Array; compiled?: CompiledKernel; pool?: number }) {
    this.port = port;
    this.workers = init.pool ?? 0;
    this.ready = new Promise((resolve, reject) => {
      port.onMessage((raw) => {
        const m = raw as FromWorker;
        if (m.kind === "ready") {
          this.compiled = m.compiled;
          return resolve();
        }
        if (m.kind === "init_failed") return reject(new Error(m.message));
        if (m.kind === "crashed") return this.onCrash?.(m.message);
        if (m.kind === "made") return;
        const p = this.pending.get(m.id);
        if (!p) return;
        if (m.kind === "progress") p.progress?.(m.done, m.total);
        else {
          this.pending.delete(m.id);
          p.resolve(m);
        }
      });
    });
    this.send({ kind: "init", ...init });
  }

  /** Forget the kernel: whoever started it has ended it. */
  gone(): void {
    held.delete(this);
  }

  /** What every running kernel holds, this one now `mem`. */
  private allMemory(mem: number | undefined): number | undefined {
    if (mem !== undefined) held.set(this, mem);
    return held.size ? [...held.values()].reduce((a, b) => a + b, 0) : undefined;
  }

  private send(m: ToWorker) {
    this.port.postMessage(m);
  }

  /**
   * Send a raw JSON request; resolves with the kernel's JSON text unchanged. Given `lanes`, the request goes on the
   * binary lane (OT2): byte fields arrive as raw segments pushed onto `lanes`, in order, and the text names each by index
   * (read it with `parseLane`). Without it, the same fields are base64 inside the text.
   */
  async callRaw(request: string, lanes?: ArrayBuffer[]): Promise<string> {
    await this.ready;
    const id = this.next++;
    const watch = observer;
    const t0 = watch ? clock() : 0;
    const done = await new Promise<Done>((resolve) => {
      this.pending.set(id, { resolve });
      this.send({ kind: "call", id, request, ...(lanes ? { lane: true } : {}) });
    });
    if (lanes && done.lanes) lanes.push(...done.lanes);
    const laneBytes = done.lanes?.reduce((a, b) => a + b.byteLength, 0) ?? 0;
    if (watch) watch({ op: opOf(request), detail: detailOf(request), job: false, total_ms: clock() - t0, kernel_ms: done.ms, bytes_in: request.length, bytes_out: done.response.length + laneBytes, wasm_bytes: this.allMemory(done.mem) });
    return done.response;
  }

  async call(request: Request): Promise<Response> {
    return JSON.parse(await this.callRaw(JSON.stringify(request))) as Response;
  }

  /**
   * Ask one op, typed from the kernel's op table (`OPS`, generated from `Request::TABLE`): the answer is one of the
   * op's declared response types or an error, so a caller narrows on `type` without a cast.
   */
  async ask<O extends Op>(request: Ask<O>): Promise<Answer<O>> {
    return (await this.call(request as Request)) as Answer<O>;
  }

  /** Run a long job with progress in work units and cancellation. */
  async runJob(job: JobSpec, opts: JobOptions = {}): Promise<Response> {
    await this.ready;
    const id = this.next++;
    const watch = observer;
    const t0 = watch ? clock() : 0;
    const text = new Promise<Done>((resolve) => {
      this.pending.set(id, { resolve, progress: opts.onProgress });
    });
    opts.signal?.addEventListener("abort", () => this.send({ kind: "cancel", id }), { once: true });
    this.send({ kind: "job", id, job, budget: opts.budget ?? 10_000 });
    const done = await text;
    if (watch) watch({ op: `job:${job.kind}`, job: true, total_ms: clock() - t0, kernel_ms: done.ms, bytes_in: 0, bytes_out: done.response.length, wasm_bytes: this.allMemory(done.mem) });
    return JSON.parse(done.response) as Response;
  }

  /** Kernel facts: version, ops with cost classes, tiers. */
  async info() {
    if (!this.hello) {
      const r = await this.call({ op: "hello" });
      if (r.type !== "hello") throw new Error("kernel did not say hello");
      this.hello = r;
    }
    return this.hello;
  }

  /**
   * Measure this device in deterministic work units per second. The wall
   * clock is read here, outside the kernel, and never enters a hash.
   *
   * Other work on the machine can only make a run look slower, so a run that
   * lands in the lowest tier is taken again, up to `MEASURE_TRIES` in all, and
   * the fastest counts. One pause of a tenth of a second would otherwise make
   * a good device "basic" for the whole session.
   */
  async measure(units = 20_000): Promise<Capability> {
    const info = await this.info();
    const lowest = info.tiers[0]!;
    let best = lowest;
    let ups = 0;
    for (let i = 0; i < MEASURE_TRIES && best === lowest; i++) {
      const t0 = performance.now();
      const r = await this.runJob({ kind: "benchmark", units }, { budget: units });
      const seconds = Math.max((performance.now() - t0) / 1000, 1e-6);
      if (r.type !== "job_done") throw new Error("benchmark failed");
      ups = Math.max(ups, units / seconds);
      for (const t of info.tiers) if (ups >= t.min_units_per_second) best = t;
    }
    this.capability = { tier: best.tier, unitsPerSecond: ups, runsUpTo: best.runs_up_to };
    return this.capability;
  }

  /** Can this device run work of a cost class locally? If not, say why. */
  can(cost: Cost): Edge {
    const c = this.capability;
    if (!c) return { ok: false, reason: "device not measured yet; call measure() first" };
    if (COST_ORDER.indexOf(cost) <= COST_ORDER.indexOf(c.runsUpTo)) return { ok: true };
    const need = this.hello?.tiers.find((t) => COST_ORDER.indexOf(t.runs_up_to) >= COST_ORDER.indexOf(cost));
    return {
      ok: false,
      reason:
        `Beyond this device's range: ${cost} work needs the ${need?.tier ?? "highest"} tier ` +
        `(${need ? Math.round(need.min_units_per_second).toLocaleString("en") : "?"} units/s); this device measured ` +
        `${Math.round(c.unitsPerSecond).toLocaleString("en")} units/s (${c.tier}). ` +
        `When connected, the GM's machine can send recorded results instead.`,
    };
  }
}

/** Port over a browser Web Worker. */
export function browserPort(w: Worker): Port {
  return { postMessage: (m) => w.postMessage(m), onMessage: (cb) => w.addEventListener("message", (e) => cb(e.data)) };
}
