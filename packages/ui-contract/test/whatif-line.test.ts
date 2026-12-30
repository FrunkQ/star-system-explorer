import test from "node:test";
import assert from "node:assert/strict";
import { campaignOf, onWhatIf, type ViewSession } from "../src/index.ts";

class Fake {
  asked: unknown[][] = [];
  #secret = 1;
  universe = { root: "u:x" };
  note(name: string, a: unknown[]) {
    this.asked.push([name, ...a]);
    return this.#secret;
  }
  pictureKey(...a: unknown[]) { return this.note("pictureKey", a); }
  surfaceTiles(...a: unknown[]) { return this.note("surfaceTiles", a); }
  surveyClimate(...a: unknown[]) { return this.note("surveyClimate", a); }
  resolvedSystem(...a: unknown[]) { return this.note("resolvedSystem", a); }
  weather(...a: unknown[]) { return this.note("weather", a); }
  lifeView(...a: unknown[]) { return this.note("lifeView", a); }
  send(...a: unknown[]) { return this.note("send", a); }
  urgently(f: (s: Fake) => unknown) { return f(this); }
}

test("with a what-if open every world read asks for it, and nothing else does (ED17)", () => {
  const s = new Fake();
  const v = onWhatIf(s as unknown as ViewSession, "b1") as unknown as Fake;
  v.pictureKey("sys", "mars");
  v.surfaceTiles("sys", "mars", undefined, "summer");
  v.surveyClimate("sys", "mars");
  v.surveyClimate("sys", "mars", { places: 60 });
  v.resolvedSystem("sys");
  v.resolvedSystem("sys", undefined, "own");
  v.weather({ want: "systems", system: "sys", body: "mars" });
  v.lifeView({ fixture: "earth" });
  v.send({ kind: "set_value" });
  v.urgently((x) => x.pictureKey("sys", "io"));
  assert.deepEqual(s.asked, [
    ["pictureKey", "sys", "mars", "b1"],
    ["surfaceTiles", "sys", "mars", "b1", "summer"],
    ["surveyClimate", "sys", "mars", { branch: "b1" }],
    ["surveyClimate", "sys", "mars", { branch: "b1", places: 60 }],
    ["resolvedSystem", "sys", undefined, "b1"],
    ["resolvedSystem", "sys", undefined, "own"],
    ["weather", { branch: "b1", want: "systems", system: "sys", body: "mars" }],
    ["lifeView", { fixture: "earth" }],
    ["send", { kind: "set_value" }],
    ["pictureKey", "sys", "io", "b1"],
  ]);
  assert.equal(v.universe, s.universe);
});

test("the campaign's own session is handed back with no what-if open, and one what-if is one session", () => {
  const s = new Fake() as unknown as ViewSession;
  assert.equal(onWhatIf(s, undefined), s);
  assert.equal(onWhatIf(s, "a"), onWhatIf(s, "a"));
  assert.notEqual(onWhatIf(s, "a"), onWhatIf(s, "b"));
});

test("what leaves this machine is read from the campaign's own session (ED17)", () => {
  const s = new Fake();
  const v = onWhatIf(s as unknown as ViewSession, "b1");
  void (campaignOf(v) as unknown as Fake).resolvedSystem("sys");
  assert.deepEqual(s.asked, [["resolvedSystem", "sys"]]);
  assert.equal(campaignOf(s as unknown as ViewSession), s as unknown as ViewSession);
});
