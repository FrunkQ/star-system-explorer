// Listing pictures (Alex, 9 Dec 2026 13:15): what cover a pick gets, the store's limits, and the list that rides
// with a push (the cover first and marked, the drawn one marked auto, nothing over the limits, nothing dropped silently).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PICTURE_LIMITS, base64Bytes, builtDesigns, coverStyle, fitSize, picturesForPush, sendPush, symbolFor, type PictureChoice } from "../../packages/ui-contract/src/index.ts";

const pic = (id: string, bytes = 100, mime: PictureChoice["picture"]["mime"] = "image/webp"): PictureChoice => ({ id, title: id, picture: { base64: "A".repeat(Math.ceil((bytes * 4) / 3)), mime } });

test("a campaign's cover is the view; a pack with built ships draws them; the rest get their kind's symbol", () => {
  assert.deepEqual(coverStyle(true, null), { style: "view" });
  const ships = { provides: { other: { designs: [{ id: "a.one", made: { build: { format: "sse.build/1", parts: [] } } }, { id: "a.stated", made: { stated: {} } }] } } };
  assert.deepEqual(builtDesigns(ships), ["a.one"]);
  assert.deepEqual(coverStyle(false, ships), { style: "ships", designs: ["a.one"] });
  assert.equal(symbolFor({ kind: ["physics"] }), "physics");
  assert.equal(symbolFor({ kind: "game-system" }), "rules");
  assert.equal(symbolFor({ kind: ["universe"], provides: { other: { palette: { parts: [] } } } }), "parts");
  assert.equal(symbolFor({ kind: ["universe"], provides: { other: {} } }), "pack");
});

test("a picture shrinks to the store's size, keeping its shape, and never grows", () => {
  assert.deepEqual(fitSize(4000, 3000), { width: 1200, height: 900 });
  assert.deepEqual(fitSize(1000, 4000), { width: 400, height: 1600 });
  assert.deepEqual(fitSize(300, 200), { width: 300, height: 200 });
  assert.equal(base64Bytes("QUJD"), 3);
  assert.equal(base64Bytes("QUI="), 2);
});

test("the cover goes first and marked; the drawn one is marked auto; the rest keep their order", () => {
  const r = picturesForPush([pic("auto"), pic("photo-1"), pic("photo-2")], ["auto", "photo-1", "photo-2"], "photo-2");
  assert.deepEqual(r.pictures.map((p) => [p.cover ?? false, p.auto ?? false]), [[true, false], [false, true], [false, false]]);
  assert.deepEqual(r.left, []);
  const none = picturesForPush([pic("auto")], ["auto"], null);
  assert.equal(none.pictures[0]!.cover, undefined, "no cover chosen: the store draws its card");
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

test("pictures ride beside the files in the push body", async () => {
  let body: Record<string, unknown> = {};
  const get = (async (_u: string, init: RequestInit) => ((body = JSON.parse(String(init.body))), new Response(JSON.stringify({ ok: true, push: { id: "p", expiresAt: "x", state: "staged" }, items: [], problems: [] }), { status: 200 }))) as typeof fetch;
  await sendPush("t", [{ name: "a.json", base64: "e30=" }], {}, { get, pictures: [{ base64: "QUJD", mime: "image/webp", cover: true, auto: true }] });
  assert.deepEqual(body.pictures, [{ base64: "QUJD", mime: "image/webp", cover: true, auto: true }]);
  await sendPush("t", [{ name: "a.json", base64: "e30=" }], {}, { get });
  assert.equal("pictures" in body, false);
});
