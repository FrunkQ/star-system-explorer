// Plating: how a hull is put together (YD12a). Panels of many sizes, as plates are cut to fit what is behind them, and no
// two quite alike: each a little off in tone, in shine and in how flat it sits, so light catches each its own way.
// Round them seams with fixings; on some a hatch, a vent or a filler cap; here and there one that was replaced; and at the
// edges, more the longer a craft has worked, paint worn to the metal. Alex, 27 Dec 2026: "not literal dirt - just less
// perfect", "realism - a roughness and vary of texture maybe".
//
// One function works all of it out at a point in metres on the surface, over the same small set of operations as the
// textures (texture-recipe.ts), so the processor (tests, swatches) and the graphics card agree. No pictures. What is
// smaller than a pixel fades by its own size: fixings first, then seams, and a panel's own tone and shine last, so a hull
// seen whole still shows it is made of pieces. A look only: nothing here is read by a sum.
import { hash2, hash2Square, permute } from "../ladder-noise.ts";
import type { TOps } from "./texture-recipe.ts";

/** How a material is plated. */
export interface Plating {
  /** A middling panel's side, metres; panels run from about half of it to four times. */
  panel_m: number;
  /** How much one panel differs from the next, 0 to 1 (default 0.6). */
  vary?: number;
  /** The gap between two panels, metres (default: from the panel's size). */
  seam_m?: number;
  /** "plate" (default) is metal or composite, held by fixings, with hatches and vents; "blanket" is quilted cloth, soft, with snaps; "foil" is laid in sheets, with nothing on them. */
  kind?: "plate" | "blanket" | "foil";
}

/** What is one craft's own: which of all the hulls it is, and how worn. Uniforms on the graphics card, so a slider builds no shader. */
export interface HullState<S> {
  /** Moves the pattern: a whole number from 0 to 288. */
  seed: S;
  /** 0 fresh from the yard to 1 battered. */
  wear: S;
  /** 1 with hatches, vents and caps, 0 with none: a real craft is not given fittings it never had. */
  fittings: S;
}

/** Worn by a craft that says nothing of it. */
export const USUAL_WEAR = 0.35;

export interface Plated<S> {
  /** Multiplies the colour. */
  tone: S;
  /** Warmer above 0, cooler below. */
  warmth: S;
  /** Added to the roughness. */
  rough: S;
  /** How much bare metal shows, 0 to 1. */
  bare: S;
  /** Height, metres. */
  height_m: S;
  /** How the panel leans, metres a metre along and round. */
  lean: [S, S];
}

/** The most a panel leans out of true at `vary` 1 and usual wear: about a degree. */
const LEAN = 0.022;
/** Cuts of each big piece, and how often each is made. */
const CUTS = [0.92, 0.75, 0.55, 0.35];
/** Fixings: how far in from the edge, how far apart, and a head's radius, metres. */
const FIX = { in_m: 0.045, every_m: 0.14, r_m: 0.011 };

/** A blanket: how far apart its rows of stitches are, a row's half width, how wide its hem, and its snaps' spacing and radius, metres. */
const QUILT = { every_m: 0.3, thread_m: 0.004, hem_m: 0.05, snap_m: 0.3, r_m: 0.011 };

/** The plating at (x, y) metres on a surface; `px` is a pixel's size there, metres. `light`: without the finest
 * unevenness and the knocks, for a phone; the panels, and what is on them, are the same. */
export function platingAt<S>(o: TOps<S>, p: Plating, x: S, y: S, px: S, hull: HullState<S>, light = false): Plated<S> {
  const k = o.k;
  const [one, zero, half] = [k(1), k(0), k(0.5)];
  const sat = (a: S) => o.min(o.max(a, zero), one);
  const mix = (a: S, b: S, t: S) => o.add(a, o.mul(o.sub(b, a), t));
  const not = (a: S) => o.sub(one, a);
  const soft = (a: S, b: S, v: S) => {
    const t = sat(o.div(o.sub(v, a), o.max(o.sub(b, a), k(1e-6))));
    return o.mul(o.mul(t, t), o.sub(k(3), o.mul(t, k(2))));
  };
  /** 1 within `w` of nothing, its edge no harder than a pixel. */
  const within = (w: S, d: S) => {
    const e = o.max(o.mul(w, k(0.25)), o.mul(px, k(0.7)));
    return not(soft(o.sub(w, e), o.add(w, e), d));
  };
  /** What is left of a mark `w` metres wide under a pixel wider than it. */
  const seen = (w: number) => o.min(one, o.sqrt(o.div(k(w), o.max(px, k(1e-6)))));
  /** 1 where a thing `w` metres wide is drawn over several pixels, 0 where it is lost in one. */
  const clear = (w: number) => not(sat(o.sub(o.div(px, k(w * 0.4)), half)));
  /** Soft unevenness `size` metres across, `long` times longer one way, its grid turned off the panels' so it never shows. */
  const noise = (size: number, seed: number, long = 1) => {
    const [u, v] = [o.mul(o.add(o.mul(x, k(0.83)), o.mul(y, k(0.56))), k(1 / size)), o.mul(o.sub(o.mul(y, k(0.83)), o.mul(x, k(0.56))), k(1 / (size * long)))];
    const [i, j] = [o.floor(u), o.floor(v)];
    const s = (t: S) => o.mul(o.mul(t, t), o.sub(k(3), o.mul(t, k(2))));
    const [fx, fy] = [s(o.sub(u, i)), s(o.sub(v, j))];
    const [a, b, c, d] = hash2Square(o, o.add(i, hull.seed), j, seed);
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
  };
  const plate = (p.kind ?? "plate") === "plate";
  const P = p.panel_m;
  const vary = o.mul(k(p.vary ?? 0.6), o.add(k(0.65), hull.wear));

  // A big piece four panels by two, each ring of them slid round by its own amount, cut again and again across its longer side.
  const [W, H] = [4 * P, 2 * P];
  const row = o.floor(o.mul(y, k(1 / H)));
  const slid = o.add(x, o.mul(hash2(o, o.add(row, hull.seed), k(7), 5), k(W)));
  const col = o.floor(o.mul(slid, k(1 / W)));
  let [u, v] = [o.sub(slid, o.mul(col, k(W))), o.sub(y, o.mul(row, k(H)))];
  let [w, h] = [k(W), k(H)];
  const joint = o.min(o.min(u, o.sub(w, u)), o.min(v, o.sub(h, v)));
  let id = o.floor(o.mul(hash2(o, o.add(col, hull.seed), row, 11), k(289)));
  CUTS.forEach((often, i) => {
    const [a, b] = [hash2(o, id, k(i), 23), hash2(o, id, k(i), 37)];
    const cut = not(o.step(k(often), a));
    // Across the longer side, at a third, a half or two thirds.
    const long = o.step(h, w);
    const share = o.add(k(1 / 3), o.mul(o.floor(o.mul(b, k(2.999))), k(1 / 6)));
    const [cu, cv] = [o.mul(w, share), o.mul(h, share)];
    const past = mix(o.step(cv, v), o.step(cu, u), long);
    const [alongU, alongV] = [o.mul(cut, long), o.mul(cut, not(long))];
    u = o.sub(u, o.mul(o.mul(alongU, past), cu));
    v = o.sub(v, o.mul(o.mul(alongV, past), cv));
    w = mix(w, mix(cu, o.sub(w, cu), past), alongU);
    h = mix(h, mix(cv, o.sub(h, cv), past), alongV);
    id = mix(id, o.floor(o.mul(hash2(o, id, o.add(k(i + 41), past), 53), k(289))), cut);
  });
  // One draw for the panel, and each of its traits a cheap step on from that.
  const panel = o.floor(o.mul(hash2(o, o.add(id, hull.seed), o.add(col, o.mul(row, k(3))), 59), k(289)));
  const own = (n: number) => o.mul(permute(o, o.add(panel, k(n))), k(1 / 289));
  const least = o.min(w, h);
  /** From the panel's middle, and to its nearest edge. */
  const [mu, mv] = [o.sub(u, o.mul(w, half)), o.sub(v, o.mul(h, half))];
  const [eu, ev] = [o.sub(o.mul(w, half), o.abs(mu)), o.sub(o.mul(h, half), o.abs(mv))];
  const edge = o.min(eu, ev);
  /** A panel under a pixel or two is lost in the hull's average. */
  const whole = not(sat(o.sub(o.div(o.mul(px, k(2.2)), least), half)));

  // Each panel's own tone, shine and lean; one in twenty or so was replaced, with paler or darker stock.
  const newer = o.step(o.sub(k(0.965), o.mul(hull.wear, k(0.06))), own(61));
  const stock = mix(k(0.7), k(1.22), o.step(k(0.45), own(67)));
  const differs = o.mul(o.sub(own(71), half), o.mul(vary, k(0.25)));
  let tone = mix(one, mix(o.add(one, differs), stock, newer), whole);
  const warmth = o.mul(o.mul(o.sub(own(73), half), vary), o.mul(whole, k(0.09)));
  let rough = o.mul(o.mul(o.sub(own(79), half), vary), o.mul(whole, k(0.62)));
  const lean: [S, S] = [83, 89].map((n) => o.mul(o.mul(o.sub(own(n), half), k(2 * LEAN)), o.mul(vary, whole))) as [S, S];

  // Thin sheet never lies quite flat between its frames: it bows a little, in or out.
  const bow = o.mul(o.sub(one, o.mul(o.div(mu, w), o.mul(o.div(mu, w), k(4)))), o.sub(one, o.mul(o.div(mv, h), o.mul(o.div(mv, h), k(4)))));
  let height = o.mul(o.mul(bow, o.mul(o.sub(own(97), k(plate ? 0.35 : -0.6)), k((plate ? 0.006 : 0.02) * P))), o.mul(vary, whole));

  // Where hands, hoses and sunlight have been: slow patches over many panels, and a fine unevenness in the finish.
  // Each lookup is dear at a hull's full size, so the smaller ones serve again below, where the paint is worn.
  const runs = noise(P * 0.8, 157);
  const broad = o.sub(o.add(o.mul(noise(P * 2.7, 101), k(0.65)), o.mul(runs, k(0.35))), half);
  tone = o.mul(tone, o.add(one, o.mul(broad, o.add(k(0.08), o.mul(hull.wear, k(0.16))))));
  rough = o.add(rough, o.mul(broad, o.add(k(0.16), o.mul(hull.wear, k(0.2)))));
  const [brush, dimple] = light ? [half, half] : [noise(0.05, 107, 5), noise(0.31, 109, 2)];
  const fine = o.add(o.mul(o.sub(brush, half), clear(0.025)), o.mul(o.sub(dimple, half), clear(0.12)));
  rough = o.add(rough, o.mul(fine, k(0.11)));

  // Seams, and the wider joints between the big pieces.
  const gap = (p.seam_m ?? 0.006 + 0.006 * P) / 2;
  const seam = o.mul(within(k(gap), edge), seen(2 * gap));
  const join = o.mul(within(k(gap * 1.8), joint), seen(3.6 * gap));
  const line = o.max(seam, join);
  tone = o.mul(tone, not(o.mul(line, k(plate ? 0.72 : 0.4))));
  height = o.sub(height, o.mul(line, o.mul(k(Math.min(0.012, gap)), clear(2 * gap))));
  let bare = zero;
  if (plate) {
    // Fixings in a row just inside most panels' edges.
    const along = mix(u, v, o.step(eu, ev));
    const beat = o.mul(o.sub(o.sub(o.mul(along, k(1 / FIX.every_m)), o.floor(o.mul(along, k(1 / FIX.every_m)))), half), k(FIX.every_m));
    const inset = o.sub(edge, k(FIX.in_m));
    const head = o.sqrt(o.add(o.mul(inset, inset), o.mul(beat, beat)));
    const fixed = o.mul(o.step(k(0.3), own(109)), o.mul(o.step(k(0.45), least), clear(FIX.r_m * 5)));
    const fix = o.mul(o.mul(within(k(FIX.r_m), head), fixed), seen(2 * FIX.r_m));
    tone = o.mul(tone, not(o.mul(fix, k(0.38))));
    rough = o.sub(rough, o.mul(fix, k(0.15)));

    // Fittings, on panels with room for them: a hatch, a louvred vent, a filler cap.
    const kindOf = own(113);
    const room = o.mul(hull.fittings, whole);
    const roomy = (m: number) => o.step(k(m), least);
    const between = (a: number, b: number) => o.mul(o.step(k(a), kindOf), not(o.step(k(b), kindOf)));
    const hatch = o.mul(o.mul(between(0, 0.13), roomy(0.75)), room);
    const vent = o.mul(o.mul(between(0.13, 0.24), roomy(0.5)), room);
    const cap = o.mul(o.mul(between(0.24, 0.36), roomy(0.4)), room);
    /** How far outside a rounded box this point is, metres. */
    const box = (a: S, b: S, r: number) => {
      const [qu, qv] = [o.add(o.sub(o.abs(mu), a), k(r)), o.add(o.sub(o.abs(mv), b), k(r))];
      const [ou, ov] = [o.max(qu, zero), o.max(qv, zero)];
      return o.sub(o.add(o.sqrt(o.add(o.mul(ou, ou), o.mul(ov, ov))), o.min(o.max(qu, qv), zero)), k(r));
    };
    const spare = 0.14;
    const door = box(o.min(o.sub(o.mul(w, half), k(spare)), k(0.55)), o.min(o.sub(o.mul(h, half), k(spare)), k(0.42)), 0.1);
    const rim = o.mul(o.mul(within(k(0.012), o.abs(door)), seen(0.024)), hatch);
    const inDoor = o.mul(within(zero, door), hatch);
    // A handle let into it, and a frame of paint round it.
    const pull = o.mul(o.mul(within(k(0.075), o.abs(mu)), within(k(0.016), o.abs(o.sub(o.abs(mv), k(0.12))))), o.mul(hatch, clear(0.04)));
    const framed = o.mul(o.mul(within(k(0.02), o.abs(o.sub(door, k(0.05)))), seen(0.04)), o.mul(hatch, o.step(k(0.5), own(127))));
    const slot = box(o.min(o.sub(o.mul(w, half), k(0.12)), k(0.38)), o.min(o.sub(o.mul(h, half), k(0.12)), k(0.24)), 0.03);
    const inSlot = o.mul(within(zero, slot), vent);
    const blade = o.abs(o.sub(o.sub(o.mul(mv, k(1 / 0.06)), o.floor(o.mul(mv, k(1 / 0.06)))), half));
    // Slats while they can be told apart, their average once they cannot.
    const dark = mix(k(0.45), o.sub(one, o.mul(soft(k(0.16), k(0.3), blade), k(0.88))), clear(0.06));
    const out = o.sqrt(o.add(o.mul(mu, mu), o.mul(mv, mv)));
    const lid = o.add(k(0.08), o.mul(own(131), k(0.07)));
    const ring = o.mul(o.mul(within(k(0.01), o.abs(o.sub(out, lid))), seen(0.02)), cap);
    const inLid = o.mul(within(lid, out), cap);
    tone = o.mul(tone, not(o.mul(o.max(rim, ring), k(0.7))));
    tone = o.mul(tone, o.add(one, o.mul(inDoor, o.mul(o.sub(own(137), k(0.4)), k(0.3)))));
    tone = o.mul(tone, not(o.mul(pull, k(0.7))));
    tone = o.mul(tone, o.add(one, o.mul(framed, k(0.45))));
    tone = o.mul(tone, mix(one, dark, inSlot));
    tone = o.mul(tone, not(o.mul(inLid, k(0.22))));
    rough = o.add(rough, o.mul(inDoor, o.sub(k(0.1), o.mul(own(139), k(0.3)))));
    rough = o.sub(rough, o.mul(inLid, k(0.2)));
    height = o.sub(height, o.mul(o.max(rim, ring), o.mul(k(0.006), clear(0.03))));
    height = o.add(height, o.mul(o.mul(inSlot, o.mul(blade, k(0.02))), clear(0.06)));
    height = o.add(height, o.mul(inLid, k(0.008)));
    // Paint worn off outward from the seams and round a hatch, in ragged runs that come and go; on a battered hull the
    // runs join up, and knocks out on the panels show metal too.
    const chips = noise(0.09, 149);
    const rag = light ? chips : o.add(o.mul(chips, k(0.6)), o.mul(noise(0.035, 151), k(0.4)));
    const reach = o.mul(k(0.03 + 0.03 * P), o.add(k(0.35), hull.wear));
    const near = o.max(not(sat(o.div(o.sub(edge, k(gap)), reach))), o.mul(hatch, not(sat(o.div(o.abs(door), k(0.05))))));
    const give = o.add(o.mul(near, k(0.42)), o.add(o.mul(runs, k(0.4)), o.mul(rag, k(0.5))));
    const holds = o.sub(k(1.17), o.mul(hull.wear, k(0.32)));
    const worn = o.mul(soft(holds, o.add(holds, k(0.05)), give), o.step(k(0.001), near));
    const dents = o.sub(k(0.955), o.mul(hull.wear, k(0.175)));
    const knock = light ? zero : soft(dents, o.add(dents, k(0.02)), o.add(o.add(o.mul(chips, k(0.35)), o.mul(rag, k(0.4))), o.mul(runs, k(0.25))));
    bare = o.mul(o.mul(o.max(worn, knock), o.step(k(0.02), hull.wear)), o.mul(clear(0.05), not(line)));
  } else if (p.kind === "blanket") {
    // A blanket is quilted, puffed up between its stitches, with a stitched hem and snaps that hold it down.
    const quilt = (d: S, across: S): [S, S] => {
      const n = o.max(one, o.floor(o.add(o.mul(across, k(1 / QUILT.every_m)), half)));
      const t = o.mul(o.div(d, across), n);
      const mid = o.sub(o.sub(t, o.floor(t)), half);
      return [mid, o.mul(o.sub(half, o.abs(mid)), o.div(across, n))];
    };
    const [[qu, du], [qv, dv]] = [quilt(u, w), quilt(v, h)];
    const puff = o.mul(o.sub(one, o.mul(o.mul(qu, qu), k(4))), o.sub(one, o.mul(o.mul(qv, qv), k(4))));
    const sewn = o.mul(o.mul(within(k(QUILT.thread_m), o.min(du, dv)), seen(2 * QUILT.thread_m)), o.step(k(QUILT.hem_m), edge));
    const hem = o.mul(within(k(QUILT.thread_m), o.abs(o.sub(edge, k(QUILT.hem_m)))), seen(2 * QUILT.thread_m));
    const beat = o.sub(o.mul(mix(u, v, o.step(eu, ev)), k(1 / QUILT.snap_m)), o.floor(o.mul(mix(u, v, o.step(eu, ev)), k(1 / QUILT.snap_m))));
    const [aside, inset] = [o.mul(o.sub(beat, half), k(QUILT.snap_m)), o.sub(edge, k(QUILT.hem_m / 2))];
    const snap = o.mul(o.mul(within(k(QUILT.r_m), o.sqrt(o.add(o.mul(aside, aside), o.mul(inset, inset)))), seen(2 * QUILT.r_m)), clear(QUILT.r_m * 4));
    tone = o.mul(tone, not(o.mul(o.max(sewn, hem), k(0.24))));
    tone = o.mul(tone, not(o.mul(snap, k(0.5))));
    height = o.add(height, o.mul(o.add(o.mul(puff, k(0.005)), o.mul(o.sub(dimple, half), k(0.016))), o.mul(whole, clear(QUILT.every_m / 2))));
  }
  return { tone, warmth, rough, bare, height_m: height, lean };
}

/** A panel's warmth as a colour to multiply by. */
export const warmed = (warmth: number): [number, number, number] => [1 + warmth, 1, 1 - warmth];
/** Bare metal under the paint: aluminium alloy, dulled. */
export const BARE = { colour: [0.42, 0.42, 0.43] as [number, number, number], metal: 0.85, rough: 0.42 };

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** The reasons a plating is refused, or none. */
export function checkPlating(p: unknown): string[] {
  if (!p || typeof p !== "object" || Array.isArray(p)) return ["plating must be an object"];
  const t = p as Record<string, unknown>;
  const why: string[] = [];
  for (const f of Object.keys(t)) if (!["panel_m", "vary", "seam_m", "kind"].includes(f)) why.push(`plating: unknown field "${f}"`);
  if (!isNum(t.panel_m) || t.panel_m < 0.05 || t.panel_m > 1000) why.push("plating: panel_m must be from 0.05 to 1000");
  if (t.vary !== undefined && (!isNum(t.vary) || t.vary < 0 || t.vary > 1)) why.push("plating: vary must be from 0 to 1");
  if (t.seam_m !== undefined && (!isNum(t.seam_m) || t.seam_m < 0 || t.seam_m > 10)) why.push("plating: seam_m must be from 0 to 10");
  if (t.kind !== undefined && !["plate", "blanket", "foil"].includes(t.kind as string)) why.push('plating: kind must be "plate", "blanket" or "foil"');
  return why;
}
