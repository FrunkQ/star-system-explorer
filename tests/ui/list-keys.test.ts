// A list keyed by words breaks the whole page the first time two rows say the same thing: Svelte throws
// `each_key_duplicate`. Names and sentences come from people, packs and the kernel, so they repeat (28 Dec 2026: a
// system with two worlds called "New world" lost every strip on every world's card). A list of things with an identity
// is keyed by it (an address, an id); a list of words is left unkeyed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));

/** Lists keyed by words that cannot repeat: fixed tables in the code, or names the format itself keeps unique. */
const ALLOWED: Record<string, string> = {
  "packages/chart-grammar/src/Picker.svelte: sections.filter((s) => s.entries.length) (s.label)": "a picker's sections, each screen's own fixed headings",
  "packages/chart-grammar/src/Settings.svelte: specs (s.name)": "a view's settings: the name is the setting's key",
  "packages/chart-grammar/src/SpectrumStrip.svelte: SPECTRUM_REGIONS.slice(1) (r.name)": "a fixed table",
  "packages/chart-grammar/src/SpectrumStrip.svelte: SPECTRUM_REGIONS (r.name)": "a fixed table",
  "packages/shell/src/StartSheet.svelte: SUPPORT_LINKS (l.label)": "a fixed table",
  "packages/views/black-hole/src/BlackHole.svelte: [...new Set([...((hole.marks ?? []) as string[]), ...(hole.feed?.stand_ins ?? [])])] (m)": "a Set",
  "packages/views/body/src/Body.svelte: u.settings.filter((x) => x.type === \"number\" || x.type === \"integer\" || x.type === \"enum\") (st.name)": "a style's settings: the name is the setting's key",
  "packages/views/flow-editor/src/CodeBlock.svelte: ports (p.name)": "a block's ports: the name is the port's key",
  "packages/views/flow-editor/src/CodeBlock.svelte: atom.params (p.name)": "a block's parameters: the name is the parameter's key",
  "packages/views/flow-editor/src/FlowEditor.svelte: layout.inputs (i.name)": "a chain's inputs: the name is the input's key",
  "packages/views/flow-editor/src/StartsForm.svelte: feeds (f.name)": "a chain's inputs: the name is the input's key",
  "packages/views/galaxy-chart/src/PlaceSystem.svelte: starts (s.label)": "a fixed table",
  "packages/views/ship/src/ShipBuilder.svelte: groups (g.label)": "the parts list, grouped by its headings",
  "packages/views/ship/src/SpinRow.svelte: GRAVITIES (w.name)": "a fixed table",
  "packages/views/styles/src/Styles.svelte: view.params (s.name)": "a style's settings: the name is the setting's key",
  "packages/views/system-edit/src/StarPage.svelte: PRESETS (p.label)": "a fixed table",
};

/** The keys in a component that are a row's words: `(x.label)`, `(x.name + ...)`, or the row itself in a list of sentences. */
export function wordKeys(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\{#each ((?:(?!\{#each)[^\n])*?) as (\{[^}]*\}|\[[^\]]*\]|\w+)(?:, \w+)? \(((?:`[^`]*`|[^()\n]|\([^()\n]*\))*)\)\}/g)) {
    const [, list, item, key] = m as unknown as [string, string, string, string];
    const words = /\.(label|name|says|words|text|title)\b/.test(key);
    const sentences = key === item && /\b(problems|errors|warns|notes|why|reasons|stand_ins|says|said|detail|lines)\b[^.]*$/i.test(list);
    if (words || sentences) out.push(`${list} (${key})`);
  }
  return out;
}

function components(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", "public"].includes(e.name) || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) components(p, out);
    else if (e.name.endsWith(".svelte")) out.push(p);
  }
  return out;
}

test("no list is keyed by words that two rows could share", () => {
  const files = components(join(root, "packages"));
  assert.ok(files.length > 150, `expected the components, found ${files.length}`);
  const found = files.flatMap((f) => wordKeys(readFileSync(f, "utf8")).map((k) => `${relative(root, f)}: ${k}`));
  assert.deepEqual(found.filter((k) => !(k in ALLOWED)), [], "key it by an address or an id, or leave it unkeyed");
  assert.deepEqual(Object.keys(ALLOWED).filter((k) => !found.includes(k)), [], "stale allowance");
});

test("the gate catches the keys it is meant to catch", () => {
  for (const s of ["{#each placed as d (d.label)}", "{#each all as { m, row } (m.says)}", "{#each g.crafts as c (c.name + (c.on ?? \"\"))}", "{#each problems as p (p)}", "{#each a.filter((x) => x.on) as e (`${e.at}:${e.words}`)}"]) assert.equal(wordKeys(s).length, 1, s);
  for (const s of ["{#each placed as d}", "{#each worlds as w (w.address)}", "{#each rows as r, i (i)}", "{#each TIERS as t (t)}"]) assert.deepEqual(wordKeys(s), [], s);
});
