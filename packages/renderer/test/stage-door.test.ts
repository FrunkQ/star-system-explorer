// World stage step D: one door for a canvas's renderer, and every live scene a layer of the stage. Before it, eleven
// views each made their own renderer, sized it and ran their own frame loop; a fault fixed in one (a resize, a lost
// device, a hold while another view draws) stayed in the others. These read the source, as one-light.test.ts does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const packages = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(packages, rel), "utf8");
/** Every .ts and .svelte file under a folder of packages/, skipping tests and builds. */
function sources(rel: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(join(packages, dir))) {
      if (name === "node_modules" || name === "dist" || name === "test") continue;
      const p = join(dir, name);
      if (statSync(join(packages, p)).isDirectory()) walk(p);
      else if (/\.(ts|svelte)$/.test(name)) out.push(p);
    }
  };
  walk(rel);
  return out;
}

test("a renderer is made in one place: stage/device.ts", () => {
  const makers = [...sources("renderer/src"), ...sources("views"), ...sources("shell/src")].filter((f) => /new WebGPURenderer\(/.test(read(f)));
  assert.deepEqual(makers, ["renderer/src/stage/device.ts"]);
});

test("the ship, station, builder, ground and light path are layers: no renderer, size or loop of their own", () => {
  for (const f of ["renderer/src/gpu-ship.ts", "renderer/src/gpu-station.ts", "renderer/src/builder-scene.ts", "renderer/src/gpu-surface.ts", "renderer/src/gpu-light-path.ts"]) {
    const s = read(f);
    assert.match(s, /StageDevice/, `${f} is built on the stage's device`);
    assert.doesNotMatch(s, /\.setSize\(|setPixelRatio\(|renderer\.dispose\(\)|requestAnimationFrame/, `${f} leaves the size, the frames and the renderer to the stage`);
  }
});

test("the views that show them draw through a stage, with no frame loop of their own", () => {
  for (const f of ["views/ship/src/ShipPlans.svelte", "views/ship/src/StationPlans.svelte", "views/ship/src/ShipBuilder.svelte", "views/black-hole/src/BlackHole.svelte", "views/surface/src/Surface.svelte", "views/surface/src/GoDown.svelte"]) {
    const s = read(f);
    assert.match(s, /createStage\(/, `${f} makes a stage`);
    assert.doesNotMatch(s, /startShip|startStation|startBuilder|startSurface|startHolePicture|devicePixelRatio/, `${f} leaves the renderer and its size to the stage`);
  }
  // The frames are the stage's: only the builder's turn to a preset and the sky's fade-in keep a timer of their own,
  // neither draws, and both ask the one picture time for their frames (CLK4), never the screen directly.
  for (const f of ["views/ship/src/ShipPlans.svelte", "views/ship/src/StationPlans.svelte", "views/ship/src/ShipBuilder.svelte", "views/black-hole/src/BlackHole.svelte", "views/surface/src/Surface.svelte", "views/surface/src/GoDown.svelte"]) assert.doesNotMatch(read(f), /requestAnimationFrame/, f);
  assert.equal(read("views/surface/src/Surface.svelte").match(/pictureFrame\(/g)?.length, 2, "Surface: only the sky's fade-in");
});

test("the stage's frames come from the one picture time, so a held picture is stepped frame by frame (CLK4)", () => {
  const s = read("renderer/src/stage/stage.ts");
  assert.match(s, /pictureFrame\(tick\)/);
  assert.doesNotMatch(s, /requestAnimationFrame\(/);
  // Sharpening at rest is paced on the screen's frames in page time (a held picture still sharpens), never a bare timer:
  // on a timer a software GPU was handed 16 rest frames in a quarter of a second and held the page for 7 s.
  assert.match(s, /restFrame = pageFrame\(restStep\)/);
  assert.doesNotMatch(s, /setTimeout\(restStep, 0\)/);
});

test("startGpu is gone: new 3D views build on createStage", () => {
  assert.doesNotMatch(read("renderer/src/index.ts"), /startGpu/);
});
