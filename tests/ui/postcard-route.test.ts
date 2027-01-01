// A flight that stays near one world, drawn on its postcard's front (packages/shell/src/postcards/route-near.ts and
// route-frame.ts), and a picture picked along a route (bookmark.ts): the pure parts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { craftModel } from "../../packages/renderer/src/assembly.ts";
import { cardsFrom, withPicture, withRouteFront, type Card } from "../../packages/ui-contract/src/index.ts";
import { ballSeen, frameRoute, type V3 } from "../../packages/shell/src/postcards/route-frame.ts";
import { homeOf, type LogPiece } from "../../packages/shell/src/postcards/route-near.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(`../../store-packs/${p}`, import.meta.url), "utf8"));
const homeOfLog = (id: string) => {
  const log = json(`sol-today/logs/${id}.json`) as { pieces: LogPiece[]; events: { at_s: number; type?: string }[] };
  const at = log.events.filter((e) => e.type !== "end_of_mission").map((e) => e.at_s);
  return homeOf(log.pieces, Math.min(...at), Math.max(...at));
};

test("a flight stays by the world its log keeps to, and one between worlds stays by none", () => {
  assert.equal(homeOfLog("apollo-11"), "/body:earth");
  assert.equal(homeOfLog("apollo-11-eagle"), "/body:earth/body:moon");
  for (const id of ["sts-1-columbia", "falcon-9-flight-20", "starship-flight-16", "jwst"]) assert.equal(homeOfLog(id), "/body:earth", id);
  for (const id of ["voyager-2", "cassini", "juno", "curiosity"]) assert.equal(homeOfLog(id), null, id);
});

test("a flight that leaves one world for another on the first of the dates began at the first", () => {
  const log = json("for-all-mankind/logs/fam-phoenix.json") as { pieces: (LogPiece & { state: { kind: string } })[] };
  const out = log.pieces.find((p) => p.state.kind === "course")!;
  assert.equal(homeOf(log.pieces, out.from_s, out.to_s!), null);
});

test("Webb's log carries it out to L2 in a month", () => {
  const log = json("sol-today/logs/jwst.json") as { pieces: { from_s: number; state: { around?: string; elements?: { a_m: number; e: number } } }[]; events: { at_s: number }[] };
  const near = log.pieces.filter((p) => p.state.elements && p.state.around?.endsWith("/body:earth"));
  assert.ok(near.length > 10);
  assert.equal(Math.round((log.events.at(-1)!.at_s - log.events[0]!.at_s) / 86400), 30);
});

test("a ball hides what is behind it and nothing before it", () => {
  const ball = ballSeen([10, 0, 0], [0, 0, 0], 1);
  assert.ok(ball.hides([-5, 0, 0]));
  assert.ok(!ball.hides([2, 0, 0]));
  assert.ok(!ball.hides([-5, 3, 0]));
  assert.ok(Math.abs(ball.sine - 0.1) < 1e-12);
});

test("a route round a world is seen from the world's day side, in front of it", () => {
  const ring: V3[] = Array.from({ length: 90 }, (_, i) => [Math.cos(i / 40) * 1.05, Math.sin(i / 40) * 1.05, 0]);
  for (const sun of [[1, 0, 0], [0, 1, 0], [0, -0.96, 0.28]] as V3[]) {
    const { camera } = frameRoute(ring, [], { width: 640, height: 640 }, { radius: 1, sun });
    assert.ok(camera.back[0] * sun[0] + camera.back[1] * sun[1] + camera.back[2] * sun[2] > 0.3, String(sun));
    for (const p of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]) {
      const at = camera.put(p);
      assert.ok(at.x > 0 && at.x < 640 && at.y > 0 && at.y < 640, "the whole world is in the picture");
    }
  }
});

test("a flight of a rocket is drawn as the rocket, with its fairing on", () => {
  const files = { "craft-designs.json": json("sol-today/craft-designs.json"), "rockets.json": json("spaceflight-parts/builds/rockets.json") };
  const pack = { provides: { other: { contents: files, files: { craft_designs: "craft-designs.json" }, builds: { rockets: "rockets.json", parts: "rockets.json" } } } };
  const m = craftModel([pack], "falcon-9-flight-20")!;
  assert.match(m.name, /Falcon 9/);
  assert.deepEqual(m.build.parts.slice(-2).map((p) => p.key), ["fairing-foot", "fairing"]);
});

const card = (id: string, more: Partial<Card> = {}): Card => ({ schema: "sse.bookmark/2", id, name: id, scope: "u:a/sys:sol", at_yr: 1, instrument: "sse.workspace.gm", selected: null, ...more });

test("a picture picked along a route becomes its card's front and where it opens; the route and the ride stay", () => {
  const route = { ship: "juno", from_s: 1, to_s: 9 };
  const mine = card("b1", { name: "Juno", route, travel: { along: true }, stamp: "data:image/png;base64,AA" });
  const here = card("b2", { at_s: 5, selected: "u:a/sys:sol/body:jupiter", route: { ship: "other" } });
  const { list, id } = withPicture([mine], mine, here);
  assert.equal(id, "b1");
  assert.deepEqual(list, [{ ...here, id: "b1", name: "Juno", route, travel: { along: true }, picked: true }]);
  assert.deepEqual(cardsFrom(JSON.parse(JSON.stringify(list))), list, "it is saved and read back");
  assert.equal(withRouteFront(list, "b1")[0]!.picked, undefined);
  // A pack's card is left as it is, and a new one kept.
  const other = withPicture([card("b7")], { ...mine, id: "juno" }, here);
  assert.equal(other.id, "b2");
  assert.equal(other.list.length, 2);
});
