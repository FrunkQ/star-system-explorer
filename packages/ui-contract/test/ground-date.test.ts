// PQ15b: a world's ground is drawn at the campaign's now (the kernel's default date for tiles, the date the clouds are
// read at too), and a picture kept for one season is read again once the campaign's clock has moved into another
// (views/body ground-season.ts), so adopted Earth's snow and sea ice follow the clock half a year at a time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { bareColour, globeStats, sampleColour, type Globe } from "../src/globe.ts";
import { sceneFromResolved } from "../src/make.ts";
import { PRESENT_S, YEAR_S } from "../src/index.ts";
import type { SurfaceTile, ViewContext } from "../src/index.ts";
import { seasonal, seasonKey, seasonStep, yearOf } from "../../views/body/src/ground-season.ts";
import { loadSurface, surfaceKept } from "../../views/body/src/surface.ts";
import { nodeKernel } from "./node-kernel.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];
const ice = (tiles: SurfaceTile[]) => globeStats([0, 1, 2, 3, 4, 5].map((f) => tiles.find((x) => x.key.face === f && x.key.level === 0)) as Globe).covered.ice ?? 0;

test("a season is a twelfth of a world's own year, floored either side of zero", () => {
  assert.equal(seasonStep() * 12n, YEAR_S, "a Julian year when the year is not known");
  assert.equal(seasonStep(12 * 3_600_000), 3_600_000n);
  assert.equal(seasonStep(12), 86_400n, "never shorter than a day");
  assert.equal(seasonKey(undefined), "present");
  assert.equal(seasonKey(0n), "0");
  assert.equal(seasonKey(seasonStep() - 1n), "0");
  assert.equal(seasonKey(seasonStep()), "1");
  assert.equal(seasonKey(-1n), "-1");
  const pluto = 248 * Number(YEAR_S);
  assert.equal(seasonKey(YEAR_S, pluto), "0", "a year on is the same season on Pluto");
  // A moon's year is its planet's.
  const subjects = [
    { address: "sun", kind: "star" },
    { address: "earth", kind: "planet", parent: "sun", orbit: { a_au: 1, phase_deg: 0, period_s: 31_558_150 } },
    { address: "moon", kind: "moon", parent: "earth", orbit: { a_au: 0.00257, phase_deg: 0, period_s: 2_360_592 } },
  ] as Parameters<typeof yearOf>[0];
  assert.equal(yearOf(subjects, "moon"), 31_558_150);
  assert.equal(yearOf(subjects, "earth"), 31_558_150);
});

test("lying snow or frost hides the ground by its share: a sample fades from bare to ice", () => {
  const tile = (cover: number, snow?: number) =>
    ({ key: { face: 0, level: 0, x: 0, y: 0 }, samples: 1, epoch_myr: 0, elevation_dm: [100], material: [2], cover: [cover], albedo: [250], slope_ddeg: [0], surface_age_myr: [0], pending: [], hash: "", ...(snow !== undefined ? { snow: [snow] } : {}) }) as unknown as SurfaceTile;
  const bare = bareColour(tile(0), 0);
  const ice = sampleColour(tile(4), 0);
  const half = sampleColour(tile(0, 128), 0);
  // Halfway in light, not in sRGB numbers: the place reflects half as the snow and half as the ground (areal mixing,
  // as the kernel mixes its albedo).
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : Math.pow((c / 255 + 0.055) / 1.055, 2.4));
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(lin(half[c]!) - (lin(bare[c]!) + lin(ice[c]!)) / 2) <= 0.004, `half hidden is halfway in light: ${half} between ${bare} and ${ice}`);
  assert.deepEqual(sampleColour(tile(0, 0), 0), sampleColour(tile(0), 0), "no snow lying: bare ground as before");
  assert.deepEqual(sampleColour(tile(4, 0), 0), ice, "ice that is not lying snow (sea ice, a glacier read without a date) stays ice");
  assert.deepEqual(sampleColour(tile(4, 255), 0), ice, "snow that hides it all is ice");
  const deep = sampleColour(tile(4, 200), 0);
  assert.ok(deep[0] < ice[0] && deep[0] > half[0], "snow past half shows a little ground through");
});

test("Earth's ice follows the campaign's clock, and a kept picture is read again in a new season", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok, JSON.stringify(a));
    const sys = a.result.systems[0]!;
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok);
    const earth = sceneFromResolved(r.result).subjects.find((b) => b.label === "Earth");
    assert.ok(earth, "Earth in the resolved system");
    const ctx = { session: s } as unknown as ViewContext;
    const tiles = async () => {
      const t = await s.surfaceTiles(sys, earth.address);
      assert.ok(t.ok, JSON.stringify(t).slice(0, 300));
      return t.tiles;
    };
    const kept = async () => {
      const v = await loadSurface(ctx, sys, earth.address, undefined);
      assert.ok(typeof v !== "string", String(v));
      return v;
    };
    // The system's present is the universe's present (one axis, TP2); then half a year on.
    const half = PRESENT_S + YEAR_S / 2n;
    assert.ok((await s.setCampaignNow(PRESENT_S)).ok);
    const ice0 = ice(await tiles());
    const v0 = await kept();
    assert.equal(ice(v0.tiles), ice0, "the kept picture is the campaign's now");
    assert.ok(seasonal(v0.tiles), "Earth's ground has ice on it");
    assert.ok((await s.setCampaignNow(half)).ok);
    const ice1 = ice(await tiles());
    assert.notEqual(ice0, ice1, `the kernel draws the campaign's now: ice ${ice0} then ${ice1}`);
    const v1 = await kept();
    assert.notEqual(v1, v0, "a new season builds a new picture");
    assert.equal(ice(v1.tiles), ice1, "and it is the new season's");
    assert.equal(surfaceKept(ctx, sys, earth.address), v1, "kept for the season last read");
    // One season at a time: going back builds the first season again rather than keeping both.
    assert.ok((await s.setCampaignNow(PRESENT_S)).ok);
    const back = await kept();
    assert.notEqual(back, v0, "the earlier season's picture was dropped when the new one was kept");
    assert.equal(ice(back.tiles), ice0);
    assert.ok((await s.setCampaignNow(half)).ok);
    assert.notEqual(await kept(), v1, "and so was the later one");
    // A step within the same season keeps the picture.
    const v2 = await kept();
    assert.ok((await s.setCampaignNow(half + 60n)).ok);
    assert.equal(await kept(), v2, "a minute on is the same season: nothing is built again");
    // A world with nothing seasonal on its ground keeps its picture whatever the season.
    const scene = sceneFromResolved(r.result);
    let bareWorld: { address: string; v: object } | null = null;
    for (const b of scene.subjects.filter((x) => x.kind !== "star" && x.label !== "Earth")) {
      const v = await loadSurface(ctx, sys, b.address, undefined);
      if (typeof v !== "string" && !seasonal(v.tiles)) {
        bareWorld = { address: b.address, v };
        break;
      }
    }
    assert.ok(bareWorld, "some world has no ice or snow on its ground");
    assert.ok((await s.setCampaignNow(PRESENT_S)).ok);
    assert.equal(await loadSurface(ctx, sys, bareWorld.address, undefined), bareWorld.v, "a bare world is not built again in a new season");
  } finally {
    k.close();
  }
});
