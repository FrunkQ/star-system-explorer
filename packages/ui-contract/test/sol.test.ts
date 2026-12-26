// U21 part 2 in Node: the Solar System enters from packs/base-sol as catalogued facts, in one event, and
// reads back as a system the chart can draw and the kernel can age (its spec): the Sun, eight planets, the Moon round
// Earth, Pluto and Ceres, two belts and a spherical Oort cloud.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { enterSol, readSol, unverifiedRows } from "../src/sol.ts";
import { sceneFromResolved } from "../src/make.ts";
import { nodeKernel } from "./node-kernel.ts";
import { anchorOf } from "../src/sky-clock.ts";
import { atAge } from "../src/clock.ts";
import { PRESENT_S } from "../src/present.ts";
import { constant } from "../src/sheet.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const packs = [JSON.parse(text("packs/base-physics/pack.json")), JSON.parse(text("packs/base-time/pack.json"))];
const sheet = readSol(JSON.parse(text("packs/base-sol/pack.json")))!;

test("the sheet marks what it has not verified, by row", () => {
  const rows = unverifiedRows(sheet);
  assert.ok(rows.length >= 1 && rows.every((id) => [...sheet.bodies, ...sheet.regions].some((x) => x.id === id)), rows.join(", "));
});

test("entered as catalogued facts, Sol reads back whole, with its spec", async () => {
  const k = nodeKernel();
  try {
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, packs);
    const sys = "u:kestrel/sys:sol";
    const look = await s.enterSheet({ system: sys, title: "The Solar System", pack: "sse.base-sol", id: "sol" });
    assert.ok(look.ok && look.entered.written > 400, JSON.stringify(look));
    assert.equal((await s.listSystems() as { systems: unknown[] }).systems.length, 0, "a look enters nothing");
    const at = await enterSol(s, sys);
    assert.deepEqual([at.sun, at.moon, at["oort-cloud"]], [`${sys}/star:sun`, `${sys}/body:earth/body:moon`, `${sys}/belt:oort-cloud`], "each row at its own id");
    const again = await s.enterSheet({ system: sys, title: "The Solar System", pack: "sse.base-sol", id: "sol" });
    assert.ok(again.ok && again.entered.written + again.entered.removed + again.entered.left === 0, "nothing newer to bring");
    const r = await s.resolvedSystem(sys);
    assert.ok(r.ok, JSON.stringify(r));
    const scene = sceneFromResolved(r.result, "The Solar System");
    const names = scene.subjects.map((x) => x.label);
    for (const n of ["Sun", "Mercury", "Earth", "Moon", "Neptune", "Pluto", "Ceres", "Main asteroid belt", "Kuiper belt", "Oort cloud"]) assert.ok(names.includes(n), `${n} in ${names.join(", ")}`);
    const earth = scene.subjects.find((x) => x.label === "Earth")!;
    assert.ok(earth.orbit && Math.abs(earth.orbit.a_au - 1) < 0.001, JSON.stringify(earth.orbit));
    assert.equal(scene.subjects.find((x) => x.label === "Moon")!.parent, earth.address);
    assert.ok(earth.stamps.includes("catalogued"));
    assert.equal(scene.subjects.find((x) => x.label === "Oort cloud")!.shape, "sphere");
    // Earth's air gas by gas, and Saturn's rings as regions hosted by Saturn.
    const f = (id: string) => r.result.facts[at[id]!]!;
    assert.deepEqual([f("earth")["atmosphere.composition.n2"], f("earth")["atmosphere.composition.o2"]], [0.7808, 0.2095]);
    assert.deepEqual([f("saturn-b")["body.kind"], f("saturn-b")["orbit.host"]], ["ring", at.saturn]);
    assert.ok((f("saturn-b")["ring.optical_depth"] as number) > 1);
    assert.ok(Math.abs(scene.now_yr - 4.5673e9) < 1e6, String(scene.now_yr));
    assert.ok(r.result.spec, "the kernel can age it: a spec from its facts");
    // One axis (TP2): Sol's age is its age at its anchor, J2000.0 (the universe's present here), so its birth second
    // is that date less its age in whole Julian years, exactly; its spec carries the same second.
    const spec = r.result.spec as { birth_s: string | number; age_myr: number };
    const anchor = anchorOf(r.result.facts)!;
    const yr = BigInt(constant("yr_julian"));
    assert.equal(anchor, PRESENT_S, "Sol's J2000.0 is the universe's present");
    assert.equal(BigInt(r.result.birth_s!), anchor - BigInt(Math.round(spec.age_myr * 1e6)) * yr);
    assert.equal(String(spec.birth_s), r.result.birth_s, "the spec's birth second, exact");
    assert.equal(atAge(BigInt(r.result.birth_s!), spec.age_myr * 1e6) - anchor, 0n, "at its own age, Sol is drawn at J2000.0");
    assert.equal(r.result.evidence?.[earth.address]?.["body.mass"]?.evidence, "catalogued");
  } finally {
    await k.close();
  }
});

test("the door converts each value by its printed unit: degrees to radians, SI as it is, an unknown unit stops it", async () => {
  const { toSI } = await import("../src/sol.ts");
  assert.equal(toSI({ v: 180, unit: "deg", src: "x" } as never), Math.PI);
  assert.equal(toSI({ v: 5.97e24, unit: "kg", src: "x" } as never), 5.97e24);
  assert.throws(() => toSI({ v: 1, unit: "AU", src: "x" } as never), /cannot convert/);
});

