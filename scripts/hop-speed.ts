// NAV1 speed check (on-planet navigation by map, Alex 7 Dec 2026: "see if it keeps up"): how long a hop on the
// ground takes when the GM presses a place on the map, cold and warm, on simple and complex worlds.
//
// A hop asks the kernel for what the Land screen reads round a new place (Surface.svelte `land`): the near ground at
// about 100 m (±6 km), the far ground four levels coarser (±120 km), the baked ground's own tiles, the cave survey
// (25 km) and the ground character on those tiles with the landforms round the site. The map adds the world's
// register once and a region scan round each place (points-of-interest.ts POI_SCAN). Runs the real kernel (wasm, in a
// worker, as the browser does) through the real session and the near rung the way down shares. Soft numbers for the
// package log; never a CI gate (Alex 2 Dec: speed targets are soft).
//
// Usage: node scripts/hop-speed.ts [--worlds moon,mars] [--json out.json]
// Needs packages/kernel-client/wasm (scripts/build-wasm.sh).
import { readFileSync, writeFileSync } from "node:fs";
import { Session } from "../packages/ui-contract/src/session.ts";
import { gmSeat } from "../packages/ui-contract/src/seat.ts";
import { readSol, solBatches, solSourceText } from "../packages/ui-contract/src/sol.ts";
import { POI_SCAN, poisFromGroundRead, poisFromLandmarks, type LabelledGroundRead } from "../packages/ui-contract/src/points-of-interest.ts";
import { nodeKernel } from "../packages/ui-contract/test/node-kernel.ts";
import { keepNear, nearTiles, resetNear } from "../packages/views/body/src/finer-tiles.ts";
import { floorFromRefusal, levelFor, patchKeys, readPatch } from "../packages/renderer/src/surface-patch.ts";
import { CLIPMAP_TIERS } from "../packages/renderer/src/ground-clipmap.ts";
import type { SurfaceTile } from "../packages/ui-contract/src/index.ts";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1]! : d;
};
/** Simple to complex. Places: the ladder's points-of-interest centres where it has them (ladder-rungs.mjs). */
const PLACES: Record<string, [number, number][]> = {
  europa: [[0, 0], [-30, 120]],
  moon: [[8.5, 31.4], [-43, -11]],
  mercury: [[0, 0], [30, 160]],
  io: [[0, 0], [-30, 120]],
  mars: [[18, -133], [-5, -75]],
  venus: [[0, 0], [30, 160]],
  earth: [[19.4, -155.3], [36, -112]],
};
const WORLDS = arg("worlds", Object.keys(PLACES).join(",")).split(",");
// Land's own numbers (Surface.svelte).
const NEAR_HALF = 6000;
const FAR_HALF = 120000;
const WALK_HALF = 1900;
const LANDFORM_RADIUS = 2500;
const LANDFORM_MIN = 5;

const text = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const ms = (t: number) => Math.round(performance.now() - t);
/** A place `km` east of another (along its parallel), for the "next door" and "over the hill" hops. */
const east = (lat: number, lon: number, km: number, r_m: number): [number, number] => [lat, lon + ((km * 1000) / (r_m * Math.cos((lat * Math.PI) / 180))) * (180 / Math.PI)];

const k = nodeKernel();
const rows: Record<string, unknown>[] = [];
try {
  const packs = ["base-physics", "base-time", "base-reference"].map((p) => JSON.parse(text(`packs/${p}/pack.json`)));
  const s = await Session.open(k.client, gmSeat(), { id: "nav1", seed: "nav1" }, packs);
  const sys = "u:nav1/sys:sol";
  const sheet = readSol(JSON.parse(text("packs/base-sol/pack.json")))!;
  const { batches, addresses } = solBatches(sheet, sys);
  for (const b of batches) await s.send({ kind: "set_values", edits: b.edits, at_yr: 0, evidence: "catalogued", source: solSourceText(sheet, b.source) });
  for (const world of WORLDS) {
    const body = addresses[world];
    if (!body) {
      console.log(`${world}: not in the catalogue`);
      continue;
    }
    resetNear();
    const nk = `${sys}|${body}`;
    let t = performance.now();
    const base = await s.surfaceTiles(sys, body);
    const globe_ms = ms(t);
    if (!base.ok || !base.tiles.length) {
      console.log(`${world}: no ground (${base.ok ? "none" : base.message})`);
      continue;
    }
    const t0 = base.tiles.find((x) => x.key.level === 0)!;
    const S = t0.samples;
    const R = (t0.spacing_m * S) / (Math.PI / 2);
    t = performance.now();
    const lm = await s.surfaceLandmarks(sys, body);
    const register_ms = ms(t);
    const registerPois = lm.ok ? poisFromLandmarks(lm.landmarks).length : 0;

    /** Land's ground read at a level round a place (readGround), reusing the near rung; returns tiles read and time. */
    async function ground(lat: number, lon: number, level: number, half: number): Promise<{ level: number; asked: number; reused: number; ms: number; tiles: SurfaceTile[] }> {
      const t1 = performance.now();
      let L = level;
      let asked = 0;
      let reused = 0;
      for (let tries = 0; tries < 3; tries++) {
        const keys = patchKeys(lat, lon, half, L, R, S).slice(0, 24);
        const held = nearTiles(nk);
        const have = keys.map((x) => held.get(`${x.face}/${x.level}/${x.x}/${x.y}`)).filter((x): x is SurfaceTile => !!x);
        const ask = keys.filter((x) => !held.has(`${x.face}/${x.level}/${x.x}/${x.y}`));
        const r = ask.length ? await s.surfaceTilesAt(sys, body, ask) : ({ ok: true, tiles: [], refused: [] } as const);
        if (!r.ok) throw new Error(r.message);
        asked += ask.length;
        reused += have.length;
        keepNear(nk, r.tiles);
        const floor = r.refused.map((x) => floorFromRefusal(x.why)).find((x) => x !== null);
        if (floor !== undefined && floor !== null && floor < L) {
          L = floor;
          continue;
        }
        return { level: L, asked, reused, ms: ms(t1), tiles: [...have, ...r.tiles] };
      }
      return { level: L, asked, reused, ms: ms(t1), tiles: [] };
    }

    async function hop(name: string, lat: number, lon: number, scan: boolean) {
      const h0 = performance.now();
      const fine = levelFor(t0.spacing_m, 100);
      const near = await ground(lat, lon, fine, NEAR_HALF);
      const tp = performance.now();
      if (near.tiles.length) readPatch(near.tiles, lat, lon, R, NEAR_HALF, Math.min(321, Math.round((2 * NEAR_HALF) / near.tiles[0]!.spacing_m) + 1));
      const patch_ms = ms(tp);
      const far = await ground(lat, lon, Math.max(0, near.level - 4), FAR_HALF);
      const spacing = near.tiles[0]?.spacing_m ?? t0.spacing_m / 2 ** near.level;
      const clipHalf = ((CLIPMAP_TIERS.ultra.n - 1) / 2) * spacing + WALK_HALF + 2 * spacing;
      const clip = await ground(lat, lon, near.level, clipHalf);
      let tc = performance.now();
      await s.surveyCaves({ system: sys, body, lat_deg: lat, lon_deg: lon, radius_km: 25 });
      const caves_ms = ms(tc);
      // Standing on the ground here: Land shows the ground from this point on, and the character sharpens it after.
      const standing_ms = ms(h0);
      tc = performance.now();
      const keys = clip.tiles.map((x) => x.key);
      let local = 0;
      for (let i = 0; i < keys.length; i += 16) {
        const r = await s.groundCharacter({ system: sys, body, tiles: keys.slice(i, i + 16), ...(i === 0 ? { site: { lat_deg: lat, lon_deg: lon, radius_m: LANDFORM_RADIUS, min_size_m: LANDFORM_MIN } } : {}) });
        if (i === 0 && r.ok) local = poisFromGroundRead(r.ground as unknown as LabelledGroundRead).length;
      }
      const character_ms = ms(tc);
      let scan_ms: number | null = null;
      let scanned = 0;
      let cells: unknown = null;
      if (scan) {
        const ts = performance.now();
        const r = await s.groundCharacter({ system: sys, body, tiles: [], site: { lat_deg: lat, lon_deg: lon, ...POI_SCAN } });
        scan_ms = ms(ts);
        if (r.ok) {
          scanned = poisFromGroundRead(r.ground as unknown as LabelledGroundRead).length;
          cells = (r.ground as unknown as { landforms?: { work?: unknown } }).landforms?.work ?? null;
        }
      }
      const row = { world, hop: name, lat: +lat.toFixed(3), lon: +lon.toFixed(3), standing_ms, detail_ms: standing_ms + character_ms, near: { level: near.level, asked: near.asked, reused: near.reused, ms: near.ms }, patch_ms, far: { level: far.level, asked: far.asked, reused: far.reused, ms: far.ms }, clip: { asked: clip.asked, reused: clip.reused, ms: clip.ms }, caves_ms, character_ms, local_points: local, scan_ms, scan_points: scanned, scan_work: cells };
      rows.push(row);
      console.log(JSON.stringify(row));
    }

    console.log(JSON.stringify({ world, globe_ms, register_ms, register_points: registerPois, radius_km: Math.round(R / 1000) }));
    rows.push({ world, globe_ms, register_ms, register_points: registerPois });
    const [a, b] = PLACES[world]!;
    await hop("first place, cold", a![0], a![1], true);
    await hop("same place again", a![0], a![1], false);
    const [nx, ny] = east(a![0], a![1], 3, R);
    await hop("3 km over, next door", nx, ny, false);
    const [fx, fy] = east(a![0], a![1], 40, R);
    await hop("40 km over, inside the scan", fx, fy, false);
    await hop("other side of the world, cold", b![0], b![1], true);
  }
} finally {
  await k.close();
}
const out = arg("json", "");
if (out) writeFileSync(out, JSON.stringify(rows, null, 1));
