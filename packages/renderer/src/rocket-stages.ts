// A Shipyard build read as a rocket (LP1): which of its parts burn together, what falls away and when, and the figures
// the kernel flies it by (`plan_ascent`). Any build whose engines sit on stages will do: a stage is what engines count
// their mass in or are clipped to, so nothing here knows one rocket's part names. Pure.
import { constant, type FlownRocket, type Part, type PartsPalette, type RocketEngines } from "../../ui-contract/src/index.ts";
import { placeBuild, type BuildRecipe, type ComesHome, type PlacedPart } from "./ship-build.ts";

/** What moves as one: a stage with all that falls with it, something shed on the way, or what goes to orbit. */
export interface RocketBody {
  key: string;
  name: string;
  /** Its parts in the build, by key. */
  parts: string[];
  kind: "stage" | "shed" | "load";
  /** The stage of the flown rocket it is, or that sheds it; for the load, the last. */
  stage: number;
  /** Where it starts and ends along the build, metres over the build's foot. */
  from_m: number;
  to_m: number;
}
/** A nozzle: whose it is, where its mouth is (x up the build, y east, z north) and how wide. */
export interface RocketJet {
  stage: number;
  key: string;
  at: [number, number, number];
  r_m: number;
}
export interface StagedRocket {
  flown: FlownRocket;
  bodies: RocketBody[];
  jets: RocketJet[];
  /** The stages that fly back to the pad, by their number. */
  home: { stage: number; how: ComesHome }[];
  /** Its width at heights over its foot, where it changes, lowest first; and the widest its foot is with strap-ons. */
  widths_m: [number, number][];
  foot_m: number;
  /** It hangs under a gas bag (LA5), so it starts from where that floats. */
  hung: boolean;
  notes: string[];
}

const fig = (p: Part, id: string): number | undefined => p.figures[id]?.v;
const tonnes = (p: Part): number => fig(p, "mass_t") ?? fig(p, "dry_t") ?? fig(p, "wet_t") ?? 0;
const radii = (p: Part): [number, number][] => (p.shape.profile && p.shape.profile.length > 1 ? p.shape.profile : [[0, 1], [1, 1]]);
const off = (q: PlacedPart) => Math.hypot(q.y, q.z);
const top = (q: PlacedPart) => q.x0 + q.part.shape.length_m;

export function stagedRocket(recipe: BuildRecipe, palette: PartsPalette): StagedRocket | null {
  const { placed: all, notes } = placeBuild(recipe, palette);
  // A gas bag lifts it and stays behind when it is let go (LA5), with all that lets go with the bag: none of it is flown.
  const whole = new Map(all.map((q) => [q.key, q]));
  const freed = (q: PlacedPart): string => {
    for (let k: string | undefined = q.key; k !== undefined; k = whole.get(k)?.built.on) if (whole.get(k)?.built.lets_go) return k;
    return q.key;
  };
  const bags = new Set(all.filter((q) => fig(q.part, "gas_molar_g") !== undefined).map(freed));
  const placed = all.filter((q) => !bags.has(freed(q)));
  const by = new Map(placed.map((q) => [q.key, q]));
  // Each engine to the stage that counts its mass, or that it is clipped to: one on what the rocket carries is the load's own.
  const holds = (q: PlacedPart | undefined) => !!q && (fig(q.part, "propellant_t") ?? 0) > 0;
  const stageOf = (q: PlacedPart): PlacedPart | null => {
    const s = by.get(q.built.mass_in ?? q.built.on ?? "");
    return holds(s) ? s! : null;
  };
  const burns = new Map<PlacedPart, PlacedPart[]>();
  for (const q of placed) {
    if (q.part.kind !== "engine") continue;
    const s = stageOf(q);
    if (s) (burns.get(s) ?? burns.set(s, []).get(s)!).push(q);
  }
  if (!burns.size) return null;
  const strap = (q: PlacedPart) => q.built.place === "hull" && holds(by.get(q.built.on ?? ""));
  const core = [...burns.keys()].filter((q) => !strap(q)).sort((a, b) => a.x0 - b.x0);
  if (!core.length) return null;
  // Strap-ons that are alike burn and fall together, before the stage they are on.
  const sets = new Map<string, PlacedPart[]>();
  for (const q of burns.keys()) if (strap(q)) (sets.get(q.built.sym ?? q.key) ?? sets.set(q.built.sym ?? q.key, []).get(q.built.sym ?? q.key)!).push(q);
  const groups: { of: PlacedPart[]; beside: boolean }[] = [];
  for (const c of core) {
    for (const s of sets.values()) if (s[0]!.built.on === c.key) groups.push({ of: s, beside: true });
    groups.push({ of: [c], beside: false });
  }
  const stageNo = new Map(groups.flatMap((g, i) => g.of.map((q) => [q.key, i] as const)));
  /** What lets go by itself, and everything clipped to it that is not further down. */
  const loose = placed.filter((q) => q.built.lets_go);
  const looseKey = (q: PlacedPart): string | null => {
    for (let k: string | undefined = q.key; k !== undefined && !stageNo.has(k); k = by.get(k)?.built.on) if (by.get(k)?.built.lets_go) return k;
    return null;
  };
  /** The stage a part falls with: the one it is clipped to, or stands on; past the last stage it is the load. */
  const last = groups.length - 1;
  const lastTop = top(core.at(-1)!);
  const bodies: RocketBody[] = groups.map((g, i) => ({ key: `stage-${i}`, name: g.of[0]!.part.name, parts: [], kind: "stage", stage: i, from_m: Infinity, to_m: -Infinity }));
  const load: RocketBody = { key: "load", name: "what it carries", parts: [], kind: "load", stage: last, from_m: Infinity, to_m: -Infinity };
  const sheds = new Map(loose.map((q) => [q.key, { key: `shed-${q.key}`, name: q.built.lets_go!.name ?? q.part.name, parts: [], kind: "shed", stage: Math.min(last, groups.findIndex((g) => !g.beside) + 1), from_m: Infinity, to_m: -Infinity } as RocketBody]));
  for (const q of placed) {
    const mine = stageNo.get(q.key);
    const free = looseKey(q);
    let to: RocketBody;
    if (mine !== undefined) to = bodies[mine]!;
    else if (free) to = sheds.get(free)!;
    else {
      const s = q.part.kind === "engine" ? stageOf(q) : null;
      let on: PlacedPart | undefined = q;
      while (on && !stageNo.has(on.key)) on = by.get(on.built.on ?? "");
      const n = s ? stageNo.get(s.key)! : on ? stageNo.get(on.key)! : 0;
      to = !s && n === last && q.x0 >= lastTop - 1e-3 ? load : bodies[n]!;
    }
    to.parts.push(q.key);
    to.from_m = Math.min(to.from_m, q.x0);
    to.to_m = Math.max(to.to_m, top(q));
  }

  const flownEngines = (g: { of: PlacedPart[] }, ground: boolean): RocketEngines[] => {
    const kinds = new Map<string, PlacedPart[]>();
    for (const q of g.of.flatMap((s) => burns.get(s)!)) (kinds.get(q.part.id) ?? kinds.set(q.part.id, []).get(q.part.id)!).push(q);
    return [...kinds.values()].map((qs) => {
      const p = qs[0]!.part;
      const d = qs[0]!.built.drive;
      const isp = (km_s: number | undefined) => (km_s === undefined ? undefined : (km_s * 1000) / constant("g0"));
      const f = { thrust_n: fig(p, "thrust_n") ?? d?.thrust_n, isp_s: fig(p, "isp_s") ?? isp(fig(p, "exhaust_km_s") ?? d?.exhaust_km_s), vacuum_thrust_n: fig(p, "vacuum_thrust_n"), vacuum_isp_s: fig(p, "vacuum_isp_s") };
      // A ship's drive gives its figures with no air round it, and at sea level beside them where it works there too.
      const sea = fig(p, "thrust_sea_n");
      if (sea !== undefined && f.vacuum_thrust_n === undefined) Object.assign(f, { vacuum_thrust_n: f.thrust_n, vacuum_isp_s: f.isp_s, thrust_n: sea, isp_s: isp(fig(p, "exhaust_sea_km_s")) });
      // An engine lit high up is quoted for the empty space it burns in, unless its part says both.
      const high = !ground && f.vacuum_thrust_n === undefined;
      const said = high ? { vacuum_thrust_n: f.thrust_n, vacuum_isp_s: f.vacuum_isp_s ?? f.isp_s } : f;
      return { count: qs.length, ...Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined)), exit_width_m: fig(p, "exit_width_m") ?? 2 * p.shape.radius_m };
    });
  };
  const shedOf = (b: RocketBody) => {
    const q = by.get(b.key.slice(5))!;
    const kg = 1000 * b.parts.reduce((a, k) => a + (by.get(k)!.built.mass_in ? 0 : tonnes(by.get(k)!.part)), 0);
    return { name: b.name, mass_kg: kg, ...(q.built.lets_go!.after_s !== undefined ? { after_s: q.built.lets_go!.after_s } : {}) };
  };
  const first = groups.findIndex((g) => !g.beside);
  const home = groups.flatMap((g, i) => (g.of[0]!.built.comes_home ? [{ stage: i, how: g.of[0]!.built.comes_home }] : []));
  const stages = groups.map((g, i) => {
    const back = home.find((h) => h.stage === i)?.how;
    const also = bodies[i]!.parts.map((k) => by.get(k)!).filter((q) => !g.of.includes(q) && q.part.kind !== "engine" && !q.built.mass_in);
    const s = [...sheds.values()].filter((b) => b.stage === i).map(shedOf);
    return {
      name: g.of[0]!.part.name,
      dry_kg: 1000 * [...g.of, ...also].reduce((a, q) => a + (fig(q.part, "dry_t") ?? fig(q.part, "mass_t") ?? 0), 0),
      propellant_kg: 1000 * g.of.reduce((a, q) => a + fig(q.part, "propellant_t")!, 0),
      ...(back ? { keep_kg: 1000 * back.keep_t } : {}),
      engines: flownEngines(g, i <= first).map((e) => (back?.push && back.push < 1 && (e.vacuum_isp_s ?? e.isp_s) ? { ...e, ease: { after_s: 0, share: back.push, vacuum_isp_s: (e.vacuum_isp_s ?? e.isp_s)! } } : e)),
      ...(g.beside ? { beside: true } : {}),
      length_m: bodies[i]!.to_m - bodies[i]!.from_m,
      width_m: 2 * g.of[0]!.part.shape.radius_m * Math.sqrt(g.of.length),
      ...(s.length ? { sheds: s } : {}),
    };
  });

  // Its outline: every radius of what is on its axis, from the tip down. What is laid over a part has no outline of its own.
  const axis = placed.filter((q) => off(q) < 0.05 && q.part.kind !== "engine" && q.part.shape.hint !== "truss" && q.part.shape.hint !== "dish" && !q.c && q.built.place !== "bay");
  const edge = axis.flatMap((q) => radii(q.part).map(([a, r]) => [q.x0 + a * q.part.shape.length_m, r * q.part.shape.radius_m] as [number, number])).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const tip = Math.max(...placed.map(top));
  const tapers: { from_m: number; to_m: number; length_m: number }[] = [];
  let [x, r] = [edge[0]![0], 0];
  for (const [nx, nr] of edge) {
    if (nr > r + 1e-3) {
      const l = Math.max(0.01, x - nx);
      const t = tapers.at(-1);
      // One long slope is one taper, however many steps its outline takes.
      if (t && Math.abs(t.to_m - 2 * r) < 1e-6 && l > 0.02) (t.to_m = 2 * nr), (t.length_m += l);
      else tapers.push({ from_m: 2 * r, to_m: 2 * nr, length_m: l });
    }
    r = Math.max(r, nr);
    x = nx;
  }
  const widths: [number, number][] = [];
  const widest = (from: number, to: number) => Math.max(0, ...edge.filter(([at]) => at > from && at < to).map((e) => e[1]));
  for (const [ex, er] of [...edge].reverse()) {
    // A stand-in between two stages (a catalogue's line for a ring it gives no size) is no waist.
    if (er < 0.3 * Math.min(widest(ex + 0.01, Infinity), widest(-Infinity, ex - 0.01))) continue;
    const w = widths.at(-1);
    if (!w || Math.abs(w[1] - 2 * er) > 0.02) widths.push([ex, 2 * er]);
  }
  const jets = [...burns].flatMap(([s, qs]) => qs.map((q): RocketJet => ({ stage: stageNo.get(s.key)!, key: q.key, at: [q.x0, q.y, q.z], r_m: q.part.shape.radius_m })));
  const low = placed.filter((q) => (stageNo.has(q.key) || q.part.kind === "engine") && q.x0 < 0.3 * tip);
  const carried = 1000 * (recipe.cargo_t ?? 0) + 1000 * load.parts.reduce((a, k) => a + (by.get(k)!.built.mass_in ? 0 : tonnes(by.get(k)!.part)), 0);
  const side = [...sets.values()].flat().reduce((a, q) => a + (2 * q.part.shape.radius_m) ** 2, 0);
  return {
    flown: { name: recipe.name, stages, payload_kg: carried, length_m: tip, width_m: Math.sqrt(Math.max(...edge.map((e) => 2 * e[1])) ** 2 + side), ...(tapers.length ? { tapers } : {}) },
    bodies: [...bodies, ...sheds.values(), ...(load.parts.length ? [load] : [])],
    jets,
    home,
    widths_m: widths,
    foot_m: 2 * Math.max(...low.map((q) => off(q) + q.part.shape.radius_m)),
    hung: bags.size > 0,
    notes,
  };
}
