// SP4: the "this needs" sheet. Explorers' plan is asked once, every planned file is fetched through the same
// three-way sha256 check as any Explorers link and must be the file the plan named, and only Explorers is trusted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FLOOR_PACKS, askPlan, fetchPlanned, sheetWords, unmetNeeds, type NeedsPlan } from "../src/pack-needs.ts";
import { sha256Hex } from "../src/open-file.ts";
import type { PackDoc } from "../src/physics.ts";

const E = "https://explorers.starsystemx.com";
const pack = (id: string, version: string, more: Record<string, unknown> = {}): PackDoc =>
  ({ format: "sse.pack/2", id, version, kind: ["parts"], kernel_range: "^0.1", licence: "CC-BY-4.0", ...more }) as PackDoc;

const parts = pack("acme.parts", "1.2.0");
const partsText = JSON.stringify(parts);
const ship = pack("acme.kestrel", "1.0.0", { requires: [{ id: "acme.parts", range: "^1.2" }, { id: "sse.base", range: "^0.1" }], suggests: [{ id: "acme.liveries", range: "^1" }] });

async function shelf(files: Record<string, { text: string; listed?: string; header?: string }>): Promise<typeof fetch> {
  const sha: Record<string, string> = {};
  for (const [slug, f] of Object.entries(files)) sha[slug] = await sha256Hex(new TextEncoder().encode(f.text));
  return (async (u: string | URL | Request) => {
    const url = String(u);
    if (url.startsWith(`${E}/api/v4/resolve?need=`)) {
      const need = decodeURIComponent(url.split("need=")[1]);
      return Response.json({
        packs: [
          { id: "acme.parts", version: "1.2.0", sha256: files.parts?.listed ?? sha.parts, byteSize: 2_500_000, licence: "CC-BY-4.0", maker: { name: "Acme", handle: "acme" }, price: "free", listed: true, neededBy: [need], metaUrl: `${E}/api/v4/parts` },
          { id: "evil.thing", version: "1.0.0", sha256: "00", byteSize: 1, licence: null, maker: null, price: "free", listed: true, neededBy: [], metaUrl: "https://evil.example/api/v4/thing" },
        ],
        missing: [{ id: "acme.engines", range: "^2", why: "nobody has published acme.engines", neededBy: "acme.parts@^1.2" }],
        totalBytes: 2_500_001,
        cut: false,
      });
    }
    const m = url.match(/\/api\/v4\/([a-z]+)(\/file)?$/);
    const f = m && files[m[1]];
    if (!f) return new Response("no", { status: 404 });
    if (m![2]) return new Response(f.text, { headers: { "x-sse-sha256": f.header ?? sha[m![1]] } });
    return Response.json({ sha256: sha[m![1]], source: { title: m![1] }, pack: { id: "acme.parts", version: "1.2.0" } });
  }) as typeof fetch;
}

test("only needs the stack does not meet are asked for, suggestions apart", () => {
  const u = unmetNeeds(ship, [pack("sse.base", "0.1.0")]);
  assert.deepEqual(u.needs, [{ id: "acme.parts", range: "^1.2" }]);
  assert.deepEqual(u.suggests, [{ id: "acme.liveries", range: "^1" }]);
  assert.deepEqual(unmetNeeds(pack("a.b", "1.0.0"), []), { needs: [], suggests: [] });
});

test("a need the built-in floor meets (the Solar System) is not asked of Explorers", () => {
  assert.ok(FLOOR_PACKS.has("sse.base-sol"));
  const history = pack("acme.history", "1.0.0", { requires: [{ id: "sse.base-sol", range: "^0.1" }, { id: "acme.parts", range: "^1" }] });
  assert.deepEqual(unmetNeeds(history, []).needs, [{ id: "acme.parts", range: "^1" }]);
});

test("every floor pack id is sse.<its folder>, as the app reads it", () => {
  for (const id of FLOOR_PACKS) {
    const doc = JSON.parse(readFileSync(join(import.meta.dirname, "../../../packs", id.slice(4), "pack.json"), "utf8")) as PackDoc;
    assert.equal(doc.id, id);
  }
});

test("a ship pack brings its parts pack, checked, and names what nobody has published", async () => {
  const get = await shelf({ parts: { text: partsText } });
  const r = await askPlan(unmetNeeds(ship, []).needs, get);
  assert.ok(r.ok);
  assert.deepEqual(r.plan.packs.map((p) => p.id), ["acme.parts"], "a link off Explorers is never kept");
  assert.equal(r.plan.missing[0].id, "acme.engines");
  assert.equal(sheetWords("Kestrel", r.plan, [], (b) => `${b / 1e6} MB`), "Kestrel needs 1 more pack, 2.5 MB");
  const f = await fetchPlanned(r.plan, [], get);
  assert.ok(f.ok);
  assert.equal(f.packs[0].doc.id, "acme.parts");
  // Already in the stack: not fetched again.
  const again = await fetchPlanned(r.plan, [parts], get);
  assert.ok(again.ok && again.packs.length === 0);
  assert.equal(sheetWords("Kestrel", r.plan, [parts], String), "Kestrel needs nothing more from Explorers");
});

test("a file that is not the one the plan named stops there and says which", async () => {
  const get = await shelf({ parts: { text: partsText, listed: "ab".repeat(32) } });
  const r = await askPlan([{ id: "acme.parts", range: "^1.2" }], get);
  assert.ok(r.ok);
  const f = await fetchPlanned(r.plan, [], get);
  assert.ok(!f.ok);
  assert.equal(f.pack, "acme.parts 1.2.0");
  assert.match(f.why, /not the one the plan named/);
  // Bytes that differ from their own listing are refused by the Explorers check itself.
  const bad = await shelf({ parts: { text: partsText, header: "cd".repeat(32) } });
  const r2 = await askPlan([{ id: "acme.parts", range: "^1.2" }], bad);
  assert.ok(r2.ok);
  const f2 = await fetchPlanned(r2.plan, [], bad);
  assert.ok(!f2.ok && /sha256 differs/.test(f2.why));
  // A file that is another pack than the one planned.
  const other = await shelf({ parts: { text: JSON.stringify(pack("acme.parts", "1.3.0")) } });
  const r3 = await askPlan([{ id: "acme.parts", range: "^1.2" }], other);
  assert.ok(r3.ok);
  const f3 = await fetchPlanned({ ...r3.plan, packs: r3.plan.packs.map((p) => ({ ...p })) } as NeedsPlan, [], other);
  assert.ok(!f3.ok && /not the pack the plan named/.test(f3.why));
});

test("Explorers down or answering nonsense is said in words", async () => {
  const down = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
  const r = await askPlan([{ id: "acme.parts", range: "^1" }], down);
  assert.ok(!r.ok && /could not be reached/.test(r.why));
  const junk = (async () => Response.json({ nope: 1 })) as unknown as typeof fetch;
  const j = await askPlan([{ id: "acme.parts", range: "^1" }], junk);
  assert.ok(!j.ok && /could not be read/.test(j.why));
});
