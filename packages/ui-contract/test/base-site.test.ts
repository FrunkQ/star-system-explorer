// Where a base goes (BM1): the world's own points in the order a purpose likes, spread by the seed, off places already
// taken; then dry, level ground beside one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { baseOrders, findSite, sitesFor, type PointOfInterest, type ViewSession } from "../src/index.ts";

const at = (id: string, kind: string, lat_deg: number, lon_deg: number): PointOfInterest => ({ id, kind, name: null, lat_deg, lon_deg, size_m: 5000, notable: true, from: "register" }) as PointOfInterest;
const points = [at("a", "chasma", 10, 10), at("b", "plains", -20, 60), at("c", "climate", 0, 0), at("d", "ocean", 5, 5), at("e", "vallis", 30, -90), at("f", "plains", 40, 120)];

test("a purpose's own kinds come first, seas and climates never, and another seed picks another of them", () => {
  for (let seed = 1; seed < 20; seed++) {
    assert.ok(["a", "e"].includes(sitesFor(points, ["chasma", "vallis"], seed)[0]!.id));
    assert.ok(!sitesFor(points, ["any"], seed).some((p) => p.kind === "ocean"));
  }
  assert.equal(new Set(Array.from({ length: 20 }, (_, s) => sitesFor(points, ["plain"], s)[0]!.id)).size, 2);
  assert.ok(sitesFor(points, ["plain"], 1, [{ lat_deg: -20, lon_deg: 60 }]).findIndex((p) => p.id === "b") > 0);
});

const session = (site: (n: number) => object | null) => {
  let n = 0;
  return {
    asked: () => n,
    surfaceLandmarks: async () => ({ ok: true, landmarks: [{ id: "iau@1", kind: "vallis", original_name: "Long Valley", lat_deg: 12, lon_deg: 40, extent_km: 30, cause: "", remarkable: [] }], total: 1 }),
    planDescent: async () => ({ ok: true, plan: { site: site(n++) } }),
  } as unknown as ViewSession & { asked: () => number };
};
const world = { address: "u:t/sys:0/body:1", radius_m: 3e6, label: "Tarn" };
const flat = { ok: true, slope_deg: 1, local_slope_deg: 2, under_liquid: null };

test("it stops at the first good ground, passes over a slope and never stands in a sea", async () => {
  const easy = session(() => flat);
  const s = await findSite(easy, world, ["vallis"], 3);
  assert.equal(easy.asked(), 1);
  assert.match(s.words, /near Long Valley/);
  assert.ok(Math.hypot(s.spot.lat_deg - 12, s.spot.lon_deg - 40) > 0.1, "beside it, not in it");
  const third = session((n) => (n === 0 ? { ...flat, under_liquid: "water" } : n === 1 ? { ...flat, slope_deg: 25 } : flat));
  await findSite(third, world, ["vallis"], 3);
  assert.equal(third.asked(), 3);
  const sea = session(() => ({ ...flat, under_liquid: "water" }));
  const nowhere = await findSite(sea, world, ["vallis"], 3);
  assert.equal(nowhere.by, null);
  assert.equal(nowhere.words, "on Tarn");
});

test("a later pack's order for a template wins", () => {
  const pack = (people: number) => ({ id: "x", provides: { other: { base_orders: { orders: [{ id: "downport", purpose: "port", people }] } } } });
  assert.equal(baseOrders([pack(10), pack(20)]).get("downport")!.people, 20);
});
