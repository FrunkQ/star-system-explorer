// V13 part 2 in Node: adopting writes a preview into the open universe as
// history (the state hash moves; adopting the same system twice is refused);
// the chart then reads the system back from the universe (resolved_system)
// and draws the kernel's facts. A look-ahead from the resolved spec, kept
// with write-back, changes the star the chart reads back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat, tableSeat } from "../src/seat.ts";
import { sceneFromResolved, sceneFromFormation } from "../src/make.ts";
import { benchRef } from "../src/physics-edit.ts";
import { draftParam, tryDraft } from "../src/changes.ts";
import { atAge } from "../src/clock.ts";
import { childrenOf, primaryOf } from "../src/scene.ts";
import { nodeKernel } from "./node-kernel.ts";
import { plainWorkspace } from "./workspace.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];

test("a grown system adopts as one event and reads back as the same worlds", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const h0 = await s.stateHash();
    const req = { seed: "kestrel-40", system: "u:kestrel/sys:40" };
    const ran = await s.runFormation(req);
    assert.ok(ran.ok);
    const preview = sceneFromFormation(ran.result, req.seed);
    // Its leftovers round the star are drawn as belts (a tester found grown and imported systems had none).
    const belts = preview.subjects.filter((b) => b.kind === "belt");
    assert.ok(belts.length >= 1 && belts.every((b) => b.band_au && b.band_au[1] > b.band_au[0] && !b.orbit), JSON.stringify(belts));
    const a = await s.adopt({ formation: req });
    assert.ok(a.ok, JSON.stringify(a));
    assert.equal(a.result.events.length, 1);
    assert.deepEqual(a.result.systems, ["u:kestrel/sys:40"]);
    assert.notEqual(await s.stateHash(), h0, "adopting writes history");
    assert.equal(a.result.state_hash, await s.stateHash());
    const again = await s.adopt({ formation: req });
    assert.ok(!again.ok && again.code === "already_adopted");

    const r = await s.resolvedSystem("u:kestrel/sys:40");
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.result.source, "formation");
    const scene = sceneFromResolved(r.result, `Seed "${req.seed}"`);
    const worlds = (x: typeof scene) => x.subjects.filter((b) => b.kind === "planet");
    assert.equal(worlds(scene).length, worlds(preview).length, "the same worlds as the preview");
    const orbits = (x: typeof scene) => worlds(x).map((w) => w.orbit!.a_au.toPrecision(9)).sort();
    assert.deepEqual(orbits(scene), orbits(preview));
    assert.ok(Math.abs(scene.now_yr - preview.now_yr) / preview.now_yr < 1e-3);
    // Read back, a value the universe holds can be typed over at its kernel field (in SI); a derived one cannot.
    assert.ok(scene.subjects.every((b) => b.facts.every((x) => x.editable === (!!x.kernel && x.source !== "derived"))));
    assert.ok(worlds(scene).every((w) => w.facts.find((x) => x.field === "a_au")?.kernel?.field === "orbit.semi_major_axis"));
    // Evidence from the kernel: a grown system's values are the pipeline's (resolved), never authored.
    assert.ok(r.result.evidence, "resolved_system carries evidence");
    assert.ok(worlds(scene).every((w) => w.facts.filter((x) => x.field !== "name" && x.field !== "surface_k").every((x) => x.source === "resolved")));
    // Each world's surface opens on its own climate, step by step, the kernel filling in what it read for that world.
    const surface = (x: typeof scene, a: string) => x.subjects.find((b) => b.address === a)!.facts.find((f) => f.field === "surface_k");
    const warm = worlds(scene).filter((w) => surface(scene, w.address));
    assert.ok(warm.length > 0);
    const ends: number[] = [];
    for (const w of warm) {
      const { why, value } = surface(scene, w.address)!;
      const e = await s.explain(why!, why!.kind);
      assert.ok(e.ok, e.ok ? "" : e.message);
      const teq = await s.explain(why!, "planet.equilibrium_temperature");
      assert.ok(teq.ok);
      assert.deepEqual(teq.explanation.inputs.filter((i) => !i.explanation_ref).map((i) => i.source), ["assumed"], "nobody stated an albedo");
      ends.push(e.explanation.value.value / Number(value) - 1);
    }
    assert.ok(ends.some((x) => Math.abs(x) < 1e-6), `the steps end on the card's figure (${ends})`);
    // A changed law is tried on the world itself.
    const ws = plainWorkspace();
    const [w0] = warm;
    const { why } = surface(scene, w0!.address)!;
    ws.openFlow(why!.flow, {});
    ws.selection = w0!.address;
    const bench = benchRef(scene, ws, why!.flow)!;
    assert.deepEqual([bench.thing, bench.ref.world], [w0!.address, why!.world]);
    draftParam(s, ws, why!.flow, "teq", "redistribution", 0.5);
    const tried = await tryDraft(s, ws, bench.ref);
    assert.ok(tried.ok, tried.ok ? "" : tried.message);
    const moved = tried.result.values.find((v) => v.flow === why!.flow)!.values.find((v) => v.kind === "planet.surface_temperature")!;
    assert.ok(moved.after! > moved.before! * 1.18, JSON.stringify(moved));
    // One the author stated is shown as stated, with no steps claimed for it.
    const said = await s.send({ kind: "set_values", evidence: "authored", edits: [{ address: w0!.address, field: "planet.surface_temperature", value: 301 }], at_yr: 0 });
    assert.equal(said.status, "applied", JSON.stringify(said));
    const read = await s.resolvedSystem("u:kestrel/sys:40");
    assert.ok(read.ok);
    const stated = surface(sceneFromResolved(read.result), w0!.address)!;
    assert.deepEqual([stated.source, stated.value, stated.why], ["authored", 301, undefined]);
    // The kernel lists it, so the chart's list survives a reload.
    const listed = await s.listSystems();
    assert.ok(listed.ok);
    const mine = listed.systems.find((x) => x.system === "u:kestrel/sys:40")!;
    assert.equal(mine.source, "formation");
    assert.equal(mine.adopted_event, a.result.events[0]);
  } finally {
    k.close();
  }
});

test("a grown pair's companion star is drawn round the primary", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const req = { seed: "kestrel-pair", system: "u:kestrel/sys:41", star_pins: { count: 2 } };
    // The preview shows both stars too, the companion round the first.
    const ran = await s.runFormation(req);
    assert.ok(ran.ok);
    const preview = sceneFromFormation(ran.result, req.seed);
    const shown = preview.subjects.filter((b) => b.kind === "star");
    assert.equal(shown.length, 2, "the preview draws the companion");
    assert.ok(childrenOf(preview, primaryOf(preview)!.address).includes(shown[1]!));
    const a = await s.adopt({ formation: req });
    assert.ok(a.ok, JSON.stringify(a));
    const r = await s.resolvedSystem("u:kestrel/sys:41");
    assert.ok(r.ok, JSON.stringify(r));
    const scene = sceneFromResolved(r.result);
    const stars = scene.subjects.filter((b) => b.kind === "star");
    assert.equal(stars.length, 2, JSON.stringify(stars.map((x) => x.address)));
    const primary = primaryOf(scene)!;
    const companion = stars.find((x) => x !== primary)!;
    assert.equal(companion.parent, primary.address, "the companion goes round the primary, not the system");
    assert.ok(companion.orbit && companion.orbit.a_au > 0);
    assert.ok(childrenOf(scene, primary.address).includes(companion), "the chart's frame holds the companion");
  } finally {
    k.close();
  }
});

test("a wide pair's companion grows worlds that circle it, in the preview and read back", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    let seen = 0;
    for (let n = 0; n < 6 && seen === 0; n++) {
      const system = `u:kestrel/sys:${50 + n}`;
      const req = { seed: `kestrel-wide-${n}`, system, star_pins: { primary_mass: 1, companions: [{ mass: 0.9, a_au: 300 }] } };
      const ran = await s.runFormation(req);
      assert.ok(ran.ok);
      const companion = `${system}/star:1`;
      const preview = sceneFromFormation(ran.result, req.seed);
      const round = (x: typeof preview) => x.subjects.filter((b) => b.kind === "planet" && b.parent === companion);
      if (!round(preview).length) continue;
      seen = round(preview).length;
      assert.ok(round(preview).every((w) => w.address.startsWith(`${companion}/`)), "addressed under their star");
      const a = await s.adopt({ formation: req });
      assert.ok(a.ok, JSON.stringify(a));
      const r = await s.resolvedSystem(system);
      assert.ok(r.ok, JSON.stringify(r));
      const scene = sceneFromResolved(r.result);
      assert.equal(round(scene).length, seen, "the same companion worlds read back");
      assert.ok(round(scene).every((w) => childrenOf(scene, companion).includes(w)), "the companion's frame holds them");
    }
    assert.ok(seen > 0, "a 0.9 solar-mass companion 300 AU out grows worlds in one of six seeds");
  } finally {
    k.close();
  }
});

test("a V3 save adopts by evidence class; Sol reads back with its names", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const a = await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") });
    assert.ok(a.ok, JSON.stringify(a));
    assert.ok(a.result.events.length >= 1 && a.result.events.length <= 3);
    const r = await s.resolvedSystem(a.result.systems[0]!);
    assert.ok(r.ok);
    const scene = sceneFromResolved(r.result);
    assert.equal(scene.title, "Sol");
    // The station waits for ship import: left out of the campaign (named on the import report).
    assert.deepEqual(scene.subjects.map((x) => x.label), ["Sun", "Earth", "Moon"]);
    assert.equal(scene.subjects.find((x) => x.label === "Earth")!.orbit!.a_au, 1);
    // The Moon's density was set against the physics in V3: its subject carries the honesty mark.
    assert.ok(scene.subjects.find((x) => x.label === "Moon")!.stamps.includes("impossible"));
    const listed = await s.listSystems();
    assert.ok(listed.ok && listed.systems.some((x) => x.source === "v3" && x.name === "Sol"));
    // Players never adopt.
    const p = await Session.open(k.client, tableSeat(), { id: "kestrel", seed: "k" }, packs).catch(() => null);
    if (p) assert.equal((await p.adopt({ import_v3: "{}" })).ok, false);
  } finally {
    k.close();
  }
});

test("look ahead from the resolved spec, keep with write-back: the star read back has aged", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    assert.ok((await s.adopt({ import_v3: text("tests/fixtures/v3/synthetic-sol.json") })).ok);
    const sys = (await s.resolvedSystem("u:kestrel/sys:@sn-sol"));
    assert.ok(sys.ok && sys.result.spec, JSON.stringify(sys).slice(0, 300));
    const before = sceneFromResolved(sys.result);
    const lum = (x: typeof before) => Number(x.subjects.find((b) => b.kind === "star")!.facts.find((f) => f.field === "luminosity_sun")?.value ?? 1);
    const la = await s.lookAhead(sys.result.spec!, 9000);
    assert.ok(la.ok, JSON.stringify(la));
    const snap = la.result.snapshots.find((x) => x.age_myr >= 8000) ?? la.result.snapshots.at(-1)!;
    const kept = await s.commitLookAhead(la.result.branch, snap.age_myr, true);
    assert.ok(kept.ok && kept.aged_event, JSON.stringify(kept));
    const after = await s.resolvedSystem("u:kestrel/sys:@sn-sol");
    assert.ok(after.ok);
    const aged = sceneFromResolved(after.result);
    assert.ok(lum(aged) > lum(before) * 1.2, `${lum(before)} -> ${lum(aged)}`);
    // The aged star's values are the ageing model's, not the save's.
    const sun = aged.subjects.find((b) => b.kind === "star")!;
    assert.ok(sun.facts.filter((x) => x.field !== "name").every((x) => x.source === "derived"));
    assert.ok(!sun.stamps.includes("authored"));
    assert.equal(aged.title, "Sol");
    // It is aged once: the star keeps its birth, and the kernel's now is the second the screen's clock goes to, so
    // telling the kernel the clock's date (App.svelte, a moment after the keep) moves nothing. A birth moved back as
    // well made the Sun kept at 10 billion years one of 15.4, a white dwarf.
    assert.equal(after.result.birth_s, sys.result.birth_s);
    assert.ok(Math.abs(after.result.spec!.age_myr - snap.age_myr) < 1e-3, `${after.result.spec!.age_myr} Myr, kept at ${snap.age_myr}`);
    assert.ok(Math.abs(lum(aged) / snap.star.luminosity - 1) < 0.01, `${lum(aged)} Suns, ${snap.star.luminosity} looked ahead to`);
    const clock = atAge(BigInt(sys.result.birth_s!), snap.age_myr * 1e6);
    const now = await s.campaignNow();
    assert.ok(now.ok && now.at_s === clock, `the kernel's now ${now.ok && now.at_s}, the screen's ${clock}`);
  } finally {
    k.close();
  }
});
