// PC9: a postcard picture carries its postcard inside the PNG, and dropping it back reopens the view.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { makeBookmark, type Whereabouts } from "../src/bookmark.ts";
import { poseOfGlobe } from "../src/pose.ts";
import { POSTCARD_PNG_KEY, envelope, fixDate, makeMessage, postcardHere, postcardOfPng, postcardPng, withMessage } from "../src/postcard.ts";
import { isPng, pngText, pngWithText } from "../src/png-text.ts";
import { sniffFile } from "../src/open-file.ts";

/** A real 2x2 RGB PNG built by hand, with node's own zlib and CRC (independent of the code under test). */
function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}
function tinyPng(extra: Buffer[] = []): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(2, 0);
  ihdr.writeUInt32BE(2, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.from([0, 255, 0, 0, 0, 255, 0, 0, 0, 0, 255, 9, 9, 9]);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), ...extra, chunk("IDAT", deflateSync(rows)), chunk("IEND", new Uint8Array())]));
}
/** Every chunk's type, each checked against its CRC with node's zlib. */
function walk(png: Uint8Array): string[] {
  const b = Buffer.from(png);
  const types: string[] = [];
  for (let at = 8; at < b.length; ) {
    const len = b.readUInt32BE(at);
    const type = b.toString("latin1", at + 4, at + 8);
    assert.equal(b.readUInt32BE(at + 8 + len), crc32(b.subarray(at + 4, at + 8 + len)) >>> 0, `${type} CRC`);
    types.push(type);
    at += 12 + len;
  }
  return types;
}

test("text goes into a PNG as an iTXt chunk before the end, every CRC right, the picture untouched", () => {
  const png = tinyPng();
  assert.ok(isPng(png) && !isPng(new TextEncoder().encode("{}")));
  const words = "Olympus Mons at dusk, 3 °C, ✓";
  const out = pngWithText(png, "sse.postcard", words);
  assert.deepEqual(walk(out), ["IHDR", "IDAT", "iTXt", "IEND"]);
  assert.equal(pngText(out, "sse.postcard"), words);
  assert.equal(pngText(out, "Title"), null);
  assert.equal(pngText(png, "sse.postcard"), null);
  // The image data is the same bytes: the picture itself is not touched.
  const idat = (p: Uint8Array) => {
    const b = Buffer.from(p);
    for (let at = 8; ; ) {
      const len = b.readUInt32BE(at);
      if (b.toString("latin1", at + 4, at + 8) === "IDAT") return inflateSync(b.subarray(at + 8, at + 8 + len));
      at += 12 + len;
    }
  };
  assert.deepEqual(idat(out), idat(png));
  // Saved again, the old words are replaced, never doubled.
  const again = pngWithText(out, "sse.postcard", "second");
  assert.deepEqual(walk(again), ["IHDR", "IDAT", "iTXt", "IEND"]);
  assert.equal(pngText(again, "sse.postcard"), "second");
});

test("a plain tEXt chunk reads too; a broken file or a bad keyword is refused, not guessed at", () => {
  const latin = Buffer.concat([Buffer.from("sse.postcard\0", "latin1"), Buffer.from("plain words", "latin1")]);
  assert.equal(pngText(tinyPng([chunk("tEXt", latin)]), "sse.postcard"), "plain words");
  const png = tinyPng();
  assert.throws(() => pngWithText(png.subarray(0, png.length - 6), "sse.postcard", "x"), /not a whole PNG/);
  assert.throws(() => pngWithText(new TextEncoder().encode("hello"), "sse.postcard", "x"), /not a whole PNG/);
  assert.throws(() => pngWithText(png, " spaced", "x"), /keyword/);
  assert.throws(() => pngWithText(png, "k".repeat(80), "x"), /keyword/);
  assert.equal(pngText(png.subarray(0, 20), "sse.postcard"), null);
});

const pose = poseOfGlobe("u:sol/mars", 30, 20, 3.39e6);
const at: Whereabouts = { scope: "u:sol", now_yr: 4.6e9, instrument: "sse.workspace.gm.body", scale: "world", view: { style: "true", seen: "free", band: "visible" }, selected: "u:sol/mars", pose };
const address = { how: "address" as const, root: "u:sol", packs: [{ id: "base-physics", version: "4.0.0" }], made_with: "4.0.0" };

test("a saved postcard picture carries the whole record and reads back as the same postcard, in a few kilobytes", () => {
  const p = postcardHere([], at, "Mars", "Globe", address, { credit: ["Alex"], caption: "Dusk over Tharsis." });
  const png = tinyPng();
  const out = postcardPng(png, p);
  const back = postcardOfPng(out);
  assert.ok(back?.ok);
  assert.deepEqual(back.postcard, p);
  assert.deepEqual(back.postcard.bookmark.pose, pose, "the exact camera comes back");
  assert.ok(out.length - png.length < 4096, `a few kilobytes (${out.length - png.length} bytes)`);
  // The picture is its own stamp and a message belongs to one sending: neither rides inside it.
  const stamped = withMessage({ ...p, stamp: "data:image/png;base64,iVBORw0KGgo=" }, makeMessage("Look!", "Alex"));
  const kept = postcardOfPng(postcardPng(png, stamped));
  assert.ok(kept?.ok);
  assert.equal(kept.postcard.stamp, undefined);
  assert.equal(kept.postcard.message, undefined);
  assert.equal(JSON.parse(pngText(postcardPng(png, stamped), POSTCARD_PNG_KEY)!).stamp, undefined);
});

test("a campaign's own postcard picture keeps its record too, and any other picture carries none", () => {
  const b = fixDate(makeBookmark([], at, "Mars", "Globe"), at.now_yr);
  const here = envelope(b, { how: "here" }, { id: b.id, name: b.name });
  const back = postcardOfPng(postcardPng(tinyPng(), here));
  assert.ok(back?.ok);
  assert.equal(back.postcard.world.how, "here");
  assert.equal(back.postcard.id, b.id);
  assert.equal(postcardOfPng(tinyPng()), null);
  assert.equal(postcardOfPng(new TextEncoder().encode("{}")), null);
  const junk = postcardOfPng(pngWithText(tinyPng(), POSTCARD_PNG_KEY, '{"schema":"sse.postcard/9"}'));
  assert.ok(junk && !junk.ok);
});

test("the Open door names a postcard picture by what is inside it", () => {
  const p = postcardHere([], at, "Mars", "Globe", address);
  const card = postcardPng(tinyPng(), p);
  const s = sniffFile("Mars.png", new TextDecoder().decode(card), card);
  assert.equal(s.kind, "v4-postcard");
  assert.match(s.what, /postcard picture: Mars/);
  assert.deepEqual(s.doc, p);
  const plain = sniffFile("holiday.png", null, tinyPng());
  assert.equal(plain.kind, "unknown");
  assert.match(plain.what, /not one saved from an SSE4 postcard/);
  const bad = sniffFile("odd.png", null, pngWithText(tinyPng(), POSTCARD_PNG_KEY, "{}"));
  assert.equal(bad.kind, "unknown");
  assert.match(bad.what, /saved from a postcard, but/);
});
