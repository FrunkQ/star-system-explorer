import { test } from "node:test";
import assert from "node:assert/strict";
import { frontView } from "../src/postcard.ts";

test("frontView: a True card keeps its own lens, and a lens passed in draws it under another without changing the card", () => {
  const card = { style: "true" as const, seen: "free" as const, lens: "eye" };
  assert.equal(frontView(card).lens, "eye");
  assert.equal(frontView(card, { lens: "infrared" }).lens, "infrared");
  assert.equal(card.lens, "eye");
});

test("frontView: a wireframe or chart card has no lens (wireframe and charts are illustrative)", () => {
  const card = { style: "3d" as const, seen: "free" as const, lens: "eye", band: "visible" } as never;
  const v = frontView(card);
  assert.equal(v.lens, undefined);
  assert.equal(v.band, undefined);
});

test("frontView: the pose's stops go on the view; none when 0; a card with no view is drawn in True", () => {
  assert.equal(frontView(undefined).style, "true");
  assert.equal(frontView(undefined, { ev: 1 }).ev, 1);
  assert.equal(frontView(undefined, { ev: 0 }).ev, undefined);
});
