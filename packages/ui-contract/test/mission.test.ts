import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { missionOf } from "../src/mission.ts";

// The History of spaceflight pack as its files lie in the repo: read as a held pack reads them.
const root = new URL("../../../store-packs/sol-today/", import.meta.url);
const read = (path: string) => {
  const u = new URL(path, root);
  return existsSync(u) ? JSON.parse(readFileSync(u, "utf8")) : null;
};

test("a GCAT craft's card says its mission from the catalogue row its log names (Zond-3)", () => {
  const m = missionOf(read, "zond-3");
  assert.ok(m, "Zond-3 has a mission");
  const f = Object.fromEntries(m.facts.map((x) => [x.label, x.text]));
  assert.equal(f["Launched"], "1965 Jul 18");
  assert.equal(f["Flown by"], "OKB1");
  assert.equal(f["Mass"], "960 kg");
  assert.equal(f["Shape"], "Step Cyl + 2 Pan + Dish");
  assert.equal(f["Went to"], "orbit round the Sun, the Moon, back past Earth");
  assert.match(m.about ?? "", /^Zond-3 \(1965-056A/);
  assert.equal(m.link?.href, "https://www.wikidata.org/wiki/Q769448");
  assert.equal(m.jcat, "D00079");
  assert.match(m.credit ?? "", /GCAT/);
});

test("a showcase craft names its own source and COSPAR id (Voyager 2)", () => {
  const m = missionOf(read, "voyager-2");
  assert.ok(m);
  assert.equal(m.facts.find((x) => x.label === "COSPAR id")?.text, "1977-076A");
  assert.match(m.link?.href ?? "", /nssdc\.gsfc\.nasa\.gov/);
});

test("a craft the pack does not hold has no mission", () => {
  assert.equal(missionOf(read, "no-such-craft"), null);
});
