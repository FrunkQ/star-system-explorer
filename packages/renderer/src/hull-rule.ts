// How a megastructure's hull is laid out (MY0, MY2; design SSE4-megastructure-shipyard-design.md 6.2 and 6.3). A plot is one
// square of hull a few kilometres across, given over to one district. Inside it, ground is cut in two or four again and
// again, unevenly, as real sites are; a piece may be raised into a block, on which the cutting goes on; may be a port; or
// may be left plain. Everything follows from the plot's key, so a plot is the same whoever looks, from however far.
//
// One text for the processor, which places blocks as shapes and lists ports, and the graphics card, which works the same
// layout out at a pixel for all that is too small to be a shape. A look only: no sum reads it (fudge row MY-hull-decoration).
import type { Cell, HullOps } from "./hull-ops.ts";

/** What a district's plots are built like: one row of the pack's table, as numbers. */
export interface DistrictRule<F> {
  /** How often a piece is raised, is left plain, and is a port, 0 to 1. */
  raise: F;
  stop: F;
  port: F;
  /** A block's height as a share of its narrow side, and the most it may be, metres. */
  relief: F;
  cap_m: F;
  /** Half the width of the ways round a plot, metres. */
  street_m: F;
}

/** Cuts from a plot down to its smallest pieces. */
export const CUTS = 9;
/** Pieces no wider than this are cut no more, metres. */
export const LEAST_M = 6;
/** A port's narrow side, metres. */
export const PORT_M = [36, 260] as const;
/** What a point is on. */
export const ROOF = 0;
export const STREET = 1;
export const PORT = 2;

/** Half the width of the way along a plot's edge: wider where a larger square ends there too (`rank`, 0 to 3). */
export const wayWidth = <F, K, B>(o: HullOps<F, K, B>, d: DistrictRule<F>, rank: F): F => o.mul(d.street_m, o.add(o.k(1), o.mul(rank, o.k(0.9))));

/** Where a piece is cut: at `u` along it and `v` up it; a piece much longer than wide is cut across only. */
export function cutOf<F, K, B>(o: HullOps<F, K, B>, key: K, w: F, h: F): { u: F; v: F; byU: B; byV: B } {
  const a = o.draw(key, 1);
  const at = (x: F, side: F) => o.mul(side, o.add(o.k(0.34), o.mul(x, o.k(0.32))));
  return { u: o.hold(at(o.hi(a), w)), v: o.hold(at(o.lo(a), h)), byU: o.lt(h, o.mul(w, o.k(1.5))), byV: o.lt(w, o.mul(h, o.k(1.5))) };
}

/** What becomes of a piece `w` by `h`: whether it is a port, is raised (by `tall`, in from its edges by `margin`), or is cut no more. */
export function fateOf<F, K, B>(o: HullOps<F, K, B>, key: K, w: F, h: F, d: DistrictRule<F>): { port: B; raised: B; plain: B; margin: F; tall: F } {
  const [a, b] = [o.draw(key, 2), o.draw(key, 3)];
  const s = o.hold(o.min(w, h));
  const fits = o.and(o.lt(o.k(PORT_M[0]), s), o.and(o.lt(s, o.k(PORT_M[1])), o.lt(o.max(w, h), o.mul(s, o.k(2.2)))));
  // Small things stand taller for their width than large ones do.
  const steep = o.add(o.k(1), o.div(o.k(30), o.add(s, o.k(10))));
  return {
    port: o.and(fits, o.lt(o.hi(a), d.port)),
    // The least of them are fewer, so a roof is mostly roof.
    raised: o.lt(o.lo(a), o.mul(d.raise, o.add(o.k(0.5), o.mul(o.k(0.5), o.min(o.k(1), o.div(s, o.k(70))))))),
    plain: o.lt(o.sub(o.k(1), d.stop), o.hi(a)),
    margin: o.hold(o.mul(s, o.add(o.k(0.04), o.mul(o.hi(b), o.k(0.11))))),
    tall: o.hold(o.min(d.cap_m, o.mul(o.mul(d.relief, o.mul(s, steep)), o.add(o.k(0.25), o.mul(o.lo(b), o.k(0.75)))))),
  };
}

/** What stands at a point of a plot. */
export interface HullPoint<F, K> {
  /** Its height above the hull, metres. */
  z: Cell<F>;
  /** ROOF (or bare hull), STREET or PORT. */
  kind: Cell<F>;
  /** Where in its piece it is, and the piece's sides, metres. */
  x: Cell<F>;
  y: Cell<F>;
  w: Cell<F>;
  h: Cell<F>;
  key: Cell<K>;
  /** The way to the nearest wall of the block it is on or beside, and how tall that wall is. */
  edge: Cell<F>;
  wall: Cell<F>;
  /** To the nearest cut between two pieces, raised or not. */
  seam: Cell<F>;
}

/**
 * The plot at (x, y) metres from its corner. `side`: the plot's own, metres; `ranks`: of its left, right, near and far edges;
 * `finest`: pieces narrower than this are not looked into.
 */
export function hullPoint<F, K, B>(o: HullOps<F, K, B>, key: K, x: F, y: F, side: F, ranks: readonly [F, F, F, F], d: DistrictRule<F>, finest: F): HullPoint<F, K> {
  const zero = o.k(0);
  const ways = ranks.map((r) => wayWidth(o, d, r)) as [F, F, F, F];
  const q = {
    z: o.cell(zero),
    kind: o.cell(zero),
    x: o.cell(o.sub(x, ways[0])),
    y: o.cell(o.sub(y, ways[2])),
    w: o.cell(o.sub(side, o.add(ways[0], ways[1]))),
    h: o.cell(o.sub(side, o.add(ways[2], ways[3]))),
    key: o.keyCell(key),
    edge: o.cell(o.k(1e6)),
    wall: o.cell(zero),
    seam: o.cell(o.k(1e6)),
  };
  const on = o.cell(o.k(1));
  /** To the nearest side of a piece, less than 0 outside it. */
  const within = (m: F) => o.min(o.min(o.sub(q.x.get(), m), o.sub(o.sub(q.w.get(), m), q.x.get())), o.min(o.sub(q.y.get(), m), o.sub(o.sub(q.h.get(), m), q.y.get())));
  o.when(o.lt(within(zero), zero), () => {
    q.kind.set(o.k(STREET));
    q.edge.set(o.sub(zero, within(zero)));
    on.set(zero);
  });
  const least = o.max(finest, o.k(LEAST_M));
  o.loop(CUTS, on, () => {
    const [w, h] = [o.hold(q.w.get()), o.hold(q.h.get())];
    const c = cutOf(o, q.key.get(), w, h);
    const [right, up] = [o.cell(zero), o.cell(zero)];
    o.when(c.byU, () => {
      q.seam.set(o.min(q.seam.get(), o.max(o.sub(q.x.get(), c.u), o.sub(c.u, q.x.get()))));
      right.set(o.sel(o.lt(q.x.get(), c.u), zero, o.k(1)));
      q.w.set(o.sel(o.lt(q.x.get(), c.u), c.u, o.sub(w, c.u)));
      q.x.set(o.sub(q.x.get(), o.mul(right.get(), c.u)));
    });
    o.when(c.byV, () => {
      q.seam.set(o.min(q.seam.get(), o.max(o.sub(q.y.get(), c.v), o.sub(c.v, q.y.get()))));
      up.set(o.sel(o.lt(q.y.get(), c.v), zero, o.k(1)));
      q.h.set(o.sel(o.lt(q.y.get(), c.v), c.v, o.sub(h, c.v)));
      q.y.set(o.sub(q.y.get(), o.mul(up.get(), c.v)));
    });
    q.key.set(o.child(q.key.get(), right.get(), up.get()));
    const f = fateOf(o, q.key.get(), q.w.get(), q.h.get(), d);
    // Decided before anything it is decided from moves.
    const [port, raised, plain] = [f.port, f.raised, f.plain].map((b) => o.hold(o.sel(b, o.k(1), zero))) as [F, F, F];
    const is = (v: F) => o.lt(o.k(0.5), v);
    o.when(is(port), () => {
      q.kind.set(o.k(PORT));
      on.set(zero);
    });
    o.when(is(o.sub(raised, port)), () => {
      const inside = o.hold(within(f.margin));
      q.wall.set(f.tall);
      o.when(o.lt(inside, zero), () => {
        q.kind.set(o.k(STREET));
        q.edge.set(o.sub(zero, inside));
        on.set(zero);
      });
      o.when(o.lt(zero, inside), () => {
        q.edge.set(inside);
        q.seam.set(inside);
        q.z.set(o.add(q.z.get(), f.tall));
        q.x.set(o.sub(q.x.get(), f.margin));
        q.y.set(o.sub(q.y.get(), f.margin));
        q.w.set(o.sub(q.w.get(), o.mul(f.margin, o.k(2))));
        q.h.set(o.sub(q.h.get(), o.mul(f.margin, o.k(2))));
      });
    });
    o.when(is(plain), () => on.set(zero));
    o.when(o.lt(o.max(q.w.get(), q.h.get()), least), () => on.set(zero));
  });
  return q;
}

/** How a square of hull at any size differs in tone from the hull's own: a small shift either way, never a hue. */
export const toneOf = <F, K, B>(o: HullOps<F, K, B>, key: K): F => o.sub(o.hi(o.draw(key, 7)), o.k(0.5));

/** Which district a plot is: mostly its neighbourhood's (`zone`), now and then one of its own. `upTo`: each district's share added to those before it. */
export function districtOf<F, K, B>(o: HullOps<F, K, B>, plot: K, zone: K, upTo: readonly F[]): F {
  const own = o.draw(plot, 8);
  const x = o.sel(o.lt(o.hi(own), o.k(0.45)), o.lo(own), o.hi(o.draw(zone, 9)));
  return upTo.slice(0, -1).reduce((n, share) => o.add(n, o.sel(o.lt(x, share), o.k(0), o.k(1))), o.k(0));
}
