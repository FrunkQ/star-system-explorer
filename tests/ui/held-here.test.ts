// "Here on this day" on the Moon, from Sol today's own logs: a whole lander while its crew is there, and after they
// leave, the descent stage and the rover, standing where they left them, each drawn as what it is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { bundlePack, type Json, type PartsPalette } from "../../packages/ui-contract/src/index.ts";
import { craftModel } from "../../packages/renderer/src/index.ts";
import { BESIDE_M, heldAcross, heldPlaces, putAhead, stepNearer } from "../../packages/views/surface/src/held-here.ts";

const at = (p: string) => new URL(`../../store-packs/${p}`, import.meta.url);
const json = (p: string) => JSON.parse(readFileSync(at(p), "utf8")) as Json;
const walk = (pack: string) => (d: string): string[] =>
  readdirSync(at(`${pack}/${d}`), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".json"))
    .map((f) => `${d}${f.replaceAll("\\", "/")}`);
const bundled = (pack: string) => bundlePack(json(`${pack}/pack.json`), (p) => json(`${pack}/${p}`), walk(pack)).pack!;
const packs = [bundled("sol-today"), bundled("spaceflight-parts")];
/** Seconds from J2000.0, the packs' own count. */
const s = (iso: string) => (Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 1000;
const near = (iso: string, lat: number, lon: number) =>
  heldPlaces(packs, "u:sol/sys:sun/body:earth/body:moon", s(iso))
    .filter((p) => Math.hypot(p.lat_deg - lat, p.lon_deg - lon) < 0.05)
    .map((p) => p.name)
    .sort();

test("Hadley Base: the whole lander on its day, and what it left ever after", () => {
  const during = near("1971-08-01T12:00:00Z", 26.13, 3.63);
  assert.ok(during.includes("Falcon") && during.includes("Lunar rover LRV-1"), during.join());
  assert.ok(!during.includes("Falcon's descent stage"));
  const after = near("1980-01-01T12:00:00Z", 26.13, 3.63);
  assert.ok(after.includes("Falcon's descent stage") && after.includes("Lunar rover LRV-1") && !after.includes("Falcon"), after.join());
});

test("Tranquility Base has its lander, and then its descent stage", () => {
  assert.deepEqual(near("1969-07-21T06:00:00Z", 0.674, 23.473).filter((n) => /Eagle/.test(n)), ["Apollo 11 Eagle (LM-5)"]);
  assert.deepEqual(near("1999-01-01T12:00:00Z", 0.674, 23.473).filter((n) => /Eagle/.test(n)), ["Eagle's descent stage"]);
});

test("For All Mankind's landers leave theirs too, and its larger lander flies up whole", () => {
  const stack = [bundled("for-all-mankind"), json("spaceflight-parts/pack.json"), json("for-all-mankind-parts/pack.json")];
  const left = heldPlaces(stack, "u:sol/sys:sun/body:earth/body:moon", s("1972-12-15T12:00:00Z")).map((p) => p.name).sort();
  assert.deepEqual(left, ["Apollo 11 Eagle, descent stage", "Apollo 12 lander, descent stage", "Apollo 15 Seahawk, descent stage", "First Moon landing (LK), landing frame", "Luna 16 (LK), landing frame"]);
  const parts = (jcat: string) => craftModel(stack, jcat)!.build.parts.map((p) => p.part);
  assert.ok(!parts("FAM-luna-16-lk-landing-frame").includes("lk-cabin") && parts("FAM-luna-16-lk-ascent").includes("lk-cabin"));
});

test("each is drawn as what it is: the lander has both stages, what is left has only the lower one", () => {
  const parts = (jcat: string) => craftModel(packs, jcat)!.build.parts.map((p) => p.part);
  assert.ok(parts("D00385").includes("lm-ascent") && parts("D00385").includes("lm-descent"));
  assert.ok(!parts("D00388").includes("lm-ascent") && parts("D00388").includes("lm-descent"));
  assert.ok(parts("D01063").includes("lm-ascent") && !parts("D01063").includes("lm-descent"));
});

test("one steps from the craft towards what one came to see, never past it", () => {
  assert.equal(stepNearer(66, BESIDE_M), 66);
  assert.equal(stepNearer(66, 38), 19);
});

test("a thing put down goes ahead of the visitor, but not onto the craft they came in", () => {
  assert.equal(putAhead({ x: 0, y: 0, yaw: 0 }, null), 60);
  const from = { x: 66, y: 0, yaw: Math.PI };
  const at = 66 - putAhead(from, { x: 0, y: 0, reach_m: 5 });
  assert.ok(at >= 30 && at <= 46, `${at} m from the lander`);
  assert.equal(putAhead({ ...from, yaw: 0 }, { x: 0, y: 0, reach_m: 5 }), 60, "looking away from it, as far as ever");
});

test("a lander's own size is known, so a visitor is set down near enough to see it", () => {
  const base = (JSON.parse(readFileSync(new URL("../../packs/base-parts/pack.json", import.meta.url), "utf8")) as { provides: { other: { palette: PartsPalette } } }).provides.other.palette;
  const t = s("1971-08-01T12:00:00Z");
  const falcon = heldPlaces(packs, "u:sol/sys:sun/body:earth/body:moon", t).find((p) => p.name === "Falcon")!;
  const across = heldAcross(packs, falcon.id, t, base)!;
  assert.ok(across > 5 && across < 10, `${across} m; the real one was 7 m tall, legs and all`);
  assert.equal(heldAcross(packs, falcon.id, s("1980-01-01T12:00:00Z"), base), null);
});
