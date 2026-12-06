// SD1 (settings door, proposal 3.7): screens read pack settings from the session, never by fetching a built-in pack
// file round the stack, so a campaign pack reaches them. This counts the `packs/<name>.json` addresses left in screen
// code, file by file, against handover/packages/SD-pack-fetches.txt, which may only shrink: a new one fails, and a
// file whose count went down fails until the ledger is shrunk to match (SD5 takes them to zero).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const LEDGER = "handover/packages/SD-pack-fetches.txt";
const ADDRESS = /["'`][./]*packs\/[a-z0-9-]+\.json/;

/** Every screen source file: .ts and .svelte under packages/, tests and generated code aside. */
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (["node_modules", "test", "generated", "dist"].includes(name)) continue;
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(ts|svelte)$/.test(name)) out.push(p);
  }
  return out;
}

/** file -> count of pack file addresses on code lines (comments aside). */
function scan(): Map<string, number> {
  const found = new Map<string, number>();
  for (const f of sources(join(root, "packages"))) {
    let n = 0;
    for (const line of readFileSync(f, "utf8").split("\n")) {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) continue;
      if (ADDRESS.test(line)) n += 1;
    }
    if (n) found.set(relative(root, f).split("\\").join("/"), n);
  }
  return found;
}

function ledger(): Map<string, number> {
  const out = new Map<string, number>();
  for (const line of readFileSync(join(root, LEDGER), "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const [file, n] = t.split(/\s+/);
    out.set(file!, Number(n));
  }
  return out;
}

test("no screen fetches a built-in pack file round the stack beyond the ledger, which only shrinks", () => {
  const now = scan();
  const led = ledger();
  const bad: string[] = [];
  for (const [f, n] of now) if (n > (led.get(f) ?? 0)) bad.push(`NEW pack fetch in ${f}: ${n}, ledger ${led.get(f) ?? 0}. Ask the session for the settings instead.`);
  for (const [f, n] of led) if ((now.get(f) ?? 0) < n) bad.push(`CONVERTED ${f}: ${now.get(f) ?? 0} left, ledger ${n}. Good: lower its line in ${LEDGER}.`);
  assert.deepEqual(bad, []);
});
