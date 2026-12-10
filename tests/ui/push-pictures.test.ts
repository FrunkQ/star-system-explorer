// Listing pictures and the card's counts (Alex, 9 Dec 2026 13:15 to 16:04, "one system across everywhere"): the
// store's limits, the list that rides with a push (the cover first and marked, its look and screen kept, nothing over
// the limits, nothing dropped silently), and what a pack or campaign holds, and the sketch the store's diagram draws.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PICTURE_LIMITS, base64Bytes, campaignHolds, campaignSketch, fitSize, lookOfView, packHolds, packFile, picturesForPush, sendPush, type PictureChoice } from "../../packages/ui-contract/src/index.ts";

const pic = (id: string, bytes = 100, mime: PictureChoice["picture"]["mime"] = "image/webp"): PictureChoice => ({ id, title: id, picture: { base64: "A".repeat(Math.ceil((bytes * 4) / 3)), mime } });

test("a picture shrinks to the store's size, keeping its shape, and never grows", () => {
  assert.deepEqual(fitSize(4000, 3000), { width: 1200, height: 900 });
  assert.deepEqual(fitSize(1000, 4000), { width: 400, height: 1600 });
  assert.deepEqual(fitSize(300, 200), { width: 300, height: 200 });
  assert.equal(base64Bytes("QUJD"), 3);
  assert.equal(base64Bytes("QUI="), 2);
});

test("a postcard's look is its view style: Wireframe is the vector screen, the rest real", () => {
  assert.equal(lookOfView("wireframe"), "vector");
  assert.equal(lookOfView("true"), "real");
  assert.equal(lookOfView(undefined), "real");
});

test("the cover goes first and marked; the rest keep their order and their look and screen", () => {
  const a = { ...pic("postcard:a"), picture: { ...pic("postcard:a").picture, look: "vector" as const, screen: "green" as const } };
  const r = picturesForPush([a, pic("photo-1"), pic("photo-2")], ["postcard:a", "photo-1", "photo-2"], "photo-2");
  assert.deepEqual(r.pictures.map((p) => [p.cover ?? false, p.look ?? null, p.screen ?? null]), [[true, null, null], [false, "vector", "green"], [false, null, null]]);
  assert.deepEqual(r.left, []);
  const none = picturesForPush([pic("photo-1")], ["photo-1"], null);
  assert.equal(none.pictures[0]!.cover, undefined, "no cover chosen: the store's diagram card is the cover");
});

test("nothing over the store's limits is sent, and each one left out is said", () => {
  const many = Array.from({ length: PICTURE_LIMITS.count + 2 }, (_, i) => pic(`p${i}`));
  const r = picturesForPush(many, many.map((m) => m.id), "p0");
  assert.equal(r.pictures.length, PICTURE_LIMITS.count);
  assert.equal(r.left.length, 2);
  const big = picturesForPush([pic("big", PICTURE_LIMITS.bytes + 10), pic("gif", 10, "image/gif" as never)], ["big", "gif"], null);
  assert.equal(big.pictures.length, 0);
  assert.match(big.left.join(" "), /512 KB/);
  assert.match(big.left.join(" "), /WebP, JPEG or PNG/);
});

test("a pack says what it holds in the store's things, plumbing left out", () => {
  const pack = { format: "sse.pack/2", id: "alex.yard", version: "0.1.0", kind: ["universe"], provides: { other: { designs: [{ id: "a" }, { id: "b" }], palette: { parts: [{ id: "p" }], eras: [{ id: "e" }] }, credits: [{}], memorials: [{}], calendar: {} } } };
  assert.deepEqual(packHolds(pack), { designs: 2, parts: 1, eras: 1, calendars: 1 });
  assert.deepEqual(packFile(pack).file.holds, { designs: 2, parts: 1, eras: 1, calendars: 1 }, "the pack's file carries it");
});

test("a campaign holds its system's bodies by kind, and its sketch draws the real orbits", () => {
  const subjects = [
    { address: "s", kind: "star", label: "Kestrel" },
    { address: "s/b", kind: "star", label: "Kestrel B", parent: "s", orbit: { a_au: 40 } },
    { address: "s/1", kind: "planet", label: "Ash", parent: "s", orbit: { a_au: 0.8 } },
    { address: "s/1/m", kind: "moon", label: "Cinder", parent: "s/1", orbit: { a_au: 0.002 } },
    { address: "s/belt", kind: "belt", label: "The Drift", parent: "s", band_au: [2, 3] as [number, number] },
  ];
  assert.deepEqual(campaignHolds(subjects, { designs: 3, postcards: 2 }), { stars: 2, planets: 1, moons: 1, belts: 1, star_systems: 1, designs: 3, postcards: 2 });
  assert.deepEqual(campaignSketch(subjects), {
    star: { name: "Kestrel", kind: "star" },
    companions: [{ name: "Kestrel B", kind: "star" }],
    bodies: [
      { name: "Ash", kind: "planet", a_au: 0.8 },
      { name: "Cinder", kind: "moon", a_au: 0.002, parent: "Ash" },
      { name: "The Drift", kind: "belt", a_au: 2.5 },
    ],
  });
});

test("pictures ride beside the files in the push body, and the card's screen in the listing", async () => {
  let body: Record<string, unknown> = {};
  const get = (async (_u: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), new Response(JSON.stringify({ ok: true, push: { id: "p", expiresAt: "x", state: "staged" }, items: [], problems: [] }), { status: 200 }))) as typeof fetch;
  await sendPush("t", [{ name: "a.json", base64: "e30=" }], { screen: "amber" }, { get, pictures: [{ base64: "QUJD", mime: "image/webp", cover: true, look: "real" }] });
  assert.deepEqual(body.pictures, [{ base64: "QUJD", mime: "image/webp", cover: true, look: "real" }]);
  assert.equal((body.listing as { screen?: string }).screen, "amber");
  await sendPush("t", [{ name: "a.json", base64: "e30=" }], {}, { get });
  assert.equal("pictures" in body, false);
});
