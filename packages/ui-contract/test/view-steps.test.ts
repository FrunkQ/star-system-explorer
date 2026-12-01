// LN2 (one lens design 3.6): every band a view says it draws in a turnable style names how finely it draws it, so the
// line under the picture can say so and a view never names one lens while drawing another without saying.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { ViewControlsSpec } from "../src/view-controls.ts";

const root = join(import.meta.dirname, "../../views");
const specs: [string, string][] = readdirSync(root)
  .filter((d) => existsSync(join(root, d, "src/controls.ts")))
  .map((d) => [d, join(root, d, "src/controls.ts")]);
specs.push(["players", join(import.meta.dirname, "../../shell/src/players-controls.ts")]);

test("every band drawn in a turnable style declares its step", async () => {
  const missing: string[] = [];
  let seen = 0;
  for (const [name, file] of specs) {
    const mod = (await import(file)) as Record<string, unknown>;
    for (const [k, v] of Object.entries(mod)) {
      if (!k.endsWith("_CONTROLS") || !v || typeof v !== "object" || !("styles" in v)) continue;
      const spec = v as ViewControlsSpec;
      seen++;
      const turns = (["3d", "true", "wireframe"] as const).some((s) => spec.styles[s] === true);
      if (!turns) continue;
      for (const [band, can] of Object.entries(spec.bands ?? {})) if (can === true && !spec.steps?.[band as keyof typeof spec.steps]) missing.push(`${name} ${k}: ${band}`);
    }
  }
  assert.ok(seen >= 10, `read ${seen} view specs`);
  assert.deepEqual(missing, []);
});

test("the line under the picture names the lens and how finely it is drawn", async () => {
  const { viewOptions, DEFAULT_VIEW } = await import("../src/view-controls.ts");
  const { STEP_WORDS } = await import("../src/whole-body.ts");
  const { SYSTEM_CHART_CONTROLS } = await import("../../views/system-chart/src/controls.ts");
  const at = (lens: string, style: "chart" | "true") => viewOptions(SYSTEM_CHART_CONTROLS, { ...DEFAULT_VIEW, style, lens });
  const radio = at("radio", "true");
  assert.equal(radio.step, "whole-body");
  assert.ok(radio.line.includes(STEP_WORDS["whole-body"]), radio.line);
  assert.equal(at("eye", "true").step, "full");
  assert.ok(!at("eye", "true").line.includes(STEP_WORDS.full), "a band drawn fully does not say so");
  assert.equal(at("radio", "chart").step, "marks");
});
