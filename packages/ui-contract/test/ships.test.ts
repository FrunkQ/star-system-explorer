// Ships on the chart (TV5): the pure steps the chart takes on the kernel's `ships_at` and `flight_track`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { logsAlive, shipsFrom, splitAtNow, trackCovers, tracksWanted, type ShipNow, type Track } from "../src/ships.ts";

const run = (from_s: number, to_s: number, recorded = true) => ({
  from_s,
  to_s,
  pen: "pencil" as const,
  recorded,
  mark: "planned",
  words: "to Mars",
  points: [0, 1, 2, 3, 4].map((i) => ({ t_s: from_s + ((to_s - from_s) * i) / 4, r_m: [i * 10, 0, 0] as [number, number, number] })),
});
const track = (runs: Track["runs"]): Track => ({ construct: "c", name: "C", from_s: runs[0]!.from_s, to_s: runs[runs.length - 1]!.to_s, runs, marks: [], ticks: [], tick_s: 1, notes: [] });

test("a track splits at the date: ink behind, pencil ahead, meeting at the cut", () => {
  const out = splitAtNow(track([run(0, 100)]), 30);
  assert.deepEqual(out.map((r) => r.pen), ["ink", "pencil"]);
  const cut = out[0]!.points.at(-1)!;
  assert.deepEqual(cut, out[1]!.points[0]);
  assert.equal(cut[0], 12); // 30 s of 100 lies 1.2 samples in, each 10 m apart.
  // Before and after the run, whole in one pen.
  assert.deepEqual(splitAtNow(track([run(0, 100)]), -5).map((r) => r.pen), ["pencil"]);
  assert.deepEqual(splitAtNow(track([run(0, 100)]), 100).map((r) => r.pen), ["ink"]);
});

test("a stretch the log does not record is never cut, and keeps its own pen", () => {
  const out = splitAtNow(track([run(0, 100, false)]), 50);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.recorded, false);
  assert.equal(out[0]!.pen, "pencil");
});

test("a track asked for once covers its voyage only", () => {
  const t = track([run(10, 100)]);
  assert.ok(trackCovers(t, 10) && trackCovers(t, 100));
  assert.ok(!trackCovers(t, 101) && !trackCovers(t, 9) && !trackCovers(undefined, 50));
});

test("a carrier is called by its name in a craft's words, whatever holds it now", () => {
  const row = (construct: string, name: string, words: string) => ({ construct, name, words, source: "record", kind: "mounted", r_m: [1, 0, 0] });
  const [a, b] = ["u:k/sys:t/ship:@x-1", "u:k/sys:t/ship:@x-1-1"];
  const r = shipsFrom({ at_s: 0, ships: [row(a, "Blip-A", `held clear outside ${b}`), row(b, "Hail Mary", "in orbit")] } as never);
  assert.equal(r.ships[0]!.words, "held clear outside Hail Mary");
});

const ship = (construct: string, source: string, kind = "course"): ShipNow => ({ construct, name: construct, source, kind, r_m: [1, 0, 0], words: "" });

test("own ships always get a track; a pack's craft only while few, or the one followed", () => {
  const few = [ship("own", "record", "landed"), ship("v2", "history"), ship("iss", "history", "docked")];
  assert.deepEqual(tracksWanted(few, null), ["own", "v2"]);
  const many = [ship("own", "record"), ...Array.from({ length: 20 }, (_, i) => ship(`p${i}`, "history"))];
  assert.deepEqual(tracksWanted(many, null), ["own"]);
  assert.deepEqual(tracksWanted(many, "p7"), ["own", "p7"]);
  // A followed ship not in the system draws nothing.
  assert.deepEqual(tracksWanted(many, "elsewhere"), ["own"]);
});

test("the logs read are those flying round the date, open ends counting as for ever", () => {
  const rows = [
    { construct: "a", path: "a.json", from_s: 0, to_s: 10 },
    { construct: "b", path: "b.json", from_s: 50, to_s: null },
    { construct: "c", path: "c.json", from_s: null, to_s: 30 },
  ];
  assert.deepEqual(logsAlive(rows, 40, 0).map((r) => r.construct), []);
  assert.deepEqual(logsAlive(rows, 40, 15).map((r) => r.construct), ["b", "c"]);
  assert.deepEqual(logsAlive(rows, 5, 0).map((r) => r.construct), ["a", "c"]);
});

test("a ships_at reply is read defensively: a ship with no place is dropped", () => {
  const s = shipsFrom({ at_s: 5, ships: [{ construct: "x", r_m: [1, 2, 3] }, { construct: "y", r_m: [1, null, 3] }, { construct: "z" }] } as never);
  assert.deepEqual(s.ships.map((x) => x.construct), ["x"]);
  assert.deepEqual([s.elsewhere, s.gathered, s.notes, s.held_elsewhere], [[], [], [], 0]);
});
