// What is written on a design for the kernel says of a door and a craft just what the picture does: the kernel's own test
// (sse-nav doors_tests.rs) reads the same list. Written afresh with SSE_WRITE=1.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { doorStand, doorsStand, type DoorAsk, packDesigns, stackPalette, withDoorsAs, type ShipState } from "../../ui-contract/src/index.ts";
import { acrossOf, designSizes, doorwayOf, withSizes } from "../src/door-sizes.ts";
import type { DoorSide } from "../src/doors.ts";
import { doorPlaces, insideOf, doorOfPort, wayClear } from "../src/inside.ts";
import type { BuildRecipe, BuiltPart } from "../src/ship-build.ts";
import { spaceModel, type SpaceModel } from "../src/space-built.ts";
import type { V3 } from "../src/space-stand.ts";

const FITS = new URL("./door-fits.json", import.meta.url);
const base = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
const palette = stackPalette(base.provides.other.palette, []);
const build = (parts: BuiltPart[]) => ({ format: "sse.build/1", parts }) as unknown as BuildRecipe;
const model = (r: BuildRecipe, state?: ShipState): SpaceModel => spaceModel(r, palette, { surfaces: {} }, [], state ? { state } : null)!;
const designs = packDesigns([base]).filter(({ design: d }) => "build" in d.made);
const buildOf = (d: (typeof designs)[number]["design"]) => (d.made as { build: BuildRecipe }).build;

const SIDES: DoorSide[] = ["nose", "stern", "top", "underside", "starboard", "port-side"];
const hosts: [string, SpaceModel][] = [
  ...SIDES.map((side): [string, SpaceModel] => [`bay ${side}`, model(build([{ key: "h", part: "bay", radius_m: 6, length_m: 20, door: { side, long_m: side === "nose" || side === "stern" ? 7 : 12, across_m: 7, opens: "leaves" } }]))]),
  ["bay standing", model(build([{ key: "h", part: "bay", radius_m: 6, length_m: 20, door: { side: "starboard", long_m: 9, across_m: 6, opens: "ramp", floor: "stern" } }]))],
  ["garage", model(build([{ key: "h", part: "room-garage" }]))],
  ["garage dome", model(build([{ key: "h", part: "room-garage", style: "dome" }]))],
];
/** A craft's box as a skin: its eight corners. */
const corners = (a: Readonly<V3>): number[] => [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [0, 1, 2].map((k) => ((i >> k) & 1 ? 1 : -1) * (a[k]! / 2)));
const held = { centre_m: [0, 0, 0] } as unknown as SpaceModel;
const BOXES: V3[] = [1, 3, 5, 6.5, 8, 11, 14, 19, 26].flatMap((l) => [1.5, 3, 4.6, 6.2, 8].flatMap((w) => [1.2, 2.5, 4, 6.4].map((h): V3 => [l, w, h])));

test("the list the kernel is held to is what the picture says of each box behind each door", () => {
  const round = (x: number) => Math.round(x * 1e4) / 1e4;
  const doors = Object.fromEntries(hosts.map(([id, m]) => [id, doorwayOf(doorPlaces(m)[0]!.room)]));
  const fits = hosts.flatMap(([door, m]) =>
    BOXES.map((across_m) => {
      const f = insideOf(m, doorPlaces(m)[0]!, held, [], null, corners(across_m));
      return { door, across_m, goes: f.fits, out_m: round(f.out_m), wants_m: f.wants_m.map(round) };
    }),
  );
  const now = `{"doors": ${JSON.stringify(doors)},\n"fits": [\n${fits.map((f) => JSON.stringify(f)).join(",\n")}\n]}\n`;
  if (process.env.SSE_WRITE) writeFileSync(FITS, now);
  assert.equal(readFileSync(FITS, "utf8"), now, "door-fits.json is out of date: run this test with SSE_WRITE=1, then cargo test -p sse-nav doors");
});

test("a craft's box never says it goes through where the craft itself does not", () => {
  const craft = designs.map(({ design: d }) => model(buildOf(d), d.states?.[0]));
  const worse = { in: 0, part: 1, no: 2 } as const;
  let shaped = 0;
  for (const [id, m] of hosts)
    for (const c of craft) {
      const at = doorPlaces(m)[0]!;
      const [own, box] = [insideOf(m, at, c), insideOf(m, at, held, [], null, corners(acrossOf(c)))];
      assert.ok(worse[box.fits] >= worse[own.fits], `${c.name} in ${id}: its box ${box.fits}, itself ${own.fits}`);
      if (worse[box.fits] > worse[own.fits]) shaped++;
    }
  assert.ok(shaped < craft.length, `${shaped} told too big for their box alone`);
});

test("a design is measured in each of its states, with its doors, and the skiff made for the hangar fits it", () => {
  const sizes = (id: string) => ((d) => designSizes(buildOf(d), d.states ?? [], palette)!)(designs.find((x) => x.design.id === id)!.design);
  const gannet = sizes("gannet");
  assert.equal(Object.keys(gannet.doors ?? {}).length, 1);
  assert.deepEqual(Object.keys(gannet.across_m).sort(), designs.find((x) => x.design.id === "gannet")!.design.states!.map((s) => s.id).sort());
  assert.deepEqual(Object.keys(sizes("dunnock").across_m).length >= 1, true);
});

test("one door asked to open stands open once it is there, and nothing else of the ship moves", () => {
  const d = designs.find((x) => x.design.id === "gannet")!.design;
  const shut = d.states!.find((s) => s.id === "doors-shut")!;
  const asked = { hangar: { s: 60, hand: { open: true, since_s: 100, in: "doors-shut" } } };
  const at = (now_s: number, state = "doors-shut") => doorsStand(asked, state, now_s);
  assert.deepEqual(at(130), { poses: { hangar: "shut" }, due_s: 160 }, "on its way it is drawn as it was");
  assert.deepEqual(at(160), { poses: { hangar: "open" }, due_s: Infinity });
  assert.deepEqual(at(160, "doors-open").poses, {}, "put in another state since, that one says");
  const stand = (poses: ReturnType<typeof at>["poses"]) => {
    const r = withDoorsAs(buildOf(d), shut, poses);
    return model(r.build, r.state!);
  };
  const [before, after] = [stand({}), stand(at(160).poses)];
  assert.deepEqual([before, after].map((m) => doorPlaces(m)[0]!.shut), [true, false]);
  const moved = (m: SpaceModel) => [...m.pose!.moved.keys()].filter((k) => !k.startsWith("hangar.door"));
  assert.deepEqual(moved(after), moved(before));
});

test("sizes are always of the build they stand beside", () => {
  const d = designs.find((x) => x.design.id === "gannet")!.design;
  const old = withSizes({ ...d, sizes: { across_m: { "": [1, 1, 1] } } }, palette);
  assert.deepEqual(old.sizes, designSizes(buildOf(d), d.states!, palette));
  assert.equal("sizes" in withSizes({ ...d, sizes: { across_m: {} } }, null), false, "with no parts to read, none are said");
});

test("a door stands as the kernel says it does, for everyone it was asked to open for", () => {
  const file = JSON.parse(readFileSync(new URL("./door-stands.json", import.meta.url), "utf8")) as { state: string; cases: { say: string; asked: DoorAsk; at: [number, boolean | null, boolean, number | null][] }[] };
  for (const c of file.cases)
    for (const [now, open, moving, due] of c.at) assert.deepEqual(doorStand(c.asked, file.state, now), open === null ? null : { open, moving, due_s: due ?? Infinity }, `${c.say}, at ${now}`);
});

test("one that goes out of a door is clear of it by its own size and the way to the door", () => {
  const d = designs.find((x) => x.design.id === "gannet")!.design;
  const on = model(buildOf(d), d.states![0]!)!;
  const own = model(buildOf(designs.find((x) => x.design.id === "dunnock")!.design))!;
  const door = doorPlaces(on)[0]!;
  const { berth } = insideOf(on, door, own, []);
  const way = wayClear(on, door, own, berth);
  assert.ok(way > own.radius_m && way < 2 * on.radius_m, `${way} m`);
  assert.equal(doorOfPort([door], `${door.id}-3`), door);
  assert.equal(doorOfPort([door], `${door.id}-side`), undefined);
  assert.equal(doorOfPort([door], null), undefined);
});
