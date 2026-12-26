// A pack that ships a system and postcards of it: every postcard's world is one of the system's own rows. A row's id is
// its address, so a renamed row leaves the card saying "not in this system any more" and "Go there" landing on nothing
// (found 26 Dec 2026, when catalogue rows took their own ids: another-bug-hunt's cards still said `body:5`, sol-today's
// `body:2`).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

interface Row {
  id: string;
}
interface PackFile {
  id: string;
  provides?: { other?: { systems?: Record<string, { bodies?: Row[] }>; postcard_sets?: { here?: string; cards: { bookmark: { scope: string; selected?: string; pose?: { about?: string } } }[] }[] } };
}
const root = new URL("../../../", import.meta.url);
const packs = ["packs", "store-packs"].flatMap((d) =>
  readdirSync(new URL(`${d}/`, root))
    .map((n) => new URL(`${d}/${n}/pack.json`, root))
    .filter((u) => existsSync(u))
    .map((u) => JSON.parse(readFileSync(u, "utf8")) as PackFile),
);

/** What the packs call the built-in Solar System, whose rows a set kept for it (`here`) names. */
const SOL = "u:sol/sys:sun";
const solRows = packs.find((p) => p.id === "sse.base-sol")!.provides!.other!.systems!["sol"]!.bodies!;

/** The places a pack's cards name that its own systems, or the Solar System it is of, do not have. */
function lostCards(p: PackFile): { looked: number; lost: string[] } {
  const other = p.provides?.other;
  let looked = 0;
  const lost: string[] = [];
  for (const { bookmark: b, here } of (other?.postcard_sets ?? []).flatMap((s) => s.cards.map((c) => ({ ...c, here: s.here })))) {
    const rows = here === SOL && b.scope === SOL ? solRows : other?.systems?.[/\/sys:([^/]+)/.exec(b.scope)?.[1] ?? ""]?.bodies;
    if (!rows) continue;
    const ids = new Set(rows.map((r) => r.id));
    for (const a of [b.selected, b.pose?.about]) {
      for (const m of (a ?? "").matchAll(/\/(?:body|star):([^/]+)/g)) {
        looked++;
        if (!ids.has(m[1]!)) lost.push(a!);
      }
    }
  }
  return { looked, lost };
}

test("every postcard a pack ships of its own system, or of the Solar System, is of a world that system has", () => {
  const read = packs.map((p) => ({ id: p.id, ...lostCards(p) }));
  assert.deepEqual(read.filter((r) => r.lost.length), []);
  assert.ok(read.reduce((n, r) => n + r.looked, 0) >= 2, "no pack's cards were looked at");
});

test("every guided walk that points at a shipped system's world names one of its rows", () => {
  const systems = Object.assign({}, ...packs.map((p) => p.provides?.other?.systems ?? {})) as Record<string, { bodies?: Row[] }>;
  const dir = new URL("packages/shell/src/documents/walks/", root);
  let looked = 0;
  for (const f of readdirSync(dir)) {
    for (const [at, system, body] of readFileSync(new URL(f, dir), "utf8").matchAll(/sys:([^/"\\]+)\/body:([^/"\\]+)/g)) {
      const rows = systems[system!]?.bodies;
      if (!rows) continue;
      looked++;
      assert.ok(rows.some((r) => r.id === body), `${f} points at ${at}`);
    }
  }
  assert.ok(looked >= 4, "no walk's worlds were looked at");
});
