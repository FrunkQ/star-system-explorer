// A companion star in the system view (recording of 2 Dec 2026): a star that goes round another was drawn in True as a
// lit world, shaded and washed by a world's heat glow, because only the body with no parent counted as a star. Every
// star the scene names is marked as one, and its own facts are enough to draw its face.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromSystemScene } from "../../packages/views/system-3d/src/bodies.ts";
import { constant, type SceneSubject, type SystemScene } from "../../packages/ui-contract/src/index.ts";
import { liveFace, readingStar } from "../../packages/renderer/src/index.ts";

const fact = (field: string, value: number) => ({ field, label: field, value, display: String(value), editable: false, source: "catalogue" }) as unknown as SceneSubject["facts"][number];
const subject = (address: string, kind: string, extra: Partial<SceneSubject>): SceneSubject => ({ address, kind, label: address.split("/").pop()!, facts: [], ...extra }) as SceneSubject;

const scene = {
  subjects: [
    subject("u/a", "star", { facts: [fact("mass_sun", 1.1), fact("radius_sun", 1.2), fact("teff_k", 5800)] }),
    subject("u/b", "star", { orbit: { a_au: 35000, phase_deg: 0 }, facts: [fact("mass_sun", 2.83), fact("radius_sun", 2.4), fact("teff_k", 11500)] }),
    subject("u/c", "planet", { orbit: { a_au: 1, phase_deg: 0 }, facts: [fact("mass_earth", 1), fact("radius_earth", 1)] }),
  ],
} as unknown as SystemScene;

test("a companion star is a star in the system view, drawn from its own facts", () => {
  const bodies = fromSystemScene(scene, () => null as never);
  const b = bodies.find((x) => x.id === "u/b")!;
  assert.equal(b.parent, "u/a", "it goes round the primary");
  assert.equal(b.star, true, "and is still a star");
  assert.equal(bodies.find((x) => x.id === "u/a")!.star, true);
  assert.equal(bodies.find((x) => x.id === "u/c")!.star, undefined, "a planet is not");
  const s = readingStar(b.id, { teff_k: b.t_k!, radius_sun: b.radius_m! / constant("R_sun"), mass_sun: b.mass_kg! / constant("M_sun") });
  assert.ok(s, "its facts make a star to draw");
  const { face } = liveFace(b.id, s, { px: 60, t: s.age_s, clock: 0, span: 0, calm: true, light: "visible", disc: 0.92, lat_deg: 7 });
  // The middle pixel is the star's own light, opaque and blue-white for 11,500 K.
  const o = ((face.width >> 1) * face.width + (face.width >> 1)) * 4;
  assert.equal(face.data[o + 3], 255);
  assert.ok(face.data[o + 2]! >= face.data[o]!, `blue at least red: ${face.data.slice(o, o + 3)}`);
});
