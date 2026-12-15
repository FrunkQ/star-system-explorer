// Ports as construct facts (track HC, agreed 29 Nov 2026): a kept build writes each free port with where it is and
// which way it faces, and a station's ports on a day come from its assembly that day.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assemblyAt, type Assembly } from "../src/assembly.ts";
import { placeBuild, portFacts } from "../src/ship-build.ts";
import type { PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const HIST = json("../../../store-packs/spaceflight-parts/builds/parts.json").parts;
const ISS = json("../../../store-packs/spaceflight-parts/builds/iss.json") as Assembly;
const PALETTE: PartsPalette = { ...BASE, parts: [...BASE.parts, ...HIST] };
const issPorts = (day: string) => {
  const { build } = assemblyAt(ISS, day);
  return portFacts(build, placeBuild(build, PALETTE).placed);
};
const ids = (f: Record<string, unknown>) => Object.keys(f).filter((k) => k.endsWith(".place")).map((k) => k.slice(5, -6)).sort();

test("today's ISS offers the ports ships really use, each where it is and facing out", () => {
  const f = issPorts("2025-01-01");
  assert.deepEqual(ids(f), ["harmony-port3", "ida2-front", "ida3-front", "poisk-front", "prichal-front", "prichal-port1", "prichal-port2", "prichal-port3", "prichal-port4", "rassvet-front", "unity-port3", "zvezda-behind"]);
  // IDA-2 on Harmony's forward end: on the axis, facing forward, so a front port.
  assert.equal(f["port.ida2-front.place"], "front");
  assert.deepEqual(f["port.ida2-front.facing"], [1, 0, 0]);
  assert.equal((f["port.ida2-front.at"] as number[])[1], 0);
  // IDA-3 on Harmony's zenith: up, above Harmony, a hull port with its station for pictures.
  assert.equal(f["port.ida3-front.place"], "hull");
  assert.deepEqual(f["port.ida3-front.facing"], [0, 0, 1]);
  const ida3 = f["port.ida3-front.at"] as number[];
  const harmony = f["port.harmony-port3.at"] as number[];
  assert.ok(Math.abs(ida3[0]! - harmony[0]!) < 1e-6 && ida3[2]! > 4 && harmony[2]! < -2, `${ida3} ${harmony}`);
  assert.equal(f["port.ida3-front.station.clock"], 0);
  // Zvezda's aft port, where Progress docks: the back of the station, facing back.
  assert.equal(f["port.zvezda-behind.place"], "behind");
  assert.deepEqual(f["port.zvezda-behind.at"], [0, 0, 0]);
  assert.deepEqual(f["port.zvezda-behind.lines"], ["air", "people", "power"]);
  assert.equal(f["port.zvezda-behind.part"], "zvezda");
  // Russian ports are the small probe-and-drogue size; the US ones the adapter's.
  assert.ok((f["port.poisk-front.size"] as number) < 1, "Poisk");
});

test("the ports follow the station's day: Unity's four sides free in Dec 1998, Pirs's port gone with it in 2021", () => {
  const d98 = ids(issPorts("1998-12-06"));
  for (const p of ["unity-port1", "unity-port2", "unity-port3", "unity-port4", "pma2-front", "zarya-behind"]) assert.ok(d98.includes(p), p);
  assert.ok(ids(issPorts("2021-07-25")).includes("pirs-front"));
  assert.ok(!ids(issPorts("2021-07-26")).includes("pirs-front"));
});

test("a taken port, a joined end and a truss joint are never written; every port faces out of its part", () => {
  const f = issPorts("2025-01-01");
  for (const id of ids(f)) {
    const v = f[`port.${id}.facing`] as number[];
    assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-3, id);
    assert.ok((f[`port.${id}.lines`] as string[]).some((l) => l !== "power"), id);
  }
  // Nothing at Harmony's forward end (PMA-2 is there) or Columbus's end (closed).
  assert.ok(!ids(f).includes("harmony-front") && !ids(f).some((i) => i.startsWith("columbus") || i.startsWith("s6") || i.startsWith("z1")));
});
