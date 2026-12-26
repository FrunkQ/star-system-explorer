// GD1: a world under its star at a date ahead, for a view that stands on it. Read off Varrow's own look ahead: Ixora's
// light and star at each date agree with the snapshot, its seas are there before the kernel's date and gone after it,
// and today is no date at all.
import { test } from "node:test";
import assert from "node:assert/strict";
import { constant } from "../src/sheet.ts";
import { dateWords, growsKey, growsUnder, worldAtDate, type UnderStar } from "../src/world-then.ts";
import type { SystemScene } from "../src/scene.ts";

const AU = constant("au");
const now: UnderStar = { star_k: 5772, sun_radius: constant("R_sun") / AU, host_lsun: 1, orbit_m: AU };
const scene = (star: object | undefined, worlds_then?: SystemScene["worlds_then"], a_au = 1) =>
  ({ star_then: star && { address: "sys:s/star:a", ...star }, worlds_then, subjects: [{ address: "sys:s/body:w", orbit: { a_au } }] }) as unknown as SystemScene;
const W = "sys:s/body:w";
const giant = { age_myr: 12000, phase: "red giant", radius_sun: 100, teff_k: 3200, mass_sun: 0.9 };

test("today is no date, and a star that is not this world's is not its star", () => {
  assert.equal(worldAtDate(scene(undefined), W, W, undefined, now), null);
  assert.equal(worldAtDate(scene(giant), W, W, "sys:s/star:b", now), null);
});

test("a giant fills the sky, and its light is its size and heat over the distance", () => {
  const w = worldAtDate(scene(giant, {}, 1.25), W, W, "sys:s/star:a", now)!;
  const lum = 100 ** 2 * (3200 / constant("T_sun")) ** 4;
  assert.ok(Math.abs(w.starlight / (lum / 1.25 ** 2) - 1) < 1e-9, `${w.starlight}`);
  // 100 solar radii at 1.25 au: 0.465 au over 1.25 au.
  assert.ok(Math.abs(w.sun_radius - 0.372) < 0.001, `${w.sun_radius}`);
  assert.equal(w.sea_left, 1);
  // A world the star has reached stands no deeper than its surface.
  assert.ok(worldAtDate(scene({ ...giant, radius_sun: 400 }), W, W, undefined, now)!.sun_radius < 1);
});

test("the seas are there before their date and gone after it, a moon's with its planet's", () => {
  const w = worldAtDate(scene(giant, { "sys:s/body:p": { seas_lost_myr: 4600 } }, 1), W, "sys:s/body:p", undefined, now)!;
  assert.equal(w.sea_left, 0);
  assert.equal(w.seas_lost_myr, 4600);
  const said = dateWords(w, { world: "Ixora", star: "Varrow" }, 900).join(" ");
  assert.match(said, /4\.60? Gyr/);
  assert.match(said, /not worked out yet/);
  assert.equal(worldAtDate(scene(giant, { [W]: { gone: "swallowed" } }), W, W, undefined, now)!.gone, "swallowed");
});

test("what grows is asked again only when the answer could differ", () => {
  assert.equal(growsKey(null), "");
  assert.equal(growsKey({ starlight: 1.003, sea_left: 1 }), "", "a hair more light is today");
  assert.equal(growsKey({ starlight: 5, sea_left: 0 }), "dry");
  assert.equal(growsKey({ starlight: 900, sea_left: 0 }), "dry", "with no sea the light changes nothing");
  assert.equal(growsUnder(""), null);
  assert.deepEqual(growsUnder("dry"), { starlight: 1, sea_left: 0 });
  const back = growsUnder(growsKey({ starlight: 1.31, sea_left: 1 }))!;
  assert.ok(Math.abs(back.starlight / 1.31 - 1) < 0.011 && back.sea_left === 1, JSON.stringify(back));
});
