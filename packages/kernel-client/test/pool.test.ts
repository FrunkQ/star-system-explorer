// EXPERIMENT: a pool of kernels answers as one kernel does, byte for byte (src/pool.ts, crates/sse-kernel/src/pool.rs).
// `BENCH=2,4,6 node --test packages/kernel-client/test/pool.test.ts` gives timings beside a kernel alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { KernelClient } from "../src/index.ts";
import { provideBuiltin, readBuiltin, readIndex } from "../src/builtin.ts";
import { Pool, type PoolKernel, type PoolWorker } from "../src/pool.ts";

const root = new URL("../../../", import.meta.url);
const pack = (p: string) => JSON.parse(readFileSync(new URL(`packs/${p}/pack.json`, root), "utf8")) as unknown;
const SOL = "u:home/sys:sol";
type Went = { tasks: number; refused: number; lost: number };

/** A kernel with up to `pool` more to work for it, the Solar System open, and what its pool has said of itself. */
async function sol(pool: number) {
  const worker = new Worker(new URL("../src/worker.ts", import.meta.url));
  let went: Went = { tasks: 0, refused: 0, lost: 0 };
  let mem = 0;
  worker.on("message", (m: { went?: string; mem?: number }) => ((went = m.went ? (JSON.parse(m.went) as Went) : went), (mem = m.mem ?? mem)));
  const client = new KernelClient(
    { postMessage: (m) => worker.postMessage(m), onMessage: (cb) => worker.on("message", cb) },
    { jsUrl: new URL("packages/kernel-client/wasm/sse_wasm.js", root).href, wasmBytes: readFileSync(new URL("packages/kernel-client/wasm/sse_wasm_bg.wasm", root)), pool },
  );
  const ask = async (r: unknown) => JSON.parse(await client.callRaw(JSON.stringify(r))) as Record<string, unknown>;
  assert.equal((await ask({ op: "load_stack", packs: [pack("base-reference"), pack("base-physics")] })).type, "stack_loaded");
  await ask({ op: "open_universe", id: "home", seed: "home" });
  const r = await ask({ op: "enter_sheet", system: SOL, title: "Solar System", pack: "sse.base-sol", id: "sol", apply: true });
  assert.equal(r.type, "sheet_entered");
  const at = r.addresses as Record<string, string>;
  /** An answer on the lane, whole: its text and every segment's bytes. */
  const raw = async (r: unknown) => {
    const lanes: ArrayBuffer[] = [];
    const text = await client.callRaw(JSON.stringify(r), lanes);
    assert.ok(!text.startsWith('{"type":"error"'), text.slice(0, 300));
    return [text, ...lanes.map((l) => Buffer.from(l).toString("base64"))];
  };
  return { client, ask, raw, at, went: () => went, mem: () => mem, close: () => worker.terminate() };
}

const globe = (body: string, at_s?: number) => ({ op: "resolved_system", system: SOL, tiles_only: true, packed: true, tiles: [0, 1, 2, 3, 4, 5].map((face) => ({ body, face, level: 0, x: 0, y: 0 })), ...(at_s ? { at_s } : {}) });
const glow = (part: number) => ({ op: "sky_glow", nside: 4, bands: ["V"], strands_apart: true, part });
const stars = (part: number, limit_mag = 3.5) => ({ op: "sky_from_here", points: true, nebulae: true, galaxies: false, bands: ["B", "V", "Ks"], limit_mag, part });

test("reads in flight together, before and after a change and a new stack: every answer is one kernel's", async () => {
  const run = async (pool: number) => {
    const k = await sol(pool);
    try {
      const { earth, mars, io } = k.at as { earth: string; mars: string; io: string };
      // Earth's and Mars's heights are measured ones, fetched when first wanted: by each kernel that works on them.
      const groups = [
        [{ op: "resolved_system", system: SOL }, globe(mars), globe(earth), globe(io), glow(1), stars(6)],
        [{ op: "set_authored", edit: { address: mars, field: "body.mass", value: 7.5e23, occurred_at_s: 0 } }],
        [globe(mars), { op: "flow_starts", thing: mars }],
        // New physics: the workers must have it too.
        [{ op: "load_stack", packs: [pack("base-reference"), pack("base-physics"), pack("base-light")] }],
        [globe(mars), stars(2), { op: "flow_starts", thing: mars }],
      ];
      // One kernel is asked one thing at a time, as the app asks it; the pool each group at once.
      const answers: string[][] = [];
      for (const g of groups) {
        if (pool) answers.push(...(await Promise.all(g.map(k.raw))));
        else for (const a of g) answers.push(await k.raw(a));
      }
      return { answers, went: k.went() };
    } finally {
      await k.close();
    }
  };
  const [alone, together] = await Promise.all([run(0), run(3)]);
  assert.deepEqual(together.answers.map((a, i) => (JSON.stringify(a) === JSON.stringify(alone.answers[i]) ? "same" : `answer ${i} differs`)), alone.answers.map(() => "same"));
  assert.ok(together.went.tasks > 60, JSON.stringify(together.went));
  assert.deepEqual([together.went.refused, together.went.lost], [0, 0]);
});

test("an edit does not wait for the reads that wait on workers, and each of them is still one kernel's answer", async () => {
  const run = async (pool: number) => {
    const k = await sol(pool);
    try {
      const { mars, io } = k.at as { mars: string; io: string };
      const edit = { op: "set_authored", edit: { address: mars, field: "body.mass", value: 7.5e23, occurred_at_s: 0 } };
      const said: string[] = [];
      const ask = (name: string, r: unknown) => k.raw(r).then((a) => (said.push(name), JSON.stringify(a)));
      if (pool) {
        const got = await Promise.all([ask("mars", globe(mars)), ask("io", globe(io)), ask("edit", edit)]);
        return { said, answers: got, went: k.went() };
      }
      const answers = [await ask("mars before", globe(mars)), await ask("edit", edit), await ask("mars", globe(mars)), await ask("io", globe(io))];
      return { said, answers, went: k.went() };
    } finally {
      await k.close();
    }
  };
  const [alone, together] = await Promise.all([run(0), run(2)]);
  assert.equal(together.said[0], "edit");
  assert.notEqual(alone.answers[0], alone.answers[2]);
  assert.ok(together.answers[0] === alone.answers[2] && together.answers[1] === alone.answers[3] && together.answers[2] === alone.answers[1]);
  assert.deepEqual([together.went.refused, together.went.lost], [0, 0]);
});

/** A master that only waits, with two jobs to give. */
const waiting = (over: Partial<PoolKernel> = {}): PoolKernel => {
  let n = 0;
  return {
    handle: () => "alone", handle_lane: () => "alone on the lane", ask: () => undefined, ticket: () => ++n, workers_wanted: () => 2, next_job: () => new Uint8Array(1),
    job_done: () => new Uint32Array(), worker_gone: () => new Uint32Array(), went: () => "", ...over,
  };
};

test("new physics loaded while reads wait on workers: each is answered under it, as one kernel answers after it", async () => {
  const stack = { op: "load_stack", packs: [pack("base-reference"), pack("base-physics"), pack("base-light")] };
  const run = async (pool: number) => {
    const k = await sol(pool);
    try {
      const asks = [{ op: "resolved_system", system: SOL }, globe(k.at.io!), stars(6)];
      if (!pool) return [await k.raw(stack), await k.raw(asks[0]), await k.raw(asks[1]), await k.raw(asks[2])];
      // The second round starts with the first's jobs still out, given under the old physics.
      const [a, b, c, loaded, ...again] = await Promise.all([...asks.map(k.raw), k.raw(stack), ...asks.map(k.raw)]);
      assert.deepEqual([a, b, c].map((x, i) => JSON.stringify(x) === JSON.stringify(again[i])), [true, true, true]);
      return [loaded!, ...again];
    } finally {
      await k.close();
    }
  };
  const [alone, together] = await Promise.all([run(0), run(3)]);
  assert.deepEqual(together.map((a, i) => JSON.stringify(a) === JSON.stringify(alone[i])), [true, true, true, true]);
});

test("a worker with nothing to do gives its memory back, and another starts when there is work again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const seen: string[] = [];
  let jobs = 0;
  const kernel = waiting({
    ask: (_, __, ticket) => (ticket === undefined ? (jobs++, undefined) : "answered"), workers_wanted: () => jobs, next_job: () => (jobs ? (jobs--, new Uint8Array(1)) : undefined),
    job_done: () => new Uint32Array([seen.filter((x) => x === "started").length]), worker_gone: () => (seen.push("gone"), new Uint32Array()),
  });
  const quick = (): PoolWorker => {
    seen.push("started");
    let tell = (_: unknown) => {};
    return { postMessage: (m) => void ((m as { kind: string }).kind === "work" && queueMicrotask(() => tell({ kind: "made", made: new Uint8Array() }))), close: () => void seen.push("closed"), onLost() {}, onMessage: (cb) => ((tell = cb), queueMicrotask(() => cb({ kind: "ready" }))) };
  };
  const pool = new Pool(kernel, 2, quick);
  assert.equal(await pool.ask("{}", false, (x) => x), "answered");
  t.mock.timers.tick(29_000);
  assert.deepEqual(seen, ["started"]);
  t.mock.timers.tick(2_000);
  assert.deepEqual(seen, ["started", "closed", "gone"]);
  assert.equal(await pool.ask("{}", false, (x) => x), "answered");
  assert.deepEqual(seen, ["started", "closed", "gone", "started"]);
});

test("workers that can't start are not started again: the kernel answers alone", async () => {
  let started = 0;
  const broken = (): PoolWorker => (started++, { postMessage() {}, close() {}, onLost: (cb) => void setTimeout(cb), onMessage() {} });
  assert.equal(await new Pool(waiting(), 2, broken).ask("{}", true, (t) => t), "alone on the lane");
  assert.equal(started, 2);
});

test("a kernel that stops while it files a worker's result fails every ask that waits, so its worker can say it crashed", async () => {
  const quick = (): PoolWorker => {
    let tell = (_: unknown) => {};
    return { postMessage: (m) => void ((m as { kind: string }).kind === "work" && setTimeout(() => tell({ kind: "made", made: new Uint8Array() }))), close() {}, onLost() {}, onMessage: (cb) => ((tell = cb), void setTimeout(() => cb({ kind: "ready" }))) };
  };
  const pool = new Pool(waiting({ job_done: () => { throw new Error("out of memory"); } }), 1, quick);
  const asks = await Promise.allSettled([pool.ask("{}", false, (t) => t), pool.ask("{}", false, (t) => t)]);
  assert.deepEqual(asks.map((a) => a.status === "rejected" && String(a.reason)), ["Error: out of memory", "Error: out of memory"]);
});

test("workers that stop in the middle of a job leave it to the kernel that asked, which gives one kernel's answers", async () => {
  const jsUrl = new URL("packages/kernel-client/wasm/sse_wasm.js", root).href;
  const glue = await import(jsUrl);
  const module = await WebAssembly.compile(readFileSync(new URL("packages/kernel-client/wasm/sse_wasm_bg.wasm", root)));
  await glue.default({ module_or_path: module });
  provideBuiltin(glue, (await readBuiltin(jsUrl, readIndex(jsUrl))).texts);
  const kernel = new glue.Kernel() as PoolKernel & { set_stamp(s: string): void };
  kernel.set_stamp("test");
  const workers: Worker[] = [];
  // The first is killed at its third job, the second at its ninth, the third lives.
  const start = (): PoolWorker => {
    const w = new Worker(new URL("../src/worker.ts", import.meta.url));
    let left = [3, 9][workers.length] ?? Infinity;
    workers.push(w);
    w.postMessage({ kind: "init", jsUrl, compiled: { module, build: "test" } });
    const post = (m: { kind: string }) => (m.kind === "work" && --left === 0 ? void w.terminate() : w.postMessage(m));
    return { postMessage: post as PoolWorker["postMessage"], onMessage: (cb) => void w.on("message", cb), onLost: (cb) => void w.on("exit", cb), close: () => void w.terminate() };
  };
  const alone = await sol(0);
  try {
    const pool = new Pool(kernel, 3, start);
    const ask = (r: unknown) => pool.ask(JSON.stringify(r), false, (t) => t);
    const stack = { op: "load_stack", packs: [pack("base-reference"), pack("base-physics")] };
    await ask(stack);
    pool.stack = JSON.stringify(stack);
    await ask({ op: "open_universe", id: "home", seed: "home" });
    await ask({ op: "enter_sheet", system: SOL, title: "Solar System", pack: "sse.base-sol", id: "sol", apply: true });
    const asks = [{ op: "resolved_system", system: SOL }, globe(alone.at.io!), globe(alone.at.europa!), glow(1), stars(6)];
    const got = await Promise.all(asks.map(ask));
    for (const [i, a] of asks.entries()) assert.ok(got[i] === (await alone.client.callRaw(JSON.stringify(a))), `answer ${i} differs`);
    const went = JSON.parse(kernel.went()) as Went;
    assert.deepEqual([went.refused, went.lost, workers.length], [0, 2, 3]);
  } finally {
    await Promise.all([alone.close(), ...workers.map((w) => w.terminate())]);
  }
});

const sizes = process.env.BENCH?.split(",").map(Number) ?? [];
test("timings", { skip: !sizes.length }, async () => {
  const sets: Record<string, (k: Awaited<ReturnType<typeof sol>>) => unknown[]> = {
    "open the system": () => [{ op: "resolved_system", system: SOL }],
    "Mars's globe": (k) => [globe(k.at.mars!)],
    "eight worlds' globes": (k) => ["mercury", "venus", "earth", "moon", "mars", "io", "europa", "titan"].map((b) => globe(k.at[b]!)),
    "stars to 5.5, 8 parts": () => [0, 1, 2, 3, 4, 5, 6, 7].map((p) => stars(p, 5.5)),
  };
  for (const [name, of] of Object.entries(sets)) {
    let alone: unknown;
    let line = name.padEnd(24);
    for (const n of [0, ...sizes]) {
      const k = await sol(n);
      const t = performance.now();
      const got = await Promise.all(of(k).map(k.raw));
      line += ` | ${n || "alone"}: ${((performance.now() - t) / 1000).toFixed(2)} s`;
      if (n) assert.ok(JSON.stringify(got) === JSON.stringify(alone), `${name} differs with ${n}`);
      else alone = got;
      await k.close();
    }
    console.log(line);
  }
});
