// EX5: one Expanse ship made the way a user would make it, from idea to a pack another user loads (Alex, 9 Dec 2026:
// "build expanse stuff in the ship yard using the new api control layer... from idea to pushing a pack to the store to
// share. Wanna make sure a user can actually do that"). Each step goes through the door the app's own screens use
// (Session, the kernel's ops, the store's pack check). Where a step has no such door the test does the step by hand
// and says so with `noDoor(...)`; handover/packages/EX5-yard-end-to-end.md lists each one with its general fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { Session } from "../src/session.ts";
import { gmSeat } from "../src/seat.ts";
import { designIdOf } from "../src/ship-design.ts";
import { checkPack, listingOf, packFile } from "../src/pack-check.ts";
import { nodeKernel } from "./node-kernel.ts";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const base = ["base-physics", "base-time", "base-reference", "base-tech", "base-parts"].map((n) => JSON.parse(text(`packs/${n}/pack.json`)));

/** A store pack folder as the one file the store takes (scripts/pack.mjs does the same). */
function storePack(folder: string): { pack: Json; text: string } {
  const dir = fileURLToPath(new URL(folder, root));
  const readJson = (p: string) => {
    try {
      return JSON.parse(readFileSync(join(dir, p), "utf8")) as Json;
    } catch {
      return null;
    }
  };
  const walk = (d: string): string[] =>
    readdirSync(join(dir, d)).flatMap((n) => {
      const full = join(dir, d, n);
      return statSync(full).isDirectory() ? walk(relative(dir, full)) : n.endsWith(".json") ? [relative(dir, full).split(sep).join("/")] : [];
    });
  const f = packFile(readFileSync(join(dir, "pack.json"), "utf8"), readJson, (d) => {
    try {
      return walk(d.replace(/\/$/, ""));
    } catch {
      return [];
    }
  });
  assert.deepEqual(f.problems, []);
  return { pack: f.pack, text: f.text };
}

/** The steps with no door yet, in order (the package log gives each its general fix). */
const NO_DOOR: string[] = [];
const noDoor = (step: string) => void NO_DOOR.push(step);

test("an Expanse ship goes from idea to a pack another user loads, through the app's own doors", async () => {
  const expanse = storePack("store-packs/expanse-sol/");
  const k = nodeKernel();
  try {
    // 1. The user adds the Expanse fan pack to a campaign (the store's packs open through fetchExplorers; here the file).
    const s = await Session.open(k.client, gmSeat(), { id: "yard-e2e", seed: "rocinante" }, [...base, expanse.pack]);

    // 2. The idea: "carry four crew and two torpedoes from Tycho to Ceres and back with Epstein drives". The broker
    //    that turns the sentence into a draft (renderer ship-broker.ts drawUp) is screen code with no command.
    noDoor("idea: the broker's sentence (drawUp) is screen code, no command");

    // 3. The build, clipped part by part in the Shipyard: crew decks, a docking port, a water tank, a deuterium tank,
    //    the Expanse pack's Epstein drive, two PDCs, two torpedo tubes and a keel rail gun. The builder holds this
    //    recipe in its own state; no command clips a part, and its palette is base-parts only, so the pack's parts
    //    (fan.expanse.*) are not even offered.
    noDoor("build: clip, size and remove parts are builder state, no command");
    noDoor("build: the builder's palette is base-parts.json, not the stack, so a pack's parts are not offered");
    const tank = (key: string, on: string, fuel: string, length_m: number) => ({ key, part: "tank-10m", on, place: "behind", fuel, length_m, radius_m: 3.46 });
    const recipe = {
      format: "sse.build/1",
      name: "Tachi",
      fuels: ["water"],
      crew: 4,
      shield_g_cm2: 50,
      parts: [
        { key: "hab", part: "habitat-10m", length_m: 20.25, radius_m: 3.46 },
        { key: "port", part: "docking-port", on: "hab", place: "front" },
        tank("tank", "hab", "water", 11.0),
        tank("d2", "tank", "deuterium", 11.9),
        { key: "drive", part: "fan.expanse.epstein-drive", on: "d2", place: "behind", length_m: 7.8, radius_m: 2.9 },
        ...[0, 180].map((c, i) => ({ key: `pdc${i + 1}`, part: "fan.expanse.pdc", on: "hab", place: "hull", clock_deg: c, along: 0.2 + 0.6 * i })),
        ...[45, 225].map((c, i) => ({ key: `tube${i + 1}`, part: "fan.expanse.torpedo-tube", on: "hab", place: "hull", clock_deg: c, along: 0.85 })),
        { key: "rail1", part: "fan.expanse.railgun", on: "hab", place: "hull", clock_deg: 90, along: 0.5 },
      ],
    };

    // 4. What can she do: the builder's own sums door. A frigate at about 12 g, nothing missing.
    const sums = await s.shipSums({ build: recipe });
    assert.ok(sums.ok, JSON.stringify(sums));
    const t = sums.sums as unknown as { record: { accel_g: number; dry_t: number; wet_t: number }; totals: { gaps: unknown[] } };
    assert.deepEqual(t.totals.gaps, [], JSON.stringify(t.totals.gaps));
    assert.ok(t.record.accel_g > 10 && t.record.accel_g < 14, `${t.record.accel_g} g`);
    assert.ok(t.record.dry_t > 400 && t.record.dry_t < 600, `${t.record.dry_t} t`);

    // 5. The parts' verdicts, which the bench should show: no Session door, so the raw op.
    noDoor("check: Session has no checkPart, checkSet or packFingerprint; the verdicts reach no screen");
    const checked = JSON.parse(await k.client.callRaw(JSON.stringify({ op: "check_set", pack: expanse.pack }))) as { type: string; check: { parts: { part: string; verdict: string }[] } };
    assert.equal(checked.type, "set_checked");
    const drive = checked.check.parts.find((p) => p.part === "fan.expanse.epstein-drive");
    assert.ok(drive && drive.verdict, JSON.stringify(drive));

    // 6. Keep as a design: the builder's own door (`keep_design`), so it travels with the campaign.
    const id = designIdOf(recipe.name);
    const kept = await s.keepDesign({ format: "sse.design/1", id, name: recipe.name, class: "ship", about: "Built in the yard, end to end.", year: 2351, made: { build: recipe } });
    assert.ok(kept.ok, JSON.stringify(kept));
    const mine = await s.designs();
    assert.ok(mine.ok && mine.designs.some((d) => d.id === id), JSON.stringify(mine));

    // 7. Make a pack of it. Nothing in the app turns kept designs into a pack (store packs SP7, the push walker), so the
    //    test does by hand what the walker must: give the design an id under the maker's segment, name the packs its
    //    parts come from (the Expanse pack, already on the store, is named and never copied), and fill the manifest.
    noDoor("pack: nothing turns kept designs into a pack (SP7, push walker); ids need the maker's segment");
    const design = mine.designs.find((d) => d.id === id)!.design;
    const made: Json = {
      format: "sse.pack/2",
      id: "yardtest.tachi",
      version: "0.1.0",
      kind: ["universe"],
      fictional: true,
      licence: "CC-BY-4.0",
      requires: [{ id: "fan.expanse-sol", range: "^0.2.0" }],
      about: { title: "The Tachi, built in the yard", summary: "One Expanse frigate built part by part in the Shipyard." },
      provides: { other: { designs: [{ ...(design as unknown as { [k: string]: Json }), id: "yardtest.tachi.tachi" }] } },
    };
    const madeText = JSON.stringify(made);
    // SSE_E2E_PACK_OUT: keep the made pack, to run the store's own reader on it by hand (EX5 log).
    if (process.env.SSE_E2E_PACK_OUT) writeFileSync(process.env.SSE_E2E_PACK_OUT, madeText);

    // 8. The store's checks and its listing, from the exact text that would be uploaded.
    const c = checkPack(made);
    assert.deepEqual(c.problems, []);
    const listing = listingOf(made, madeText);
    assert.equal(listing.title, "The Tachi, built in the yard");
    assert.ok(listing.contains.includes("designs"), JSON.stringify(listing.contains));
    const fp = JSON.parse(await k.client.callRaw(JSON.stringify({ op: "pack_fingerprint", packs: [made] }))) as { type: string; fingerprints: string[] };
    assert.equal(fp.type, "pack_fingerprints", JSON.stringify(fp));
    assert.match(JSON.stringify(fp), /yardtest\.tachi@0\.1\.0#[0-9a-f]+/);

    // 9. Push to the store: the app cannot sign in or upload (push-to-store design, its questions with Alex), and the
    //    store's /api/v4/upload is its own web form only. Nothing is sent from a test.
    noDoor("push: the app has no sign-in or upload; the store takes a web form only");

    // 10. Another user loads it over the Expanse pack and gets the same ship.
    const k2 = nodeKernel();
    try {
      const s2 = await Session.open(k2.client, gmSeat(), { id: "yard-e2e-friend", seed: "ceres" }, [...base, expanse.pack, made]);
      void s2;
      noDoor("share: Session's shipSums takes no pack design id (the kernel's ship_sums does)");
      const theirs = JSON.parse(await k2.client.callRaw(JSON.stringify({ op: "ship_sums", design: "yardtest.tachi.tachi" }))) as { type: string; sums: { record: { accel_g: number } } };
      assert.equal(theirs.type, "ship_sums_are", JSON.stringify(theirs));
      assert.ok(Math.abs(theirs.sums.record.accel_g - t.record.accel_g) < 1e-9, "the same ship on the other side");
    } finally {
      await k2.close();
    }

    // The steps with no door, as found on 9 Dec 2026. A step that gains a door drops off this list in the same change.
    assert.deepEqual(NO_DOOR, [
      "idea: the broker's sentence (drawUp) is screen code, no command",
      "build: clip, size and remove parts are builder state, no command",
      "build: the builder's palette is base-parts.json, not the stack, so a pack's parts are not offered",
      "check: Session has no checkPart, checkSet or packFingerprint; the verdicts reach no screen",
      "pack: nothing turns kept designs into a pack (SP7, push walker); ids need the maker's segment",
      "push: the app has no sign-in or upload; the store takes a web form only",
      "share: Session's shipSums takes no pack design id (the kernel's ship_sums does)",
    ]);
  } finally {
    await k.close();
  }
});
