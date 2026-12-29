// A station built piece by piece (HC2): the ISS in Sol today on any day is every element there that day at its latest
// place; on every day it changed, every piece finds its part and its port, no two pieces share a port, and nothing
// floats free of what carries it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assemblyAt, assemblySteps, everyPart, heldBuilds, packDesigns, type Assembly } from "../src/assembly.ts";
import { berthOf, dockPlaces } from "../src/berth.ts";
import { spaceModel } from "../src/space-built.ts";
import { buildPieces, frameOf, placeBuild } from "../src/ship-build.ts";
import { shipMesh } from "../src/ship-mesh.ts";
import { bundlePack, type PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const HIST = json("../../../store-packs/spaceflight-parts/builds/parts.json").parts;
const ISS = json("../../../store-packs/spaceflight-parts/builds/iss.json") as Assembly;
const PALETTE: PartsPalette = { ...BASE, parts: [...BASE.parts, ...HIST] };

test("the ISS grows: Zarya alone, then Unity, then the truss, then the modules; pieces move and leave on their days", () => {
  const keys = (d: string) => assemblyAt(ISS, d).present;
  assert.deepEqual(keys("1998-11-25").sort(), ["zarya", "zarya-wing-l", "zarya-wing-r"]);
  assert.ok(keys("1998-12-06").includes("unity"));
  assert.ok(!keys("2001-02-09").includes("destiny") && keys("2001-02-10").includes("destiny"));
  // Harmony on Unity's port side for three weeks, then in front of Destiny.
  const h = (d: string) => assemblyAt(ISS, d).build.parts.find((b) => b.key === "harmony");
  assert.equal(h("2007-11-01")!.on, "unity");
  assert.equal(h("2007-11-14")!.on, "destiny");
  // Pirs left on 26 Jul 2021; Nauka took its port three days later.
  assert.ok(keys("2021-07-25").includes("pirs") && !keys("2021-07-26").includes("pirs"));
  assert.ok(keys("2021-07-29").includes("nauka"));
});

test("on every day the ISS changed, every piece finds its part and its port and none shares a port", () => {
  const days = [...new Set(assemblySteps(ISS).map((s) => s.day))];
  assert.ok(days.length > 30, `${days.length}`);
  for (const d of days) {
    const { build, notes } = assemblyAt(ISS, d);
    assert.deepEqual(notes, [], d);
    const { placed, notes: n2 } = placeBuild(build, PALETTE);
    assert.deepEqual(n2, [], d);
    assert.equal(placed.length, build.parts.length, d);
    const ports = new Set<string>();
    const ends = new Set<string>();
    for (const b of build.parts) {
      if (b.place === "port") {
        const k = `${b.on}:${b.point}`;
        assert.ok(!ports.has(k), `${d}: two pieces at ${k}`);
        ports.add(k);
      }
      if (b.place === "front" || b.place === "behind") {
        const k = `${b.on}:${b.place}`;
        assert.ok(!ends.has(k), `${d}: two pieces ${b.place} ${b.on}`);
        ends.add(k);
      }
    }
  }
});

test("today's ISS has the shape of the real one: the truss about 100 m across, the modules along x, the arrays at its ends", () => {
  const { build } = assemblyAt(ISS, "2024-01-01");
  const { placed } = placeBuild(build, PALETTE);
  const at = Object.fromEntries(placed.map((q) => [q.key, frameOf(q).c]));
  const ys = placed.map((q) => frameOf(q).c[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) > 90 && Math.max(...ys) - Math.min(...ys) < 110, `${Math.min(...ys)}..${Math.max(...ys)}`);
  // Zvezda aft, Zarya, Unity, Destiny, Harmony forward.
  const xs = ["zvezda", "zarya", "unity", "destiny", "harmony"].map((k) => at[k]![0]);
  assert.deepEqual([...xs].sort((a, b) => a - b), xs);
  // Columbus to starboard (+y), Kibo to port (-y), the truss above Destiny, Nauka below Zvezda.
  assert.ok(at.columbus![1] > 0 && at["jem-pm"]![1] < 0 && at.s0![2] > 0 && at.nauka![2] < 0);
});

test("a pack in the stack hands its parts and assemblies to the builder", () => {
  const pack = { format: "sse.pack/2", provides: { other: { files: { builds: "builds/" }, builds: { parts: "builds/parts.json", assemblies: ["builds/iss.json"] } } } };
  const files: Record<string, unknown> = { "builds/parts.json": { parts: HIST }, "builds/iss.json": ISS };
  const bundled = bundlePack(pack, (p: string) => (files[p] ?? null) as never, () => Object.keys(files));
  assert.deepEqual(bundled.problems, []);
  const got = heldBuilds([bundled.pack]);
  assert.equal(got.parts.length, HIST.length);
  assert.equal(got.assemblies[0]?.id, "iss");
});

test("every part a real craft names is found by a view that draws it, the parts its pack holds in files included", () => {
  const root = "../../../store-packs/spaceflight-parts/";
  const bundled = bundlePack(json(`${root}pack.json`), (p: string) => json(root + p) as never, () => ["parts", "rockets", "craft-parts", "studies", "iss", "mir", "tiangong"].map((f) => `builds/${f}.json`));
  assert.deepEqual(bundled.problems, []);
  const have = new Set(everyPart(BASE, [bundled.pack]).parts.map((p) => p.id));
  const craft = packDesigns([bundled.pack]);
  assert.ok(craft.length > 100, `${craft.length} craft`);
  for (const d of craft) assert.deepEqual(d.build.parts.filter((q) => !have.has(q.part)).map((q) => q.part), [], d.id);
});

test("craft that docked by their noses have a door there, and Apollo and its lunar module meet ring to ring, the probe in the tunnel", () => {
  const sp = (f: string) => json(`../../../store-packs/spaceflight-parts/${f}.json`);
  const pal: PartsPalette = { ...BASE, parts: [...BASE.parts, ...HIST, ...sp("builds/craft-parts").parts] };
  const craft = packDesigns([sp("pack")]);
  const model = (id: string) => spaceModel(craft.find((d) => d.id === id || d.id.endsWith(`.${id}`))!.build, pal, { surfaces: {} } as never)!;
  const door = (m: ReturnType<typeof model>) => dockPlaces(m).filter((p) => p.door_m);
  for (const id of ["apollo-csm", "apollo-lm", "apollo-lm-ascent", "soyuz-7k-ok", "soyuz-ms", "progress-m", "shenzhou", "starliner", "orion", "skylab", "dos-station", "tiangong-lab"]) {
    assert.deepEqual(door(model(id)).map((p) => p.facing), [[1, 0, 0]], id);
  }
  const [csm, lm] = [model("apollo-csm"), model("apollo-lm")];
  const { gap_m } = berthOf(csm, door(csm)[0]!, lm, door(lm)[0]!);
  assert.ok(gap_m < 0.06, `they stand ${gap_m.toFixed(3)} m apart`);
});

test("Tiangong's lab modules at the side ports keep their arrays' width: face on to the ship's axis, not a line", () => {
  const sp = (f: string) => json(`../../../store-packs/spaceflight-parts/builds/${f}.json`);
  const pal: PartsPalette = { ...BASE, parts: [...BASE.parts, ...HIST, ...sp("craft-parts").parts] };
  const tg = sp("tiangong") as Assembly;
  const placed = placeBuild(assemblyAt(tg, "2022-11-03").build, pal);
  const wings = buildPieces(placed.placed).filter((p) => p.shape === "panel" && /^(wentian|mengtian)-wings/.test(p.member ?? ""));
  assert.equal(wings.length, 4);
  for (const w of wings) {
    const [lo, hi] = shipMesh({ pieces: [w] } as never, { segments: 8, panel_m: 1 }).bounds;
    const ext = hi.map((v, i) => v - lo[i]!).sort((a, b) => a - b);
    // Thin through its face, a few metres wide along the module, about 28 m out: never a line.
    assert.ok(ext[0]! < 0.5 && ext[1]! > 2 && ext[2]! > 20, `${w.member}: ${ext.map((e) => e.toFixed(1)).join(" x ")}`);
  }
});

test("four-wing arrays lie flat across the axis: ATV's X faces along the ship, Skylab's telescope wings face the Sun", () => {
  const sp = (f: string) => json(`../../../store-packs/spaceflight-parts/${f}.json`);
  const pal: PartsPalette = { ...BASE, parts: [...BASE.parts, ...HIST, ...sp("builds/craft-parts").parts] };
  const designs = sp("pack").provides.other.designs as { id: string; made: { build: never } }[];
  const wingsOf = (id: string, member: RegExp) => {
    const placed = placeBuild(designs.find((d) => d.id === id)!.made.build, pal);
    return buildPieces(placed.placed).filter((p) => p.shape === "panel" && member.test(p.part ?? ""));
  };
  const extent = (w: never) => {
    const [lo, hi] = shipMesh({ pieces: [w] } as never, { segments: 8, panel_m: 1 }).bounds;
    return { lo, hi, ext: hi.map((v, i) => v - lo[i]!) };
  };
  const atv = wingsOf("atv", /^p\d+$/);
  assert.equal(atv.length, 4);
  for (const w of atv) {
    const { lo, hi, ext } = extent(w as never);
    // Thin along the ship's axis, and reaching well out from its 2.25 m hull in y and z.
    assert.ok(ext[0]! < 0.3, `ATV wing ${w.part} is ${ext[0]!.toFixed(2)} m along x: it lies along the hull, not across it`);
    const far = Math.max(Math.hypot(lo[1]!, lo[2]!), Math.hypot(hi[1]!, hi[2]!));
    assert.ok(far > 6, `ATV wing ${w.part} reaches ${far.toFixed(1)} m out`);
  }
  const atm = wingsOf("skylab", /^p\d+$/).filter((p) => p.part !== "p8");
  assert.equal(atm.length, 4);
  for (const w of atm) {
    const { ext } = extent(w as never);
    assert.ok(Math.min(...ext) === ext[2] && ext[2]! < 0.3, `Skylab wing ${w.part}: ${ext.map((e) => e.toFixed(1)).join(" x ")}`);
  }
});

test("today's ISS weighs about what the real one does without its visitors, every piece weighed once", async () => {
  const { buildLayout } = await import("../src/ship-build.ts");
  const { heldPack, shipKernel } = await import("./ship-kernel.ts");
  const { build } = assemblyAt(ISS, "2025-01-01");
  const k = await shipKernel([heldPack({ "builds/parts.json": { parts: HIST } })]);
  const t = await k.sums({ build }).then((s) => buildLayout(build, PALETTE, s, 2026).totals).finally(() => k.close());
  assert.deepEqual(t.unmassed, []);
  // The elements as launched add to about 300 t; the real station is about 420 t with the racks and supplies carried
  // up since, and its visiting craft, none of which is here yet.
  assert.ok(t.dry_t > 280 && t.dry_t < 340, `${t.dry_t}`);
  // Arrays are inside the truss that carried them up.
  assert.match(t.mass_said["s6-wing-a"]!, /inside S6 truss/);
});

test("the robot arms: Canadarm2 on Destiny from 2001, on the truss's base from 2002 and bent over it; Kibo's and Nauka's stowed", () => {
  const at = (d: string) => {
    const { build } = assemblyAt(ISS, d);
    const { placed } = placeBuild(build, PALETTE);
    return (k: string) => placed.find((q) => q.key === k);
  };
  const y01 = at("2001-05-01");
  assert.equal(y01("arm-a")!.built.on, "destiny");
  const now = at("2025-01-01");
  assert.equal(now("arm-a")!.built.on, "s0");
  // The first boom stands up off the truss; the second turns off at the elbow, level, at the first one's top.
  const s0 = frameOf(now("s0")!).c, a = frameOf(now("arm-a")!).c, b = frameOf(now("arm-b")!).c;
  assert.ok(a[2] > s0[2] + 3, `${a} ${s0}`);
  assert.ok(Math.abs(b[2] - (a[2] + 3.8)) < 0.6 && Math.hypot(b[0] - a[0], b[1] - a[1]) > 3, `${a} ${b}`);
  for (const k of ["jemrms", "era", "dextre"]) assert.ok(now(k), k);
  assert.ok(!at("2008-03-01")("dextre") && at("2008-03-20")("dextre"));
});
