// However many kernels the page runs, it gets one kernel's answers (DL13, DL14), against the built shell
// (scripts/build-shell.sh first). Usage: node tests/ui/kernels.e2e.mjs.
// The Solar System opened with 1, 2, 3 and 6 kernels; the one that draws the worlds is asked for grounds and sky all at
// once, before and after an edit. Then with 3 again, whose one worker is stopped while it has a job. Then with no number
// given, in a page told it is on other machines: it runs as many as they have room for (at-once.ts), or as many as the
// person chose in More › Performance.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { kernelAsk } from "./nav.mjs";
import { collectErrors, launch, serve, startAt } from "./harness.mjs";

const SOL = "u:kestrel/sys:sol";
const globe = (body) => ({ op: "resolved_system", system: SOL, tiles_only: true, packed: true, tiles: [0, 1, 2, 3, 4, 5].map((face) => ({ body: `${SOL}/body:${body}`, face, level: 0, x: 0, y: 0 })) });
// The sky is asked for at one date. Asked without, it is read at the campaign's now, which is the page's clock as it opened:
// a page that took 40 s longer saw another sky, and two pages differed with one kernel each (2 Jan 2027).
const T_MYR = 13800;
const asks = [globe("mars"), globe("jupiter/body:io"), { op: "sky_glow", nside: 4, bands: ["V"], strands_apart: true, part: 1, t_myr: T_MYR }, { op: "sky_from_here", points: true, galaxies: false, limit_mag: 3.5, part: 6, t_myr: T_MYR }];
const edit = { op: "set_authored", edit: { address: `${SOL}/body:mars`, field: "body.mass", value: 7.5e23, occurred_at_s: 0 } };

const server = await serve();
const browser = await launch("chromium", { clock: true });

/** All of `requests` put to one kernel worker together: each answer as a hash. (`kernelAsk` asks one at a time.) */
const together = async (worker, requests) => {
  const texts = await worker.evaluate(async (all) => {
    const was = globalThis.postMessage, first = 3e9, got = new Map();
    const done = new Promise((ok) => {
      globalThis.postMessage = (m, ...rest) => {
        if (!(m?.id >= first)) return was.call(globalThis, m, ...rest);
        got.set(m.id - first, m.response);
        if (got.size === all.length) ok();
      };
    });
    all.forEach((request, i) => globalThis.dispatchEvent(new MessageEvent("message", { data: { kind: "call", id: first + i, request } })));
    await Promise.race([done, new Promise((ok) => setTimeout(ok, 120000))]);
    globalThis.postMessage = was;
    return all.map((_, i) => got.get(i) ?? '{"type":"error","message":"no answer in 2 minutes"}');
  }, requests.map((q) => JSON.stringify(q)));
  return texts.map((t) => {
    assert.ok(!t.startsWith('{"type":"error"'), t.slice(0, 300));
    return createHash("sha256").update(t).digest("hex");
  });
};

/** What the kernel that draws the worlds answers, as hashes; `stop`: a worker of its own stops meanwhile. */
async function answers(kernels, stop = false) {
  const page = await (await browser.newContext()).newPage();
  const errors = collectErrors(page), said = [], workers = [];
  page.on("console", (m) => said.push(m.text()));
  page.on("worker", (w) => workers.push(w));
  try {
    await startAt(page, `${server.base}?kernels=${kernels}`, "sol");
    await page.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 60000 });
    const own = workers.slice(0, Math.min(kernels, 2));
    assert.equal(own.length, Math.min(kernels, 2));
    const all = () => together(own.at(-1), asks);
    const first = all();
    if (stop) {
      for (let i = 0; workers.length < 3 && i < 200; i++) await page.waitForTimeout(50);
      assert.ok(workers[2], "it has a worker");
      await workers[2].evaluate(() => void setTimeout(() => { throw new Error("out of memory"); }));
    }
    const before = await first;
    for (const w of own) assert.notEqual((await kernelAsk([w], edit)).type, "error");
    const after = await all();
    assert.ok(!said.some((x) => x.includes("the picture kernel")), said.join("\n"));
    assert.equal(said.some((x) => x.includes("a kernel's worker stopped")), stop, said.join("\n"));
    if (kernels > 2) assert.ok(workers.length > 2, "its workers worked");
    assert.deepEqual(errors, []);
    return [...before, ...after];
  } finally {
    await page.context().close();
  }
}

/** The first answers on a machine that says it has `cores` and `gb`, and how many kernels worked. */
async function onMachine(cores, gb, own = "") {
  const context = await browser.newContext();
  await context.addInitScript(([cores, gb, own]) => {
    Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { get: () => cores });
    Object.defineProperty(Navigator.prototype, "deviceMemory", { get: () => gb });
    localStorage.setItem("sse4.perf.kernels", own);
  }, [cores, gb, own]);
  const page = await context.newPage(), workers = [];
  page.on("worker", (w) => w.url().includes("kernel/worker") && workers.push(w));
  try {
    await startAt(page, server.base, "sol");
    await page.waitForFunction(() => document.querySelector(".place h1.title")?.textContent?.trim() === "The Solar System", null, { timeout: 60000 });
    const got = await together(workers[Math.min(1, workers.length - 1)], asks);
    return { got, kernels: workers.length };
  } finally {
    await context.close();
  }
}

try {
  const one = await answers(1);
  assert.notEqual(one[0], one[asks.length], "the edit shows");
  for (const [kernels, stop] of [[2], [3], [6], [3, true]]) assert.deepEqual(await answers(kernels, stop), one, `${kernels} kernels${stop ? ", a worker stopped" : ""}`);
  // An M1 Pro (10 cores, 16 GB) at 75, 50 and 25%, then the person's own choice on the smallest (all sizes: at-once.test.ts).
  for (const [cores, gb, kernels, own] of [[7, 12, 4], [5, 8, 2], [2, 4, 1], [1, 2, 3, "3"]])
    assert.deepEqual(await onMachine(cores, gb, own), { got: one.slice(0, asks.length), kernels }, `${cores} cores, ${gb} GB${own ? `, ${own} chosen` : ""}`);
  console.log("kernels e2e: ok");
} finally {
  await browser.close();
  server.kill();
}
