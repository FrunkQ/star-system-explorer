// UR4c: the background workers share the page's own files (packages/shell/shared-workers.ts), so a shared file that
// reaches for the page as it loads would stop a worker from starting. Every worker the built site holds is started and
// asked one thing, and must answer. For a page already open on the site.
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

const BANDS = [{ hz: 100, left: 1, late_s: 0, speed_m_s: 340, loss_per_m: 0 }, { hz: 4000, left: 1, late_s: 0, speed_m_s: 340, loss_per_m: 0 }];
/** One small ask of each. Three are asked nonsense: they answer with what was wrong, which needs all of them loaded. */
const ASKS = {
  "galaxy-light-worker": { id: 7 },
  "stirred-worker": { id: 7 },
  "giant-detail-worker": { id: 7 },
  "warm-worker": { piece: "world", tier: "basic" },
  "ground-worker": { id: 7, op: "rain", rate: 8000, on_hull: false, falls: { of: "water", width_m: 0.002, fall_m_s: 6, count_m3: 100 }, air: { bands: BANDS } },
  "listen-worker": { id: 7, rate: 8000, even: false, samples: new Float32Array(400).fill(0.1), path: { colour: 1, note: 1, push: 1, distance_m: 1, delay_s: 0, smear_s: 0, bands: BANDS } },
};

export async function everyWorkerAnswers(page, dir = new URL("../../packages/shell/dist/assets/", import.meta.url)) {
  const files = readdirSync(dir).filter((f) => /-worker-[^/]*\.js$/.test(f));
  assert.deepEqual([...new Set(files.map((f) => f.replace(/-worker-.*/, "-worker")))].sort(), Object.keys(ASKS).sort(), "the built site holds the workers this check knows");
  for (const file of files) {
    const ask = ASKS[file.replace(/-worker-.*/, "-worker")];
    const said = await page.evaluate(([src, q]) => new Promise((res) => {
      const w = new Worker(new URL(`assets/${src}`, document.baseURI), { type: "module" });
      const end = (x) => (w.terminate(), res(x));
      w.onmessage = (ev) => end(ev.data.id === q.id && (ev.data.piece ?? null) === (q.piece ?? null) ? "answered" : `another's answer: ${JSON.stringify(ev.data)}`);
      w.onerror = (ev) => end(`stopped: ${ev.message ?? "could not load"}`);
      setTimeout(() => end("said nothing for 20 s"), 20000);
      w.postMessage(q);
    }), [file, ask]);
    assert.equal(said, "answered", file);
  }
}
