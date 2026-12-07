// `?spaceflight=` loads a pack folder by a link (Roll call). Security review 7 Dec 2026, item 3.9: a link must never
// load a pack from another host, so only a folder on the page's own site is read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spaceflightFolder } from "../../packages/shell/src/rollcall/feed.ts";

const base = "https://v4.starsystemx.com/";

test("a spaceflight folder on this site is read", () => {
  assert.equal(spaceflightFolder("/sol-today/", base), "https://v4.starsystemx.com/sol-today/");
  assert.equal(spaceflightFolder("packs/sol-today", base), "https://v4.starsystemx.com/packs/sol-today/");
  assert.equal(spaceflightFolder("https://v4.starsystemx.com/x/", base), "https://v4.starsystemx.com/x/");
});

test("a spaceflight folder on any other host or scheme is refused", () => {
  for (const raw of ["https://evil.example/", "//evil.example/pack/", "http://v4.starsystemx.com/x/", "javascript:alert(1)", "data:application/json,{}"]) {
    assert.equal(spaceflightFolder(raw, base), null, raw);
  }
  assert.equal(spaceflightFolder(null, base), null);
});
