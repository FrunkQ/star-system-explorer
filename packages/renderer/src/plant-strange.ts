// Plants that are not trees (VG6): the body plans a world unlike Earth grows beside branches with small leaves (kernel
// sse-life plants.rs `PLANS`). Each still does the one job, holding a surface up to a star, but as a few great sheets
// rather than many small ones, laid out by the kind's own symmetry: `fold` times round the stem, `twist` turns up it,
// `lobes` on an edge. Alex, 25 Dec 2026: "crazy sizes/shaped leaves different symmetries".
//
// The same unit plant as plant-shapes.ts: foot at the origin, 1 tall, its crown 1 wide. The draw stretches heights by the
// plant's height and widths by its width, so anything meant to be round is worked here with `q`, width over height.
import type { PlantKind } from "../../ui-contract/src/index.ts";
import { crownRadius } from "./ground-plants.ts";
import { mix32, unit24 } from "./place-noise.ts";
import { Builder, type PlantShape, type V } from "./plant-shapes.ts";

const TAU = 2 * Math.PI;

/** What every plan is worked from. */
interface Frame {
  b: Builder;
  k: PlantKind;
  /** Width over height. */
  q: number;
  rnd: () => number;
  /** 1 near the eye, less for the lighter shape: how finely a sheet is cut. */
  fine: number;
  fold: number;
  stem: number;
  axis: (z: number) => V;
  /** The way the plant faces, radians. */
  face: number;
}

const steps = (f: Frame, n: number) => Math.max(3, Math.round(n * f.fine));

/** The stem to height `top`, bent as the kind leans. */
function stem(f: Frame, top: number, end = 0.35) {
  if (top <= 0.01) return;
  const n = f.fine < 1 ? 3 : 7;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(i / n) * top, ((i + 1) / n) * top];
    const r = (z: number) => f.stem * (1 - (1 - end) * (z / top)) * (z < 0.02 ? 1.4 : 1);
    f.b.limb(f.axis(a), f.axis(b), r(a), r(b), f.fine < 1 ? 4 : 8, 0.3 + 0.5 * a);
  }
}

/** A sheet's outline at `u` along it: narrow at both ends, its edge cut into lobes. */
const outline = (f: Frame, u: number) => Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, Math.max(0, u)), 0.75)), 0.6) * (f.k.lobes ? 0.8 + 0.2 * Math.cos(TAU * f.k.lobes * u) : 1);
/** Ribs across a sheet, light and dark by turns, as the shader reads a leaf's own number. */
const ribs = (n: number) => (_u: number, v: number) => (Math.floor(v * n) % 2 ? 0.85 : 0.15);

/** Whorls of great blades, each a good part of the plant long. */
function sails(f: Frame) {
  const { k, q } = f;
  stem(f, 0.93);
  const tiers = Math.max(1, Math.min(4, k.tiers));
  for (let t = 0; t < tiers; t++) {
    const s = tiers === 1 ? 0.6 : (t + 0.35) / tiers;
    const z0 = k.clear + (1 - k.clear) * s * 0.92;
    const R = tiers === 1 ? 0.5 : 0.5 * Math.max(0.35, crownRadius(k.crown, Math.min(0.9, s)));
    const wide = R * (0.35 + 0.75 * k.leaf_aspect) * Math.min(1, 5 / f.fold);
    const sag = 0.25 + 0.9 * k.droop;
    for (let i = 0; i < f.fold; i++) {
      // Each whorl stands in the gaps of the one below, turned further by the kind's twist.
      const a = f.face + (TAU * (i + 0.5 * (t % 2))) / f.fold + (TAU * k.twist * t) / tiers / f.fold;
      const [o, own] = [f.axis(z0), f.rnd()];
      f.b.sheet(
        (u, v) => {
          const w = (2 * v - 1) * wide * outline(f, u);
          const c = 2 * v - 1;
          const roll = 0.5 * k.twist * u;
          const r = R * u * (1 - 0.12 * sag * u);
          const up = q * R * (0.9 * u - sag * u * u + 0.22 * c * c * (1 - 0.5 * u)) + q * w * Math.sin(roll) * 0.6;
          return [o[0] + Math.cos(a) * r - Math.sin(a) * w * Math.cos(roll), o[1] + Math.sin(a) * r + Math.cos(a) * w * Math.cos(roll), o[2] + up];
        },
        steps(f, 14),
        steps(f, 6),
        (u) => 0.55 + 0.45 * Math.min(1, u + s),
        (u, v) => 0.5 * own + 0.5 * ribs(6)(u, v),
      );
    }
  }
}

/** One flat fan, pleated like a hand of cards: two-fold, like nothing with a trunk on Earth but a traveller's palm. */
function fan(f: Frame) {
  const { k, q } = f;
  const z0 = Math.min(0.55, k.clear);
  // The stem runs up into the fan, so its ribs spread out of it.
  stem(f, z0 + 0.12 * (1 - z0), 0.25);
  const o = f.axis(z0);
  const pleats = 7 + 2 * k.lobes;
  const open = 1.15 + 0.5 * k.leaf_aspect;
  f.b.sheet(
    (u, v) => {
      const t = (2 * v - 1) * open;
      // A scalloped rim, each rib run out to its own point.
      const r = u * (0.86 + 0.14 * Math.abs(Math.cos(Math.PI * pleats * v)));
      const fold = 0.035 * u * Math.cos(TAU * pleats * v) + 0.12 * k.twist * u * (2 * v - 1) * 0.5;
      const x = 0.5 * r * Math.sin(t);
      const [c, s] = [Math.cos(f.face), Math.sin(f.face)];
      return [o[0] + x * c - fold * s, o[1] + x * s + fold * c, o[2] + (1 - z0) * (r * Math.max(-0.35 / Math.max(1, q), Math.cos(t)) * (1 - 0.15 * k.droop * u))];
    },
    steps(f, 9),
    pleats * (f.fine < 1 ? 2 : 4),
    (u) => 0.6 + 0.4 * u,
    (u, v) => 0.5 * ribs(2 * pleats)(u, v) + 0.4 * u,
  );
}

/** Ribbons wound round the stem, one for each fold up to three. */
function spiral(f: Frame) {
  const { k, q } = f;
  stem(f, 0.97, 0.2);
  const arms = Math.min(3, Math.max(1, f.fold - 2));
  const turns = (Math.sign(k.twist) || 1) * (1.4 + Math.abs(k.twist));
  const from = Math.min(0.5, k.clear);
  for (let i = 0; i < arms; i++) {
    f.b.sheet(
      (u, v) => {
        const z = from + (1 - from) * u * 0.96;
        const R = 0.5 * Math.max(0.05, crownRadius(Math.min(1, k.crown), 0.06 + 0.92 * u)) * (k.lobes ? 0.88 + 0.12 * Math.cos(TAU * k.lobes * 3 * u) : 1);
        const a = f.face + (TAU * i) / arms + TAU * turns * u;
        const r = R * (0.06 + 0.94 * v);
        const o = f.axis(z);
        // Dished, and tipped so its rim hangs or rises.
        return [o[0] + r * Math.cos(a), o[1] + r * Math.sin(a), z + q * R * (0.35 * v * v - 0.5 * k.droop * v)];
      },
      Math.round(Math.abs(turns) * (f.fine < 1 ? 11 : 26)),
      steps(f, 4),
      (u, v) => 0.4 + 0.3 * u + 0.3 * v,
      (_u, v) => 0.15 + 0.75 * v,
    );
  }
}

/** Shallow bowls: one crowning the stem, the rest held out on arms. */
function dishes(f: Frame) {
  const { k, q } = f;
  const top = 0.86;
  stem(f, top, 0.5);
  const bowl = (o: V, R: number, tip: number, a: number, own: number) =>
    f.b.sheet(
      (u, v) => {
        const t = TAU * v;
        const r = R * u * (k.lobes ? 1 - 0.14 * u * (0.5 + 0.5 * Math.cos(k.lobes * t)) : 1);
        const x = r * Math.cos(t);
        return [o[0] + x * Math.cos(a) - r * Math.sin(t) * Math.sin(a), o[1] + x * Math.sin(a) + r * Math.sin(t) * Math.cos(a), o[2] + q * (R * 0.5 * u * u + tip * x)];
      },
      steps(f, 5),
      steps(f, 22),
      (u) => 0.5 + 0.5 * u,
      (u) => 0.3 * own + 0.7 * (f.fine < 0.6 ? 0.8 : Math.floor(u * 5) % 2 ? 0.2 : 1),
    );
  bowl(f.axis(top), 0.2 + 0.28 * k.leaf_aspect, 0, 0, f.rnd());
  const tiers = Math.max(1, Math.min(3, k.tiers - 1));
  for (let t = 0; t < tiers; t++)
    for (let i = 0; i < f.fold; i++) {
      const a = f.face + (TAU * (i + t / tiers)) / f.fold;
      const s = (t + 0.5) / tiers;
      const z = k.clear + (top - k.clear) * s * 0.85;
      const R = Math.min(0.24, 0.1 + 0.6 / f.fold / 2) * (1.15 - 0.4 * s);
      const reach = 0.5 - R;
      const at: V = [Math.cos(a) * reach, Math.sin(a) * reach, z + 0.05 * f.rnd()];
      f.b.limb(f.axis(Math.max(0.02, z - 0.1)), at, f.stem * 0.4, f.stem * 0.22, 5, 0.45);
      bowl(at, R, 0.25, a, f.rnd());
    }
}

/** Round bodies on arms, big and small: a skin of collector round a store of water. */
function globes(f: Frame) {
  const { k, q } = f;
  const R0 = Math.min(0.3, 0.16 + 0.14 * k.leaf_aspect);
  const top = Math.max(0.3, 1 - 2 * R0 * q);
  stem(f, top, 0.5);
  const ball = (o: V, R: number, own: number) =>
    f.b.sheet(
      (u, v) => {
        // Ribbed like a gourd by the kind's lobes, and slung lower the more it hangs.
        const [p, t] = [Math.PI * u, TAU * v];
        const r = R * Math.sin(p) * (1 + (k.lobes ? 0.09 * Math.cos(k.lobes * t) : 0));
        return [o[0] + r * Math.cos(t), o[1] + r * Math.sin(t), o[2] + q * R * (1 - Math.cos(p)) * (1 + 0.25 * k.droop)];
      },
      steps(f, 9),
      steps(f, 16),
      (u) => 0.3 + 0.7 * u,
      (u, v) => (k.lobes ? 0.5 + 0.4 * Math.cos(k.lobes * TAU * v) : 0.5 * own + 0.5 * (Math.floor(u * 9) % 2)),
    );
  // Kept inside the plant's own height where it is broad for it.
  ball(f.axis(top), Math.min(R0, (1 - top) / (2.5 * q)), f.rnd());
  const tiers = Math.max(1, Math.min(3, k.tiers));
  for (let t = 0; t < tiers; t++)
    for (let i = 0; i < f.fold; i++) {
      const a = f.face + (TAU * (i + 0.5 * t)) / f.fold + k.twist * t * 0.4;
      const s = (t + 0.4) / tiers;
      const R = Math.min(R0 * (0.75 - 0.35 * s) * (0.7 + 0.5 * f.rnd()), 1.1 / f.fold, 0.3 / q);
      const z = Math.min(k.clear + (top - k.clear) * s, 1 - 2.5 * q * R);
      const reach = Math.max(0.12, (0.5 - R) * (1 - 0.35 * s));
      const at: V = [Math.cos(a) * reach, Math.sin(a) * reach, z + 0.04];
      f.b.limb(f.axis(Math.max(0.02, z - 0.08)), at, f.stem * 0.4, f.stem * 0.22, 5, 0.45);
      ball(at, R, f.rnd());
    }
}

/** Hoops of ribbon one inside another, turned about the stem: light from any side finds a face. */
function hoops(f: Frame) {
  const { k } = f;
  const z0 = Math.min(0.4, k.clear);
  stem(f, z0 + 0.03, 0.7);
  const n = Math.max(2, Math.min(6, Math.ceil(f.fold / 1.5)));
  const o = f.axis(z0);
  for (let i = 0; i < n; i++) {
    const a = f.face + (Math.PI * i) / n;
    const size = 1 - 0.13 * i;
    const own = f.rnd();
    const wide = (0.05 + 0.11 * k.leaf_aspect) * size;
    f.b.sheet(
      (u, v) => {
        const t = TAU * u;
        const w = (2 * v - 1) * wide * (k.lobes ? 0.8 + 0.2 * Math.cos(k.lobes * t) : 1);
        // Twisted along its own length by whole half turns, so it closes on itself.
        const roll = Math.round(k.twist) * t;
        const x = 0.5 * size * Math.sin(t) + w * Math.sin(roll) * Math.sin(t);
        const y = w * Math.cos(roll);
        return [o[0] + x * Math.cos(a) - y * Math.sin(a), o[1] + x * Math.sin(a) + y * Math.cos(a), o[2] + ((1 - z0) * size * (1 - Math.cos(t))) / 2];
      },
      steps(f, 34),
      steps(f, 3),
      (u) => 0.4 + 0.6 * Math.sin(Math.PI * u),
      (_u, v) => 0.5 * own + 0.5 * (Math.abs(v - 0.5) < 0.2 ? 1 : 0),
    );
  }
}

/** Ribbons from the ground, as tall as the plant, arching over under their own weight. */
function ribbons(f: Frame) {
  const { k } = f;
  const n = f.fold * (k.part === "ground" ? 1 : 2);
  for (let i = 0; i < n; i++) {
    const inner = i % 2;
    const a = f.face + (TAU * i) / n;
    const h = (inner ? 1 : 0.72) * (0.9 + 0.1 * f.rnd());
    const reach = (inner ? 0.28 : 0.5) * (0.5 + 0.5 * k.droop + 0.3 * f.rnd());
    const wide = Math.min(0.16, 0.05 + 0.12 * k.leaf_aspect) * (inner ? 1 : 0.8);
    const own = f.rnd();
    f.b.sheet(
      (u, v) => {
        const w = (2 * v - 1) * wide * Math.pow(Math.max(0, 1 - u), 0.35) * (0.45 + 0.55 * Math.min(1, 4 * u)) * (k.lobes ? 0.82 + 0.18 * Math.cos(TAU * k.lobes * u) : 1);
        const t = a + 0.5 * Math.PI + Math.PI * k.twist * u;
        const r = 0.04 + Math.min(0.46, reach) * u * u;
        // Up, then over: the tip hangs below the bend.
        const z = h * (u < 0.7 ? Math.sin((Math.PI * u) / 1.4) : 1 - (0.5 + k.droop) * (u - 0.7) * (u - 0.7) * 3.2) - 0.03;
        return [r * Math.cos(a) + w * Math.cos(t), r * Math.sin(a) + w * Math.sin(t), z];
      },
      steps(f, 20),
      steps(f, 3),
      (u) => 0.35 + 0.65 * u,
      (_u, v) => 0.4 * own + 0.6 * (Math.abs(v - 0.5) < 0.2 ? 0 : 1),
    );
  }
}

const MAKE = { sails, fan, spiral, dishes, globes, hoops, ribbons } as const;

/** The unit shape of a kind that is not built of branches. */
export function strange(k: PlantKind, variant: number, weight: 0 | 1): PlantShape {
  const seed = mix32((0x73747267 ^ (variant * 7919)) >>> 0);
  let c = 0;
  const rnd = () => unit24(mix32((seed ^ mix32(++c)) >>> 0));
  const q = Math.max(0.05, k.width);
  const lean = Math.tan(Math.min(0.45, ((k.lean_deg + 1.5) * Math.PI) / 180));
  const b = new Builder();
  const make = k.plan === "branches" ? sails : MAKE[k.plan];
  make({
    b,
    k,
    q,
    rnd,
    fine: k.part === "ground" ? 0.4 : k.part === "bush" ? (weight ? 0.5 : 0.7) : weight ? 0.45 : 1,
    fold: Math.max(2, k.fold),
    // The draw lays the plant's own width on, so its stem is thinned to match.
    stem: Math.min(0.12, Math.max(0.004, k.stem / 2) / q),
    axis: (z) => [lean * z * z * 0.5, 0.2 * lean * Math.sin(z * 4 + variant), z],
    // The same way on every variant, so a kind's far pictures (plant-cards.ts) fit them all; where each stands turns it.
    face: 0,
  });
  return b.done();
}
