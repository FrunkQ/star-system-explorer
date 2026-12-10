// No raw HTML from data (security review 7 Dec 2026, item 3.9): packs are shared and sold, so a part's name, a world's
// name, a room message or a file's contents must never be parsed as markup. Words with emphasis go through Words
// (ui-contract safe-text.ts, chart-grammar Words.svelte); a whole HTML file through escapeHtml; links through safeHref.
// This gate refuses every raw-HTML sink in the UI except the few listed below, each built only from constants.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));

const SINKS: [string, RegExp][] = [
  ["{@html}", /\{@html\b/],
  ["innerHTML", /\.innerHTML\s*[+]?=/],
  ["outerHTML", /\.outerHTML\s*[+]?=/],
  ["insertAdjacentHTML", /\binsertAdjacentHTML\s*\(/],
  ["document.write", /\bdocument\.write(ln)?\s*\(/],
  ["createContextualFragment", /\bcreateContextualFragment\s*\(/],
  ["srcdoc", /\bsrcdoc\b/],
  ["new Function", /\bnew\s+Function\s*\(/],
  ["eval", /(^|[^.\w])eval\s*\(/],
];

/** Each allowed sink: file, the sink, and why its markup is built only from constants or escaped values. */
const ALLOWED: { file: string; sink: string; why: string }[] = [
  { file: "packages/views/atlas/src/AtlasPrint.svelte", sink: "{@html}", why: "a <style> for the print sheet size, from two constant choices" },
  { file: "packages/shell/src/nav/PlaceLine.svelte", sink: "{@html}", why: "a <style> lighting tagged addresses, each passed through CSS.escape" },
  { file: "packages/chart-grammar/src/page-turn.ts", sink: "innerHTML", why: "the page curl's SVG: constants, a counter id and a computed colour" },
];

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name === "public" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(svelte|ts|js|mjs)$/.test(name) && !/\.(test|e2e)\.|\.d\.ts$/.test(name) && /\/src\//.test(p)) out.push(p);
  }
  return out;
}

export function sinksIn(src: string): string[] {
  const code = src.replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  return SINKS.filter(([, re]) => code.split("\n").some((l) => re.test(l))).map(([n]) => n);
}

test("no raw HTML sink in the UI outside the listed, constant-only few", () => {
  const files = [...sources(join(root, "packages")), join(root, "worker/index.js")];
  assert.ok(files.length > 200, `expected the UI sources, found ${files.length}`);
  const found: string[] = [];
  for (const f of files) {
    const rel = relative(root, f);
    for (const sink of sinksIn(readFileSync(f, "utf8"))) {
      if (!ALLOWED.some((a) => a.file === rel && a.sink === sink)) found.push(`${rel}: ${sink}`);
    }
  }
  assert.deepEqual(found, [], "use Words, escapeHtml or safeHref (packages/ui-contract/src/safe-text.ts) instead");
  for (const a of ALLOWED) assert.ok(sinksIn(readFileSync(join(root, a.file), "utf8")).includes(a.sink), `stale allowance: ${a.file} ${a.sink}`);
});

test("the gate catches the sinks it is meant to catch", () => {
  const bad = [
    `<div class="hint" data-hint>{@html hint}</div>`,
    `el.innerHTML = name;`,
    `el.insertAdjacentHTML("beforeend", s);`,
    `document.write(s);`,
    `range.createContextualFragment(s);`,
    `<iframe srcdoc={page}></iframe>`,
    `const f = new Function(code);`,
    `const v = eval(code);`,
  ];
  for (const s of bad) assert.ok(sinksIn(s).length > 0, s);
  const good = [`<div>{name}</div>`, `el.textContent = name;`, `// never use {@html} here`, `<Words said={hint} />`, `retrieval(x)`];
  for (const s of good) assert.deepEqual(sinksIn(s), [], s);
});

test("Words shows a part's name as text, never as markup", async () => {
  const { compile } = await import("svelte/compiler");
  const { render } = await import("svelte/server");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const src = readFileSync(join(root, "packages/chart-grammar/src/Words.svelte"), "utf8");
  const js = compile(src, { generate: "server", filename: "Words.svelte" }).js.code;
  // Written beside the installed svelte so its imports resolve; node_modules is never committed.
  const dir = join(root, "node_modules/.cache/sse-tests");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "Words.server.js");
  writeFileSync(file, js);
  const Words = (await import(`file://${file}`)).default;
  const name = `<img src=x onerror="globalThis.hit=1">`;
  const { body } = render(Words, { props: { words: ["Placing ", { b: name }, " · ", { mut: name }] } });
  assert.ok(!body.includes("<img"), body);
  assert.match(body, /<b>&lt;img src=x onerror="globalThis\.hit=1">\s*<\/b>|<b>&lt;img src=x onerror=&quot;globalThis\.hit=1&quot;&gt;<\/b>/);
  assert.match(body, /<span class="mut">&lt;img/);
});
