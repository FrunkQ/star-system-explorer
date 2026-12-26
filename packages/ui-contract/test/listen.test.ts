// FH13: a clip as a world's own air carries it. The airs are the kernel's own answers (the area golden `sound`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultListen, listenPath, listenWords, makerOf, readListen, readListenAirs, WALL, type SoundAir } from "../src/index.ts";
import { CLIP_MOST_S, CLIP_RATE, MADE_CLIPS, madeClip, ownClip } from "../../sound/src/listen-clips.ts";
import { CHART_HZ, loudnessByPitch, makeListen } from "../../sound/src/listen-worker.ts";

const airs = new Map<string, SoundAir>();
for (const line of readFileSync(new URL("../../../tests/golden/areas/sound.jsonl", import.meta.url), "utf8").trim().split("\n")) {
  const r = JSON.parse(line);
  if (r.data?.air) airs.set(r.world, r.data.air);
}
const at = (world: string) => ({ home: airs.get("Earth")!, here: airs.get(world) ?? assert.fail(world) });
const through = (world: string, clip: string, m: number, heard: "suit" | "ear" | "hull" = "ear") => {
  const c = madeClip(clip);
  return makeListen({ samples: c.samples, rate: CLIP_RATE, path: listenPath(at(world), c.source, heard, m)!, even: false });
};
const loudest = (db: number[]) => CHART_HZ[db.indexOf(Math.max(...db))]!;

test("every built-in clip can be heard, is not cut, and is the same each time it is made", () => {
  for (const { id } of MADE_CLIPS) {
    const x = madeClip(id).samples;
    const top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(Math.abs(top - 0.7) < 1e-6, `${id}: ${top}`);
    assert.ok(x.length < CLIP_RATE * 6, id);
    assert.ok(Math.abs(x[x.length - 1]!) < 0.02, `${id} ends without a click`);
  }
});

test("close by in the air it was recorded in, a clip is left as it was", () => {
  const m = through("Earth", "flute", 1);
  const x = madeClip("flute").samples;
  assert.ok(m.samples.every((v, i) => Math.abs(v - (x[i] ?? 0)) < 1e-5));
  assert.deepEqual(m.clip_db.map(Math.round), m.here_db.map(Math.round));
  assert.deepEqual(listenWords(at("Earth"), "pipe", "ear", 1).says, ["Just as it was recorded."]);
});

test("a flute's note follows the air's speed; a string and a spanner keep theirs", () => {
  const was = loudest(madeClipDb("flute"));
  assert.ok(loudest(through("Jupiter", "flute", 1).here_db) > was * 1.8, "up in light gas");
  assert.ok(loudest(through("Titan", "flute", 1).here_db) < was * 0.7, "down in cold gas");
  for (const id of ["strings", "spanner"]) assert.equal(loudest(through("Jupiter", id, 1).here_db), loudest(madeClipDb(id)), id);
});
const madeClipDb = (id: string) => loudnessByPitch(madeClip(id).samples, CLIP_RATE);

test("a suit keeps a voice in its own air; a bare one breathes this air; a flute is always full of it", () => {
  assert.equal(makerOf("voice", "suit"), "speaker");
  assert.equal(makerOf("voice", "hull"), "speaker");
  assert.equal(makerOf("voice", "ear"), "voice");
  assert.equal(makerOf("pipe", "suit"), "pipe");
  assert.equal(makerOf("thing", "ear"), "speaker");
});

test("a hull's wall keeps out the high notes, and what comes in low is its share", () => {
  const out = listenPath(at("Earth"), "thing", "suit", 10)!;
  const inside = listenPath(at("Earth"), "thing", "hull", 10)!;
  assert.ok(Math.abs(inside.bands[0]!.left / out.bands[0]!.left - WALL.share) < 1e-3);
  // The wall's share is said as the wall's, never as the air's.
  const says = listenWords(at("Earth"), "thing", "hull", 10).says.join(" ");
  assert.match(says, /hull's wall/);
  assert.doesNotMatch(says, /the air takes/);
  const hi = out.bands.findIndex((b) => b.hz >= 7999);
  assert.ok(inside.bands[hi]!.left / out.bands[hi]!.left < 0.05);
});

test("Mars swallows a clap within metres, says so, and says when it is late", () => {
  const far = through("Mars", "claps", 100);
  assert.ok(far.raised_db > 45, `${far.raised_db} dB short`);
  const w = listenWords(at("Mars"), "thing", "ear", 100);
  assert.match(w.air, /a shout carries/);
  assert.match(w.says.join(" "), /high notes/);
  assert.match(w.says.join(" "), /It arrives 0\.\d+ seconds after/);
});

test("no air is silence, said in words", async () => {
  const reads = { weather: async (a: { world?: string }) => ({ ok: true as const, data: (a.world ? { air: airs.get(a.world) } : { silent: true }) as never }) };
  const r = await readListenAirs(reads, { system: "s", body: "moon", lat: 0, lon: 0, day: 1 });
  assert.ok(r.ok && r.airs.here === null);
  assert.equal(listenPath(r.airs, "voice", "ear", 1), null);
  assert.match(listenWords(r.airs, "voice", "ear", 1).air, /^Silence\. There is no air/);
});

test("the user's own clip: channels joined, the first seconds only, silence refused", () => {
  const long = new Float32Array(CLIP_RATE * 40).fill(0.1);
  const c = ownClip("mine.wav", [long, long.map((v) => v * 3)])!;
  assert.equal(c.samples.length, CLIP_RATE * CLIP_MOST_S);
  assert.equal(c.source, "voice");
  assert.ok(Math.abs(c.samples[0]! - 0.7) < 1e-6);
  assert.equal(ownClip("quiet", [new Float32Array(1000)]), null);
  assert.equal(ownClip("none", []), null);
});

test("settings come back as they were, and anything unknown is the default", () => {
  const ids = MADE_CLIPS.map((c) => c.id);
  const s = { ...defaultListen(), open: true, clip: "claps", heard: "hull" as const, distance_m: 30, even: false };
  assert.deepEqual(readListen(JSON.stringify(s), ids), s);
  assert.deepEqual(readListen('{"clip":"own","heard":"dog","distance_m":-4}', ids), defaultListen());
  assert.deepEqual(readListen("not json", ids), defaultListen());
  assert.deepEqual(readListen(null, ids), defaultListen());
});
