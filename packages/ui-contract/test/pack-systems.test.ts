// The star systems packs bring: offered until they are opened, then the campaign's own, a reopened campaign's too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { isCampaignSystem } from "../src/make.ts";
import { packIntros } from "../src/pack-intro.ts";
import { packSystemAddress, packSystemsOffered } from "../src/sol.ts";

const dir = new URL("../../../store-packs/", import.meta.url);
const packs = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => JSON.parse(readFileSync(new URL(`${d.name}/pack.json`, dir), "utf8")));

test("a pack's systems are offered until they are opened", () => {
  const all = packSystemsOffered(packs, "kestrel", []);
  assert.deepEqual(all.map((x) => x.title).sort(), ["40 Eridani", "Samsa", "Tau Ceti"]);
  assert.equal(all.find((x) => x.id === "tau_ceti")!.system, "u:kestrel/sys:tau-ceti");
  assert.deepEqual(packSystemsOffered(packs, "kestrel", ["u:kestrel/sys:samsa", "u:kestrel/sys:sol"]).map((x) => x.title).sort(), ["40 Eridani", "Tau Ceti"]);
  assert.deepEqual(packSystemsOffered([], "kestrel", []), []);
});

test("the front page's card for a pack with a system names it", () => {
  const cards = packIntros(packs, new Set(["sol"]));
  for (const o of packSystemsOffered(packs, "kestrel", [])) assert.ok(cards.find((c) => c.pack === o.pack)?.systems.some((s) => s.id === o.id), `${o.pack} offers ${o.title}`);
  assert.deepEqual(cards.find((c) => c.pack === "sse.sol-today")!.systems, []);
});

test("a system known only by its facts is the campaign's own when it stands by itself with a name", () => {
  const listed = (system: string, source: string, name?: string) => isCampaignSystem({ system, source, ...(name ? { name } : {}) }, "kestrel");
  assert.ok(listed(packSystemAddress("kestrel", "samsa"), "facts", "Samsa"));
  assert.ok(listed("u:kestrel/sys:sol", "facts", "Solar System"));
  assert.ok(listed("u:kestrel/sys:@7", "formation"));
  assert.ok(!listed("u:kestrel/halo:0/cell:1/sys:4", "facts", "A noted star"));
  assert.ok(!listed("u:kestrel/sys:9", "facts"), "nothing to call it");
});
