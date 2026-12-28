// The packs the app itself opens with (packages/shell/src/documents/stack.json). The physics of a star's own colour was
// built, tested and never loaded: its tests handed the pack to the session themselves (found filming a white dwarf, 28 Dec 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../../", import.meta.url);
const text = (p: string) => readFileSync(new URL(p, root), "utf8");
const paths: string[] = JSON.parse(text("packages/shell/src/documents/stack.json")).packs;
const packs = paths.filter((p) => p.includes("/base-")).map((p) => JSON.parse(text(p.replace(/\.json$/, "/pack.json"))));

test("the app's own packs hold the physics of a star's own colour, for Orac and a GM to change", () => {
  const flows = packs.flatMap((p) => (p.provides.flows ?? []) as { id: string }[]);
  assert.ok(flows.some((f) => f.id === "sse.base-light.surface-colour"));
});

test("each of the app's packs comes after the packs it needs, and the build copies every one", () => {
  const seen = new Set<string>();
  for (const p of packs) {
    for (const need of (p.requires ?? []) as { id: string }[]) assert.ok(seen.has(need.id), `${p.id} needs ${need.id} before it`);
    seen.add(p.id);
  }
  const build = text("scripts/build-shell.sh");
  for (const p of paths.filter((x) => x.includes("/base-"))) assert.ok(build.includes(`packages/shell/public/${p}`), `${p} is not copied by the build`);
});
