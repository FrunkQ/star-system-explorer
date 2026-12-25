// The acknowledgements page's list (scripts/build-acknowledgements.mjs), gathered from the real packs, NOTICE and
// reference check: every block's sources are there, no paper is called checked unless the check's own record says so,
// and everyone whose licence asks for credit is named.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
// @ts-expect-error a build script, plain JavaScript
import { gather, keyOf, readRef, readRefs, citeOnly, packFiles } from "../../scripts/build-acknowledgements.mjs";
import { find, STATUS, type Credits, type Source } from "../../packages/shell/src/acknowledgements/credits.ts";

const at = (p: string) => new URL(`../../${p}`, import.meta.url);
const text = (p: string) => readFileSync(at(p), "utf8");
const credits = gather() as Credits;
const rows = readdirSync(at("handover/citations/papers")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(text(`handover/citations/papers/${f}`)) as { key: string; doi: string[]; status: string; found: string; in_code: boolean; gone?: boolean; places: string[] });
const source = (id: string): Source => credits.papers.find((p) => p.id === id) ?? assert.fail(`no source ${id}`);

test("a citation is read into an author, a year and its links", () => {
  assert.equal(keyOf("Koester, D. 2009, A&A 498, 517"), "koester2009");
  assert.equal(keyOf("de Pater, I. and Lissauer, J. J. 2015, Planetary Sciences"), "pater2015");
  assert.equal(keyOf("Prša, A. et al. 2016, AJ 152, 41"), "prsa2016");
  assert.equal(keyOf("NIST Chemistry WebBook"), null);
  assert.deepEqual(readRef("Moore, W. B. and Webb, A. A. G. 2013, Nature 501, 501: heat-pipe Earth. doi:10.1038/nature12473"), { text: "Moore, W. B. and Webb, A. A. G. 2013, Nature 501, 501: heat-pipe Earth.", doi: "10.1038/nature12473", arxiv: null, url: null });
  assert.equal(citeOnly("Graham and Fruchter 2013 find few above a third solar"), "Graham and Fruchter 2013");
  assert.equal(citeOnly("Sion et al. 1983, ApJ 269, 253"), "Sion et al. 1983, ApJ 269, 253");
});

test("a reference naming two papers never gives one the other's link", () => {
  const two = readRefs({ text: "Shakura and Sunyaev 1973, A&A 24, 337; Poutanen et al. 2007, MNRAS 377, 1187", doi: "10.1/x" }) as { text: string; doi: string | null }[];
  assert.deepEqual(two.map((r) => r.doi), [null, null]);
  const said = readRefs({ text: "Shakura and Sunyaev 1973, A&A 24, 337; Poutanen et al. 2007, MNRAS 377, 1187", doi: "10.1/x" }, (_: string, k: string) => k === "poutanen2007") as { doi: string | null }[];
  assert.deepEqual(said.map((r) => r.doi), [null, "10.1/x"]);
  const links = credits.papers.map((p) => p.href).filter((h) => h?.startsWith("https://doi.org/"));
  assert.equal(new Set(links).size, links.length, "one source for each DOI");
});

test("every physics block is on the page, with its sources", () => {
  const cited = new Set(credits.papers.flatMap((p) => p.blocks));
  const none = Object.keys(credits.blocks).filter((b) => !cited.has(b));
  // Blocks whose only source is SSE4's own derivation.
  assert.deepEqual(none.sort(), ["sse.fog.plume_light", "sse.range.hit_odds", "sse.range.reading"]);
  assert.ok(Object.keys(credits.blocks).length >= 471);
  assert.ok(source("koester2009").blocks.includes("sse.remnant.settled_trace"));
  for (const p of credits.papers) assert.ok(p.blocks.length || p.parts.length, `${p.id} says what uses it`);
  assert.equal(new Set(credits.papers.map((p) => p.id)).size, credits.papers.length);
  assert.ok(!credits.papers.some((p) => /handover\/|\bSSE4\b/.test(p.text)), "our own notes are not somebody's paper");
});

test("nothing is called checked unless the reference check says so", () => {
  const words = new Set(Object.keys(STATUS));
  const folded = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const confirmed = rows.filter((r) => r.status === "confirmed");
  for (const p of credits.papers) {
    assert.ok(words.has(p.status), `${p.id}: ${p.status}`);
    if (p.status !== "confirmed") continue;
    const doi = p.href?.replace("https://doi.org/", "");
    const row = confirmed.find((r) => r.key === p.id || (doi && (r.doi.map((d) => d.toLowerCase()).includes(doi) || r.found.toLowerCase().includes(doi))));
    assert.ok(row, `${p.id} is called checked with no confirmed row`);
    if (!row.key.startsWith("doi:")) assert.ok(folded(p.text).replace(/[^a-z0-9]/g, "").includes(/^[a-z]+/.exec(row.key)![0]), `${p.id} took ${row.key}'s result`);
  }
  // Absolute, so a page that called everything unchecked, or everything checked, fails.
  assert.equal(source("koester2009").status, "confirmed");
  assert.equal(source("rhines1975").status, "says something else");
  assert.ok(credits.papers.filter((p) => p.status === "unchecked").length > 100 || !rows.some((r) => r.status === "unchecked" && r.in_code && !r.gone));
});

test("a paper only the program's code cites is there too", () => {
  const p = credits.papers.find((x) => x.id === "verlet1967");
  assert.deepEqual(p?.parts, ["Orbits and ageing stars"]);
});

test("everyone whose licence asks for credit is named, with the licence", () => {
  const notice = credits.notice.map((n) => n.text).join("\n");
  for (const who of ["COSMIC", "Mitch Anderson", "Jonathan C. McDowell", "World Zero", "Calvin Ng"]) assert.ok(notice.includes(who), who);
  assert.equal(credits.notice.filter((n) => n.licence).length, 2, "the MIT and ISC texts sit with their works");
  // Every word of NOTICE's third-party part reaches the page.
  const flat = (s: string) => s.replace(/\s+/g, "");
  assert.equal(flat(credits.notice.map((n) => n.text + (n.licence ?? "")).join("")), flat(text("NOTICE").split(/Third-party material\n-+\n/)[1]!));
  // Every credit a pack carries does.
  for (const f of packFiles() as string[]) {
    const d = JSON.parse(text(f));
    for (const c of [...(d.about?.credits ?? []), ...(d.provides?.other?.credits ?? []), ...(d.provides?.other?.palette?.credits ?? [])]) assert.ok(credits.packs.some((p) => p.credits.some((x) => x.text === (c.text ?? c))), `${f}: ${c.text ?? c}`);
  }
  for (const name of ["three", "svelte", "Newsreader (font)", "IBM Plex Sans (font)", "serde", "libm"]) assert.ok(credits.software.some((s) => s.name === name), name);
  for (const s of credits.software) if (!/Apache-2\.0/.test(s.licence) && s.name !== "ts-rs") assert.ok(s.text, `${s.name} carries its licence`); // ts-rs ships none in its package
});

test("the kernel's libraries are the ones Cargo.lock holds", () => {
  const lock = new Set([...text("Cargo.lock").matchAll(/^name = "(.*)"$/gm)].map((m) => m[1]));
  const kernel = credits.software.filter((s) => s.kernel).map((s) => s.name);
  for (const k of kernel) assert.ok(lock.has(k), `${k} has left Cargo.lock: run node scripts/build-acknowledgements.mjs --crates`);
  // Every outside library the workspace names for its crates to build with (tests' own tools apart).
  const deps = /\[workspace\.dependencies\]\n([\s\S]*?)(\n\[|$)/.exec(text("Cargo.toml"))![1]!;
  const named = [...deps.matchAll(/^([a-z][\w-]*)\s*=\s*(.*)$/gm)].filter((m) => !/path\s*=/.test(m[2]!)).map((m) => m[1]!);
  const devOnly = new Set(["proptest", "syn", "quote", "proc-macro2"]);
  for (const d of named) if (!devOnly.has(d)) assert.ok(kernel.includes(d), `${d} is not credited: run node scripts/build-acknowledgements.mjs --crates`);
});

test("finding: by author, by part, by block, by state", () => {
  assert.ok(find(credits, "koester 2009", null).some((p) => p.id === "koester2009"));
  assert.ok(find(credits, "GUDEL", null).length > 0, "marks over letters do not matter");
  assert.ok(find(credits, "hill radius", null).every((p) => p.blocks.length));
  assert.ok(find(credits, "", null, "sse.orbit.hill_radius").length >= 2);
  assert.equal(find(credits, "", "confirmed").length, credits.papers.filter((p) => p.status === "confirmed").length);
  assert.equal(find(credits, "no such paper anywhere", null).length, 0);
});
