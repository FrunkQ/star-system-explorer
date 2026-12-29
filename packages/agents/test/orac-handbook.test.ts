// Orac's handbook and his list of what he can make stay true to the code (Alex, 24 Dec 2026: "Are we keeping Oracs
// block library and programming strategy up to date"). They had fallen behind twice over: the handbook's own list of
// kinds missed three, and the catalogue showed only its first sixty entries, so his handbook was never listed at all.
// Each test here fails when a passage, a kind or a catalogue key stops matching what is in the repo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { SHIPPED_DESKS } from "../../ui-contract/src/index.ts";
import { handbookEntries } from "../src/orac-sheet.ts";
import { atomEntries } from "../src/orac-targets.ts";
import { listed, oracSystem, type Entry } from "../src/orac.ts";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const src = readdirSync(new URL("packages/agents/src/", root)).filter((f) => /^orac.*\.ts$/.test(f)).map((f) => text(`packages/agents/src/${f}`));
const app = text("packages/shell/src/App.svelte");
const host = app.slice(app.indexOf("const oracHost"), app.indexOf("const tarsHost"));
/** Every kind a target makes, with the name of the function that makes the target. */
const kinds = src.flatMap((s) => [...s.matchAll(/export function (\w+Target)\b[\s\S]*?\n {4}kind: "(\w+)"/g)].map((m) => ({ make: m[1]!, kind: m[2]! })));
const passages = handbookEntries();
const all = passages.map((p) => p.full).join("\n");

test("every kind Orac has a target for is offered in the app, and says where it went when accepted", () => {
  assert.ok(kinds.length >= 22, `found only ${kinds.length} kinds`);
  const tab = text("packages/agents/src/OracTab.svelte");
  const done = tab.slice(tab.indexOf("const DONE"), tab.indexOf("async function accept"));
  for (const { make, kind } of kinds) {
    assert.ok(host.includes(`${make}(`), `${make} is not among Orac's targets in App.svelte`);
    const own = src.some((s) => s.includes(`kind: "${kind}"`) && /\n {4}done: /.test(s));
    assert.ok(own || new RegExp(`\\n    ${kind}: "`).test(done), `accepting a ${kind} says only "Done.": say where it went`);
  }
});

test("the handbook names only kinds, desks, guide passages, files and formats that exist", () => {
  const known = new Set(kinds.map((k) => k.kind));
  const named = [...all.matchAll(/\bkind (\w+)/g)].map((m) => m[1]!).filter((k) => !["of", "with", "has"].includes(k));
  assert.ok(named.length >= 6, "the strategy names its kinds");
  for (const k of named) assert.ok(known.has(k), `the handbook sends Orac to kind ${k}, which there is no target for`);
  for (const d of SHIPPED_DESKS) assert.match(all, new RegExp(`\\b${d.label}: `), `the ${d.label} desk is not in the handbook by its name`);
  const guides = new Set(passages.map((p) => p.key));
  for (const m of `${all}\n${oracSystem([], [])}`.matchAll(/\bguide:([a-z-]+)/g)) assert.ok(guides.has(`guide:${m[1]}`), `there is no passage ${m[0]}`);
  for (const m of all.matchAll(/\b((?:docs|packages|handover|crates)\/[\w./-]+?)\/?(?=[\s),;]|\.\s|\.$)/g)) assert.ok(existsSync(new URL(m[1]!, root)), `the handbook names ${m[1]}, which is not there`);
  const formats = [...src, text("crates/sse-pack/src/lib.rs"), text("packages/ui-contract/src/guide.ts")].join("\n");
  for (const m of all.matchAll(/\bsse\.(pack|kit|edition|margin-notes|box|guide)\/(\d+)/g)) assert.ok(formats.includes(m[0]), `the handbook names ${m[0]}, which nothing reads`);
});

test("no family of the catalogue is ever left out, however long the ones before it, and the handbook comes first", () => {
  const many = (family: string, n: number): Entry[] => Array.from({ length: n }, (_, i) => ({ key: `${family}:${i}`, line: "x", full: "x" }));
  const lines = listed([...many("flow", 500), ...many("lens", 3), { key: "tags", line: "x", full: "x" }, ...passages]);
  assert.match(lines[0]!, /^guide:method: /);
  assert.ok(passages.every((p) => lines.some((l) => l.startsWith(`${p.key}: `))));
  assert.ok(lines.includes("flow: 500 entries, such as flow:0, flow:1, flow:2; search them with find."));
  assert.ok(lines.includes("lens:2: x") && lines.includes("tags: x"));
});

test("every catalogue family a form sends Orac to read is one the app gives him", () => {
  const families = new Set([...src.join("\n").matchAll(/key: `(\w+):\$\{/g)].map((m) => m[1]!));
  const singles = new Set([...src.join("\n").matchAll(/key: "([\w:]+)"/g)].map((m) => m[1]!));
  for (const m of `${src.join("\n")}\n${all}`.matchAll(/\bneed (\w+):</g)) assert.ok(families.has(m[1]!) || ["figures", "parts"].includes(m[1]!), `a form says to read ${m[1]}:<id>, but no entry has such a key`);
  for (const m of src.join("\n").matchAll(/\(need (\w+)[ )]/g)) if (m[1] !== "it") assert.ok(singles.has(m[1]!), `a form says to read ${m[1]}, but no entry has that key`);
  assert.ok(host.includes("atomEntries(") && host.includes("figureLookup(") && host.includes("shipLookup("));
  assert.match(atomEntries([{ id: "sse.x.y", version: "1.0.0", cost_class: "light", inputs: [], outputs: [], params: [], references: [], explain: { curious: "What it does." }, code: true }])[0]!.line, /^\[code block\] What it does\.$/);
});
