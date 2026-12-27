// A shadow's edge as an even slope. three's own filter takes five looks turned by a pattern of the screen, which leaves
// an edge toothed where a texel is several pixels wide, close to a ship (two blind critics, 27 Dec 2026). This is the
// 5 by 5 tent in nine looks, each let the card blend four texels (Castano, "Shadow Mapping Summary", 2013).
import { float, floor, Fn, texture, vec2 } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Where the three looks along one side fall, in texels from the corner the point is nearest, and what each counts for, for a point `s` past it (-0 to 1). */
export function tentLooks<S>(s: S, o: { k(v: number): S; add(a: S, b: S): S; mul(a: S, b: S): S; div(a: S, b: S): S }): { at: S[]; share: S[] } {
  const line = (m: number, c: number) => o.add(o.mul(s, o.k(m)), o.k(c));
  const share = [line(-3, 4), o.k(7), line(3, 1)];
  return { share, at: [o.add(o.div(line(-2, 3), share[0]!), o.k(-2)), o.div(line(1, 3), o.k(7)), o.add(o.div(s, share[2]!), o.k(2))] };
}

const NODES = { k: (v: number): N => float(v), add: (a: N, b: N): N => a.add(b), mul: (a: N, b: N): N => a.mul(b), div: (a: N, b: N): N => a.div(b) };

/** The filter, as three's `shadow.filterNode` takes one. */
export const tentShadow = Fn(({ depthTexture, shadowCoord, shadow }: N) => {
  const px = shadow.mapSize.x as number;
  const at: N = shadowCoord.xy.mul(px).toVar();
  const base: N = floor(at.add(0.5)).toVar();
  const s: N = at.add(0.5).sub(base).toVar();
  const [u, v] = [tentLooks<N>(s.x, NODES), tentLooks<N>(s.y, NODES)];
  let sum: N = float(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const look: N = texture(depthTexture, base.sub(0.5).add(vec2(u.at[i], v.at[j])).div(px));
      sum = sum.add(look.compare(shadowCoord.z).mul(u.share[i]).mul(v.share[j]));
    }
  return sum.div(144);
}) as unknown;
