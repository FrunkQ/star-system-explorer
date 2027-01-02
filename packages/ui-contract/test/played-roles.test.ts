// One screen playing several roles, and the ready-made ones (CN2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { addSeat, alsoPlays, asPlayed, checkSeats, defaultPlan, removeSeat, updateSeat, type SeatPlan } from "../src/seats.ts";
import { EVERY_ROLE, photoFor, type ShownPlace } from "../src/seat.ts";
import { joinAudiences, membersOf } from "../src/access.ts";
import { READY_ROLES, readyMade, readyTag } from "../src/ready-roles.ts";
import { SHIPPED_LAYOUTS } from "../src/layouts.ts";
import type { TagsRead } from "../src/tags.ts";

const at = (p: SeatPlan, id: string) => p.seats.find((s) => s.id === id)!;
const plan = (): SeatPlan => {
  let p = defaultPlan();
  for (const o of [
    { label: "Pilot", roles: ["fly"] },
    { label: "Sensors", roles: ["scan"], names: true, autoNames: ["u:k"], withTable: true },
    { label: "Spies", sealed: true },
  ])
    p = addSeat(p, o, (b) => b);
  return p;
};

test("a role that plays another knows and may do what either does, and each stays its own", () => {
  const p = updateSeat(plan(), "pilot", { plays: ["sensors"] });
  assert.deepEqual(checkSeats(p), []);
  const s = asPlayed(p, at(p, "pilot"));
  assert.deepEqual(membersOf(s.audience), ["everyone", "pilot", "sensors"]);
  assert.deepEqual(s.roles, ["fly", "scan"]);
  assert.deepEqual(s.may_send, ["set_value"]);
  assert.equal(s.auto_approve?.length, 1);
  assert.equal(at(p, "pilot").audience, "pilot", "the plan keeps its own");
  assert.equal(asPlayed(p, at(p, "sensors")).audience, "everyone+sensors", "one of the crew knows what the table does");
  assert.equal(asPlayed(p, at(p, "spies")), at(p, "spies"));
});

test("a game for one: the table plays every role, those made later too, never a sealed one or another GM's", () => {
  let p = updateSeat(plan(), "table", { plays: EVERY_ROLE });
  p = addSeat(p, { label: "Gunner" }, (b) => b);
  p = updateSeat(addSeat(p, { label: "Co-GM" }, (b) => b), "co-gm", { fullControl: true });
  assert.deepEqual(alsoPlays(p, at(p, "table")).map((s) => s.id), ["pilot", "sensors", "gunner"]);
  assert.ok(!membersOf(asPlayed(p, at(p, "table")).audience).includes("gm"));
  assert.equal(at(updateSeat(p, "table", { plays: null }), "table").plays, undefined);
});

test("a role that goes is played by nobody, and a seat that plays one not there is refused", () => {
  const p = updateSeat(plan(), "pilot", { plays: ["sensors"] });
  assert.equal(at(removeSeat(p, "sensors"), "pilot").plays, undefined);
  assert.equal(checkSeats({ ...p, seats: p.seats.filter((s) => s.id !== "sensors") }).length, 1);
  assert.equal(at(updateSeat(plan(), "spies", { plays: ["pilot"] }), "spies").plays, undefined, "a sealed role plays only itself");
});

test("joined audiences are in one order, each once; a photograph seen as one of them reaches the screen", () => {
  assert.equal(joinAudiences(["sensors", "everyone+pilot", "pilot"]), "everyone+pilot+sensors");
  const photo = { picture: "data:", audience: "sensors", taken: "21:43", what: "Cutaway" };
  const sent = { scope: "u:k", photo } as unknown as ShownPlace;
  assert.ok("photo" in photoFor(sent, "pilot+sensors"));
  assert.ok(!("photo" in photoFor(sent, "pilot+gunner")));
});

test("the ready-made roles name shipped layouts and the campaign's own tags", () => {
  const p = plan();
  for (const r of READY_ROLES) assert.ok(SHIPPED_LAYOUTS.some((l) => l.file === r.screen), r.label);
  assert.deepEqual(READY_ROLES.map((r) => readyMade(p, r)?.id), ["pilot", undefined, "sensors"], "known by its job, whatever it is called");
  const contact = READY_ROLES.find((r) => r.does === "scan")!;
  assert.equal(readyTag(null, contact), "contact");
  const tags = { things: {}, groups: [], tiers: [], tags: [{ id: "signs.contact-2", label: "contact", pack: "campaign" }] } as TagsRead;
  assert.equal(readyTag(tags, contact), "signs.contact-2");
});
