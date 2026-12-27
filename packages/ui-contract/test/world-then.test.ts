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
const giant = { age_myr: 12000, phase: "red giant", radius_sun: 100, teff_k: 3200, mass_sun: 0.9, luminosity_sun: 944 };
/** What the kernel says of its light, warmth and air then. */
const lit = { starlight: 604, t_surface_k: 1410, pressure_bar: 0.2 };

test("today is no date, and a star that is not this world's is not its star", () => {
  assert.equal(worldAtDate(scene(undefined), W, W, undefined, now), null);
  assert.equal(worldAtDate(scene(giant), W, W, "sys:s/star:b", now), null);
});

test("a giant fills the sky, and its light, the warmth and the air are the kernel's", () => {
  const w = worldAtDate(scene(giant, { [W]: lit }, 1.25), W, W, "sys:s/star:a", now)!;
  assert.deepEqual([w.starlight, w.t_surface_k, w.pressure_bar, w.host_lsun], [604, 1410, 0.2, 944]);
  // A world the look ahead says nothing of is shown as it is today, not guessed.
  assert.equal(worldAtDate(scene(giant, {}, 1.25), W, W, "sys:s/star:a", now), null);
  // 100 solar radii at 1.25 au: 0.465 au over 1.25 au.
  assert.ok(Math.abs(w.sun_radius - 0.372) < 0.001, `${w.sun_radius}`);
  assert.equal(w.sea_left, 1);
  // A world the star has reached stands no deeper than its surface.
  assert.ok(worldAtDate(scene({ ...giant, radius_sun: 400 }, { [W]: lit }), W, W, undefined, now)!.sun_radius < 1);
});

test("without accounts the seas are there before their date and gone after it, a moon's with its planet's", () => {
  const w = worldAtDate(scene(giant, { "sys:s/body:p": { seas_lost_myr: 4600 }, [W]: lit }, 1), W, "sys:s/body:p", undefined, now)!;
  assert.deepEqual([w.sea_left, w.air_left, w.steam_pa], [0, 1, 0]);
  assert.equal(w.seas_lost_myr, 4600);
  assert.equal(worldAtDate(scene(giant, { [W]: { gone: "swallowed" } }), W, W, undefined, now)!.gone, "swallowed");
});

test("what a world still holds is its accounts', and the page says where it has got to", () => {
  const names = { world: "Ixora", star: "Varrow" };
  const said = (fate: object, k = 500, burning = false) => {
    const w = worldAtDate(scene(giant, { [W]: { ...lit, ...fate } }), W, W, undefined, now)!;
    return dateWords(w, names, k, burning).join(" ");
  };
  const boiling = said({ seas_lost_myr: 4600, sea_left: 0.7, air_left: 1, steam_pa: 5e6 });
  assert.match(boiling, /boiling away: 70% of it is left/);
  assert.match(boiling, /steam overhead weighs/);
  assert.doesNotMatch(boiling, /of today's air/);
  assert.match(said({ seas_lost_myr: 4600, sea_left: 0.999, air_left: 1, steam_pa: 2e4 }, 340, true), /what is left of it burns/);
  const bare = said({ seas_lost_myr: 4600, seas_dry_myr: 4604, steam_lost_myr: 6500, sea_left: 0, air_left: 0.4, steam_pa: 0 });
  assert.match(bare, /last of the sea boiled away at 4\.604 Gyr/);
  assert.match(bare, /steam was lost to space at 6\.5/);
  assert.match(bare, /40% of today's air is left/);
  assert.match(said({ sea_left: 0, air_left: 0, steam_pa: 0, air_lost_myr: 10204 }), /last of the air went at 10\.2/);
});

test("the ground is laid again only when it could differ", () => {
  const at = (w: object) => growsKey({ starlight: 1, sea_left: 1, air_left: 1, steam_pa: 0, ...w });
  // Somebody on a shore sees a sea fall by a few centimetres: a ten-thousandth of it is a new ground.
  assert.notEqual(at({ sea_left: 0.9999 }), at({ sea_left: 0.9998 }));
  assert.equal(growsKey(null), "");
  assert.equal(at({ starlight: 1.003 }), "", "a hair more light is today");
  assert.equal(at({ starlight: 5, sea_left: 0 }), "dry");
  assert.equal(at({ starlight: 900, sea_left: 0, air_left: 0.2 }), "dry", "with no sea nothing grows, whatever else changes");
  assert.notEqual(at({ sea_left: 0.0001 }), "dry", "a last pool is still a sea");
  assert.equal(growsUnder(""), null);
  assert.deepEqual(growsUnder("dry"), { starlight: 1, sea_left: 0, air_left: 1, steam_pa: 0 });
  const back = growsUnder(at({ starlight: 1.31, sea_left: 0.8512, air_left: 0.9, steam_pa: 123456 }))!;
  assert.ok(Math.abs(back.starlight / 1.31 - 1) < 0.011, JSON.stringify(back));
  assert.deepEqual([back.sea_left, back.air_left, back.steam_pa], [0.8512, 0.9, 120000]);
});
