// Everything SSE4 keeps in local storage is under one prefix, "sse4.", so "Clear everything" (your-data.ts) clears it
// all by that prefix and needs no side list. On 6 Dec 2026 ten keys written outside it survived a clear. This test reads
// every source file and resolves the key of each call on local storage (or a store standing for it; session storage
// ends with the tab and is left out); a key outside the prefix, or one it cannot work
// out and that is not listed below with its reason, fails.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(import.meta.dirname, "../..");
const PREFIX = "sse4.";

/** Calls whose key is a variable built from keys already under the prefix (checked by reading). */
const WORKED_OUT_ELSEWHERE: Record<string, string> = {
  "packages/shell/src/your-data.ts": "walks keys() (filtered to the prefix) and the campaign keys",
  "packages/shell/src/campaign-store.ts": "the campaign keys and the kept-pack keys below them",
  "packages/shell/src/run/Switchboard.svelte": "k is built from a prefixed constant",
  "packages/sound/src/SoundControl.svelte": "store is `sse4.${key}`",
  "packages/agents/src/agents.ts": "keyEntry is `${STORE_KEY}.${id}` and STORE_KEY is sse4.agents",
};

function sources(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === "dist" || n === "test" || n === "pkg") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(ts|svelte)$/.test(n) && /\/src\//.test(p)) out.push(p);
  }
  return out;
}

/** The text a key starts with: a literal's own text, or the literal a same-file constant (or arrow) is set to. */
function keyStart(arg: string, text: string): string | null {
  const lit = /^\s*["'`]([^"'`$]*)/.exec(arg);
  if (lit) return lit[1] || null;
  const id = /^\s*([A-Za-z_$][\w$]*)/.exec(arg)?.[1];
  if (!id) return null;
  const def = new RegExp(`(?:const|let|var)\\s+${id.replace("$", "\\$")}\\s*(?::[^=]+)?=\\s*(?:untrack\\(\\(\\)\\s*=>\\s*|\\$derived\\(|\\([^)]*\\)\\s*=>\\s*)?["'\`]([^"'\`$]*)`).exec(text);
  return def?.[1] || null;
}

test("every key SSE4 keeps in local storage starts with sse4.", () => {
  const outside: string[] = [];
  const unknown: string[] = [];
  for (const f of sources(join(ROOT, "packages"))) {
    const text = readFileSync(f, "utf8");
    const rel = relative(ROOT, f);
    for (const m of text.matchAll(/(?!sessionStorage)\w*[sS]tor\w*\??\.(?:getItem|setItem|removeItem)\(([^,)]*)/g)) {
      const start = keyStart(m[1], text);
      if (start === null) {
        if (!(rel in WORKED_OUT_ELSEWHERE)) unknown.push(`${rel}: ${m[1].trim()}`);
      } else if (!start.startsWith(PREFIX) && !PREFIX.startsWith(start || "-")) outside.push(`${rel}: ${start}`);
    }
  }
  assert.deepEqual(outside, [], "keys outside the sse4. prefix");
  assert.deepEqual(unknown, [], "keys this test cannot work out: give them a literal or a same-file constant, or list them with a reason");
});
