// DN1 speed tests (way-down design 3.3a, Alex 6 Dec 15:29): how fast the stack of fact levels can be made below
// and ahead of an eye moving over a world, by height and by speed over height, on simple and complex worlds.
//
// Runs the real kernel (wasm, in a worker, as the browser does) and the real stack reader (finer-tiles.ts
// `nearStack`), and moves the eye in wall-clock time along a great circle at a fixed height and a fixed speed over
// height. Records, per world and pass: the time to make the whole stack from cold at the start (arrival), each
// level's kernel read time and laying time, and the share of time each live level was ready under the eye while
// moving. Soft numbers for the package log and DN2's speed cap; never a CI gate.
//
// Usage: node scripts/way-down-speed.ts [--seconds 8] [--worlds moon,mars] [--json out.json]
// Needs packages/kernel-client/wasm (scripts/build-wasm.sh).
import { readFileSync, writeFileSync } from "node:fs";
import { Session } from "../packages/ui-contract/src/session.ts";
import { gmSeat } from "../packages/ui-contract/src/seat.ts";
import { readSol, solBatches, solSourceText } from "../packages/ui-contract/src/sol.ts";
import { nodeKernel } from "../packages/ui-contract/test/node-kernel.ts";
import { nearStack, resetNear } from "../packages/views/body/src/finer-tiles.ts";
import { stackPlan, levelSpacing } from "../packages/renderer/src/ground-stack.ts";
import { faceDirection } from "../packages/renderer/src/texture-ladder.ts";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
const SECONDS = Number(arg("seconds", "8"));
/** Simple to complex (design 3.3a). Sol has no supplied-height world yet: measured elevation is not wired (L7). */
const WORLDS = arg("worlds", "europa,moon,mercury,mars,earth,venus").split(",");
const HEIGHTS = arg("heights", "500000,50000,5000").split(",").map(Number);
const RATES = arg("rates", "0.05,0.2,1,5").split(",").map(Number);
/** With --cap the eye's motion is given to the reader, so DN2's aim ahead and speed cap act. */
const CAP = process.argv.includes("--cap");
/** Metres a screen pixel straight down: a 45° lens over 1,000 pixels. */
const M_PER_PX = (h: number) => (h * 2 * Math.tan(Math.PI / 8)) / 1000;

const text = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
};
/** A point `ang` radians along the great circle from `a` heading toward `b`'s side. */
function along(a: V3, dir: V3, ang: number): V3 {
  return norm([a[0] * Math.cos(ang) + dir[0] * Math.sin(ang), a[1] * Math.cos(ang) + dir[1] * Math.sin(ang), a[2] * Math.cos(ang) + dir[2] * Math.sin(ang)]);
}
const frame = () => new Promise<void>((r) => setTimeout(r, 16));

const k = nodeKernel();
const rows: Record<string, unknown>[] = [];
try {
  const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(text(`packs/${p}/pack.json`)));
  const s = await Session.open(k.client, gmSeat(), { id: "dn1", seed: "dn1" }, packs);
  const sys = "u:dn1/sys:sol";
  const sheet = readSol(JSON.parse(text("packs/base-sol/pack.json")))!;
  const { batches, addresses } = solBatches(sheet, sys);
  for (const b of batches) await s.send({ kind: "set_values", edits: b.edits, at_yr: 0, evidence: "catalogued", source: solSourceText(sheet, b.source) });
  for (const world of WORLDS) {
    const body = addresses[world];
    if (!body) {
      console.log(`${world}: not in the catalogue`);
      continue;
    }
    const base = await s.surfaceTiles(sys, body);
    if (!base.ok || !base.tiles.length) {
      console.log(`${world}: no ground (${base.ok ? "none" : base.message})`);
      continue;
    }
    const t0 = base.tiles.find((t) => t.key.level === 0)!;
    const S = t0.samples;
    const R = (t0.spacing_m * S) / (Math.PI / 2);
    // The start: 20° north, 30° east on face 0's side; heading east.
    const start = norm(faceDirection(0, 0.21, 0.27));
    const east = norm([-start[1], start[0], 0]);
    for (const h of HEIGHTS) {
      for (const rate of RATES) {
        resetNear();
        const reads: Record<number, number[]> = {};
        let capNow = 30;
        let cappedSeen: number | null = null;
        const lays: Record<number, number[]> = {};
        const r = nearStack(s, sys, body, R, S, {
          got: (rep) => {
            if (rep.capped_m) cappedSeen = rep.capped_m;
            capNow = rep.live.at(-1) ?? 30;
          },
          measured: (m) => (m.kind === "read" ? (reads[m.level] ??= []).push(m.ms / m.tiles) : (lays[m.level] ??= []).push(m.ms)),
        });
        const view = (p: V3) => ({ toward: p, m_per_px: M_PER_PX(h) });
        // Arrival: the whole stack from cold, standing still.
        const a0 = performance.now();
        r.aim(view(start));
        await r.settled();
        const arrival = performance.now() - a0;
        const floor = (await import("../packages/views/body/src/finer-tiles.ts")).nearFloor(`${sys}|${body}`) ?? 30;
        // Moving: speed = rate × height, aimed every frame, for SECONDS of wall time.
        const v = rate * h;
        const ready: Record<number, [number, number]> = {};
        const m0 = performance.now();
        let ticks = 0;
        while (performance.now() - m0 < SECONDS * 1000) {
          const t = (performance.now() - m0) / 1000;
          const p = along(start, east, (v * t) / R);
          const vw = view(p);
          const vel = along(start, east, (v * t + v * 0.01) / R).map((x, i) => (x - p[i]!) / 0.01);
          r.aim(CAP ? { ...vw, velocity: vel, v_m_s: v } : vw);
          // Ready: the finest level the reader means to draw (capped, when capping) covers the eye, and every coarser.
          for (const l of stackPlan(vw, R, S, Math.min(floor, CAP ? capNow : 30))) {
            const c = (ready[l.level] ??= [0, 0]);
            c[1]++;
            if (r.covers(l.level, p)) c[0]++;
          }
          ticks++;
          await frame();
        }
        r.stop();
        await r.settled();
        const plan = stackPlan(view(start), R, S, floor);
        const mean = (a?: number[]) => (a?.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
        const row = {
          world,
          height_m: h,
          rate_per_s: rate,
          speed_m_s: v,
          floor,
          levels: plan.map((l) => l.level),
          finest_m: plan.length ? levelSpacing(plan.at(-1)!.level, R, S) : null,
          arrival_ms: Math.round(arrival),
          read_ms_per_tile: Object.fromEntries(Object.entries(reads).map(([l, a]) => [l, Math.round(mean(a)!)])),
          lay_ms: Object.fromEntries(Object.entries(lays).map(([l, a]) => [l, Math.round(mean(a)!)])),
          ready_share: Object.fromEntries(Object.entries(ready).map(([l, [y, n]]) => [l, Math.round((100 * y) / n) / 100])),
          ticks,
          ...(CAP ? { capped_m: cappedSeen } : {}),
        };
        rows.push(row);
        console.log(JSON.stringify(row));
      }
    }
  }
} finally {
  await k.close();
}
const out = arg("json", "");
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
