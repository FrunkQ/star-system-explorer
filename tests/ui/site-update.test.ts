// What a page says when code it asks for later does not arrive (packages/shell/src/site-update.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { partMissing, whyMissing } from "../../packages/shell/src/site-update.ts";

test("each browser's words for code that did not arrive are known, and other errors are left alone", () => {
  for (const m of [
    "Failed to fetch dynamically imported module: https://v4.starsystemx.com/assets/builder-scene-BZvdvB7y.js",
    "error loading dynamically imported module: https://x/assets/gpu-12345678.js",
    "Importing a module script failed.",
    "Unable to preload CSS for /assets/a-12345678.css",
  ])
    assert.ok(partMissing(m), m);
  for (const m of ["Failed to fetch", "x is not a function"]) assert.ok(!partMissing(m), m);
});

test("the reason is read from the site: another build, no answer, or not known", async () => {
  const says = (f: () => Promise<Response>, own = "aaa") => whyMissing("https://x/", own, f as unknown as typeof fetch);
  assert.equal(await says(async () => Response.json({ commit: "bbb" })), "updated");
  assert.equal(await says(async () => Response.json({ commit: "aaa" })), "unknown", "same build: not an update");
  assert.equal(await says(async () => new Response("no", { status: 404 })), "unknown");
  assert.equal(await says(async () => new Response("<html>")), "unknown", "a page where the file should be");
  assert.equal(await says(async () => { throw new TypeError("Failed to fetch"); }), "unreachable");
});
