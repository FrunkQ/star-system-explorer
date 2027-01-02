// The GPU side of sea.ts: the same optics as TSL nodes (WGSL on WebGPU, GLSL on WebGL2), kept beside the CPU
// versions so the two say one thing (sea.test.ts checks the CPU one).
import type { Node } from "three/webgpu";
import { ceil, clamp, cos, dot, exp, exp2, float, floor, hash, int, length, log, log2, max, min, normalize, select, sin, smoothstep, sqrt, vec2, vec3 } from "three/tsl";
import { RIPPLES, TILTS } from "./sea.ts";

/** How much of a wave shows where its phase turns by `rate` radians from one pixel to the next: one finer than a pixel averages out. */
export const waveShows = (rate: Node<"float">): Node<"float"> => float(1).sub(smoothstep(float(0.4), float(1.5), rate));

/** Unpolarised Fresnel reflectance from above into a liquid of index n, at the cosine of incidence (sea.ts `fresnel`). */
export function fresnelNode(n: Node<"float">, cosI: Node<"float">): Node<"float"> {
  const c = max(cosI, float(0));
  const st2 = float(1).sub(c.mul(c)).div(n.mul(n));
  const ct = sqrt(max(float(1).sub(st2), float(0)));
  const rs = c.sub(n.mul(ct)).div(c.add(n.mul(ct)));
  const rp = n.mul(c).sub(ct).div(n.mul(c).add(ct));
  return select(st2.greaterThanEqual(1), float(1), rs.mul(rs).add(rp.mul(rp)).mul(0.5));
}

/**
 * sea.ts `seaGlint` as nodes: what water of normal `n` sends toward `v` of light from `l`, per unit of that light square
 * on, `s2` the mean square slope of the waves too fine to be drawn and `mirrors(c)` the liquid's reflectance at the
 * cosine c. For use inside an `Fn`.
 */
export function seaGlintNode(n: Node<"vec3">, l: Node<"vec3">, v: Node<"vec3">, s2: Node<"float">, mirrors: (c: Node<"float">) => Node<"float">): Node<"float"> {
  const h = normalize(l.add(v)).toVar();
  const cb = max(dot(n, h), 1e-2).toVar();
  const cb2 = cb.mul(cb).toVar();
  const facets = exp(float(1).sub(cb2).div(cb2).div(s2).negate()).div(s2.mul(cb2).mul(cb2).mul(Math.PI));
  const [mv, ml] = [max(dot(n, v), 1e-3).toVar(), max(dot(n, l), 1e-3).toVar()];
  const hidden = (m: Node<"float">): Node<"float"> => {
    const a = m.div(sqrt(s2.mul(max(float(1).sub(m.mul(m)), 1e-6)))).toVar();
    return max(float(1).sub(a.mul(1.259)).add(a.mul(a).mul(0.396)), 0).div(a.mul(3.535).add(a.mul(a).mul(2.181))).mul(float(a.lessThan(1.6)));
  };
  return mirrors(clamp(dot(v, h), 0, 1)).mul(facets).div(mv.mul(4).mul(hidden(mv).add(hidden(ml)).add(1))).mul(float(dot(n, l).greaterThan(0)));
}

/**
 * sea.ts `roughMirror` as nodes, for an eye looking along `view` at water of normal `n`: the share of the sky's light it throws
 * back, and the way that light came. On water with no undrawn waves both are a flat mirror's. For use inside an `Fn`.
 */
export function roughMirrorNode(view: Node<"vec3">, n: Node<"vec3">, s2: Node<"float">, mirrors: (c: Node<"float">) => Node<"float">): { share: Node<"float">; from: Node<"vec3"> } {
  const sd = sqrt(s2.mul(0.5)).toVar();
  const along = vec2(view.x, view.y).div(max(length(vec2(view.x, view.y)), 1e-4)).toVar();
  const seen = float(1e-6).toVar();
  const back = float(1e-7).toVar();
  const from = vec3(0, 0, 0).toVar();
  for (let i = 0; i < TILTS.looks; i++) {
    const t = TILTS.across * ((2 * (i + 0.5)) / TILTS.looks - 1);
    const m = normalize(vec3(n.xy.sub(along.mul(sd.mul(t))), n.z)).toVar();
    const faces = max(dot(view, m).negate(), 0).toVar();
    const w = faces.mul(Math.exp((-t * t) / 2)).toVar();
    const thrown = w.mul(mirrors(faces)).toVar();
    seen.addAssign(w);
    back.addAssign(thrown);
    // Thrown under level it meets the next wave, and goes up from there much as it came.
    const r = view.add(m.mul(faces.mul(2))).toVar();
    from.addAssign(vec3(r.xy, r.z.abs()).mul(thrown));
  }
  return { share: back.div(seen), from: normalize(from.add(vec3(0, 0, 1e-7))) };
}

/**
 * The ripples under the trains (sea.ts `RIPPLES`) at `site` (m), for an eye whose pixel spans `dx` and `dy` of it: their
 * slope where they are wide enough to show, and the mean square slope of what is not. `s2` theirs in all, `wind` the way
 * they run (radians from east), `t` seconds, `g` the world's gravity. For use inside an `Fn`.
 */
export function ripplesNode(site: Node<"vec2">, dx: Node<"vec2">, dy: Node<"vec2">, s2: Node<"float">, wind: Node<"float">, t: Node<"float">, g: Node<"float">): { slope: Node<"vec2">; unseen: Node<"float"> } {
  const waves = RIPPLES.lengths_m.length * RIPPLES.turns.length;
  const each = s2.mul(RIPPLES.drawn / waves).toVar();
  const steep = sqrt(each.mul(2)).toVar();
  const slope = vec2(0, 0).toVar();
  const unseen = s2.mul(1 - RIPPLES.drawn).toVar();
  RIPPLES.lengths_m.forEach((length_m, i) => {
    const w = sqrt(g.mul((2 * Math.PI) / length_m)).mul(t).toVar();
    RIPPLES.turns.forEach((turn, j) => {
      const a = wind.add(turn + i * RIPPLES.askew);
      const way = vec2(cos(a), sin(a)).toVar();
      const k = ((2 * Math.PI) / length_m) * (1 + 0.13 * j);
      const shows = waveShows(dx.dot(way).abs().add(dy.dot(way).abs()).mul(k)).toVar();
      // Three or four even waves at one length cross in a lattice, which by day showed as a weave on the near water (the PC,
      // 2 Jan 2027): each is bent over and over, and comes in groups, so no two stretches of it are alike.
      const [along, over] = [way.dot(site).mul(k).toVar(), vec2(way.y.negate(), way.x).dot(site).mul(k).toVar()];
      const wander = sin(over.mul(RIPPLES.bend.again).sub(along.mul(RIPPLES.bend.again * 0.6)).add(5.2 * i + 1.3 * j)).mul(RIPPLES.bend.more).toVar();
      const bent = sin(over.mul(RIPPLES.bend.over).add(wander).add(i + 2.1 * j)).mul(RIPPLES.bend.by).add(wander.mul(0.7));
      const group = sin(along.mul(RIPPLES.groups.over).sub(w.mul(RIPPLES.groups.over / 2)).add(over.mul(RIPPLES.groups.over * 0.7)).add(wander).add(3.3 * j + i)).mul(RIPPLES.groups.by).add(1).div(Math.sqrt(1 + RIPPLES.groups.by ** 2 / 2));
      slope.addAssign(way.mul(cos(along.sub(w).add(bent).add(1.7 * i + 4.3 * j)).mul(steep).mul(shows).mul(group)));
      unseen.addAssign(each.mul(float(1).sub(shows.mul(shows))));
    });
  });
  return { slope, unseen };
}

/**
 * Glitter: waves too fine to draw still catch the light one by one. Each small patch of water about a pixel wide is given a slope of
 * its own, drawn from the same bell curve, rising and falling as waves do, and only the rest of `unseen` is left to spread evenly, so over
 * many patches the light is the same as with none. For use inside an `Fn`.
 */
export function glitterNode(site: Node<"vec2">, dx: Node<"vec2">, dy: Node<"vec2">, unseen: Node<"float">, t: Node<"float">, g: Node<"float">): Node<"vec2"> {
  const wide = exp2(ceil(log2(max(min(length(dx), length(dy)).mul(1.5), 1e-3)))).toVar();
  const cell = floor(site.div(wide)).toVar();
  const seed = int(cell.x).mul(1973).add(int(cell.y).mul(9277)).toUint().toVar();
  const far = sqrt(log(max(hash(seed), 1e-4)).mul(-2)).toVar();
  const turn = hash(seed.add(7919)).mul(2 * Math.PI).add(sqrt(g.mul(Math.PI).div(max(wide, 0.05))).mul(hash(seed.add(104729)).add(0.5)).mul(t)).toVar();
  return vec2(cos(turn), sin(turn)).mul(far).mul(sqrt(unseen.mul(RIPPLES.glitter / 2)));
}
