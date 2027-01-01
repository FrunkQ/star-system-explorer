// RF1: what a world holds, in words and as marks on the map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amountWords, litRefuel, litResource, refuelNearest, refuelWhyNot, refuelWords, resourceFamilies, siteHolds, sitesToShow, type OrePlace, type WorldResources } from "../src/resources.ts";

const w = (body: string, held: number, more: object = {}): WorldResources => ({ body, label: body, kinds: [{ id: "iron", name: "Iron", family: "Metals", held_kg: held, ...more }, { id: "metal", name: "All of it", held_kg: 9 }] });

test("an amount says what is known: about, at least, none, or not known", () => {
  assert.equal(amountWords({ id: "a", held_kg: 3.2e15 }), "about 3.2 trillion tonnes");
  assert.match(amountWords({ id: "a", held_kg: 2e24 }), /^about 2(\.0)? × 10²¹ tonnes$/);
  assert.match(amountWords({ id: "a", held_kg: 5e9, known: true, at_least: true }), /^at least 5(\.0)? million tonnes$/);
  assert.equal(amountWords({ id: "a", held_kg: 0, known: true }), "none");
  assert.equal(amountWords({ id: "a", held_kg: 0, known: false }), "not known");
  assert.equal(amountWords({ id: "a", held_kg: 0, known: false, out_of_reach: true }), "out of reach");
});

test("a card lists only the kinds with a heading", () => {
  assert.deepEqual(resourceFamilies(w("x", 1)).map((f) => [f.family, f.kinds.map((k) => k.id)]), [["Metals", ["iron"]]]);
});

test("a lit resource marks the richest worlds strongest, and counts those nothing is known of", () => {
  const m = litResource([w("rich", 1e20), w("near", 2e19), w("poor", 1e18), w("bare", 1e10), w("none", 0), w("dark", 0, { known: false })], "iron");
  assert.equal(m.title, "Iron");
  assert.deepEqual(m.key.map((k) => [k.label, k.count]), [["Most", 2], ["Less", 1], ["Little", 1], ["Not known", 1]]);
  assert.deepEqual([...m.marks.keys()], ["rich", "near", "poor", "bare"]);
  assert.notDeepEqual(m.marks.get("rich"), m.marks.get("poor"));
});

test("a site says what a tonne of its ore holds, and no kind crowds out the rest", () => {
  const p = (id: string, kind: string, km2: number, elements: OrePlace["elements"]): OrePlace => ({ id, kind, lat_deg: 0, lon_deg: 0, footprint_km2: km2, elements });
  assert.equal(siteHolds(p("a", "nickel-flood", 1, [{ id: "pt", kg: 1, grade: 2.5e-6 }, { id: "ni", kg: 1, grade: 0.015 }])), "each tonne of its ore holds about 15 kg of nickel, 2.5 g of platinum");
  assert.match(siteHolds(p("b", "ice-shadowed", 1, [{ id: "h2o", kg: 6e9, grade: 1 }])), /^about 6(\.0)? million tonnes of water ice$/);
  const many = Array.from({ length: 30 }, (_, i) => p(`n${i}`, "nickel-impact", 100 - i, []));
  const shown = sitesToShow([...many, p("z", "ice-shadowed", 1, [])], 12);
  assert.equal(shown.length, 13);
  assert.equal(shown[12]!.id, "z");
});

test("where a ship can refuel: worlds under how, lit by full or some, and those not known apart from those that can't", () => {
  const r = (body: string, answer: "yes" | "some" | "unknown" | "no", words: string): WorldResources => ({ ...w(body, 1), refuel: { answer, words, most_kg: 0, full_kg: 1 } });
  const all = [r("a", "yes", "ice"), r("b", "some", "air"), r("c", "yes", "ice"), r("d", "no", "needs a scoop"), r("e", "no", "no water"), r("f", "no", "needs a scoop"), r("g", "unknown", "nothing says")];
  assert.deepEqual(refuelWords(all).map((x) => [x.how, x.worlds.map((y) => y.body)]), [["ice", ["a", "c"]], ["air", ["b"]]]);
  assert.equal(refuelWhyNot(all), "needs a scoop");
  const m = litRefuel(all, "Long Haul");
  assert.equal(m.title, "Where Long Haul can refuel");
  assert.deepEqual(m.key.map((k) => [k.label, k.count]), [["Full tanks", 2], ["Some fuel", 1], ["Not known", 1]]);
  assert.deepEqual([...m.marks.keys()], ["a", "c", "b"]);
});

test("the places to fill up at come nearest first: round the planet it is at, then by the gap between paths, full tanks before some", () => {
  const r = (body: string, answer: "yes" | "some" | "no"): WorldResources => ({ ...w(body, 1), refuel: { answer, words: "ice", most_kg: 0, full_kg: 1 } });
  const s = (address: string, parent: string | undefined, a_au: number) => ({ address, kind: "planet", label: address, parent, orbit: { a_au, phase_deg: 0 } });
  const scene = { subjects: [s("sun", undefined, 0), s("mars", "sun", 1.5), s("ceres", "sun", 2.8), s("jupiter", "sun", 5.2), s("europa", "jupiter", 0.0045), s("ganymede", "jupiter", 0.0072), s("callisto", "jupiter", 0.0126), s("titan", "saturn", 0.008), s("saturn", "sun", 9.5)] };
  const all = [r("titan", "yes"), r("callisto", "yes"), r("mars", "some"), r("ceres", "yes"), r("europa", "yes"), r("ganymede", "no")];
  const order = (ship: { with?: string; r_m: number[] }) => refuelNearest(scene, all, ship).map((x) => x.body);
  assert.deepEqual(order({ with: "ganymede", r_m: [0, 0, 0] }), ["europa", "callisto", "ceres", "titan", "mars"]);
  assert.deepEqual(order({ r_m: [3 * 1.495978707e11, 0, 0] }), ["ceres", "europa", "callisto", "titan", "mars"]);
});
