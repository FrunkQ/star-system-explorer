// Interim scene description for the system chart. The kernel builds real
// scenes in K9 (H6.7: scene building after the data-view filter); until then
// the shell loads a fixture in this shape, labelled as a fixture. Views draw
// only from a scene and never compute physics.
import type { Json } from "./json.ts";
import type { LightLeft } from "./light.ts";
import type { DeriveRef } from "./session.ts";
import { constant } from "./sheet.ts";

export type FactSource = "authored" | "derived" | "resolved" | "catalogued" | "fixture";

export interface SceneFact {
  field: string;
  label: string;
  value: Json;
  unit?: string;
  /** Text as shown, already formatted for the vocabulary layer. */
  display: string;
  editable: boolean;
  source: FactSource;
  /** Where "why?" goes for a derived value: the flow, its inputs and the quantity kind. */
  why?: DeriveRef & {
    kind: string;
    /** What the card shows, SI, where the kernel may have read more than the flow's own steps: a gap between them is said. */
    shown?: number;
  };
  /**
   * Another figure the card owes its reader beside this one, in the same unit, and the sentence that holds both as
   * `{now}` and `{other}`: a catalogued temperature this one was scaled from, or the light a star's size and heat give.
   */
  beside?: { value: number; says: string };
  /** Kernel validity label for a derived value ("in-range", "out-of-range", ...). */
  validity?: string;
  fictional?: boolean;
  /** Pack, flow and version that published a derived value ("pack/flow@version"). */
  publisher?: string;
  /** Published by the campaign's own physics, not the base packs: badged "changed physics". */
  changed?: boolean;
  /** Display value = SI value / scale (derived facts), so a preview can show another stack's value the same way. */
  scale?: number;
  digits?: number;
  /**
   * A value read back from the universe (an adopted, grown or catalogued system) is edited at its kernel field, in SI:
   * the value sent is the typed value × `per_unit`. Without it, an edit goes to `field` as typed (the fixture's own).
   */
  kernel?: { field: string; per_unit: number; /** Nothing is held there yet: Undo takes the value away again. */ unset?: true };
}

export interface SceneSubject {
  address: string;
  /** Object kind (star, planet, moon, belt, zone, station, ...): what symbology bindings apply to. */
  kind: string;
  label: string;
  /** One-line description, e.g. "III · temperate ocean world". */
  subtitle?: string;
  parent?: string;
  /**
   * Its orbit: distance and phase at the time in view. `r_m`: where the kernel places it from its host's centre
   * (orbits_at, metres, the system's frame), when placed by date; `v_m_s` its velocity from its host. `period_s` and `at_s` (clock seconds since the
   * campaign's epoch that the phase is for, picture-clock.ts) come with `orbits_at` too, so a view can run the body on
   * between answers at its own mean motion (CLK1). `axes`: its own x (longitude 0) and z (north pole) in the frame of
   * `r_m`, where it has a spin model (RW17 part 3). `spread`: its phase is only spread for display, not known.
   */
  orbit?: { a_au: number; phase_deg: number; r_m?: [number, number, number]; v_m_s?: [number, number, number]; period_s?: number; at_s?: number; axes?: [[number, number, number], [number, number, number]]; spread?: true };
  /** The far cloud: every reservoir of it, where several are drawn as one shell. */
  clouds?: string[];
  /** A comet near its star that nobody has named yet (small-bodies.ts): the record it would have. Naming it makes it real. */
  not_kept?: Record<string, number | string | bigint>;
  /** An asteroid or a comet: one of the many, which a map can leave out (`drawnSmall`). */
  small?: "asteroid" | "comet";
  /** A comet nobody has named, and not the brightest of those awake round its star now: on the map only when every one is asked for. */
  quiet?: true;
  /** Known to be here, but not how far out: named, never placed (a player's scene). */
  unplaced?: true;
  /** Set loose by its star's death and on its way out (a look ahead): `orbit` is where it is, not a path it goes round. */
  leaving?: { speed_kms: number };
  /** Radial extent of a belt or zone, in AU. */
  band_au?: [number, number];
  /**
   * A belt's shape: a flat "disc" (the asteroid belt, the Kuiper belt) or a
   * "sphere" all round the system (the Oort cloud). From the kernel's tilt
   * model (F5: Rayleigh tilts are a disc, isotropic tilts a sphere); a disc
   * when absent.
   */
  shape?: "disc" | "sphere";
  /**
   * A ring round a world (a belt whose host is a planet, not the star): its edges from the planet's centre in metres,
   * its normal optical depth and its particles' albedo when the universe holds them (null when it does not).
   */
  ring?: {
    inner_m: number;
    outer_m: number;
    tau: number | null;
    albedo: number | null;
    /** The measured range of its optical depth, when printed (VP-R3: structure inside the band stays within it). */
    tau_range?: [number, number];
    /** A ring formation made: its cloud's address, so the kernel's `ring_structure` reads it from the run. */
    cloud?: string;
  };
  /** A world's axial tilt to its orbit, radians, when the universe holds it (its rings lie in its equator). */
  tilt_rad?: number;
  /** The share of its star's light a world sends back (its Bond albedo), when the universe holds it. */
  bond_albedo?: number;
  /** The tides hold one face to its host (or its star): its day is its orbit, and a lineup keeps it still. */
  locked?: true;
  /** A star: what its own air lets out of its glow (light.ts `LightLeft`), where that is not all of it. */
  light_left?: LightLeft;
  facts: SceneFact[];
  /** Evidence and honesty stamps (resolved, authored, impossible, fictional, ...). */
  stamps: string[];
  tags: string[];
  prose?: string;
}

/** True for a belt that is a sphere round the system (the Oort cloud), not a flat band. Data, not a mark's look. */
export function isShell(s: Pick<SceneSubject, "shape">): boolean {
  return s.shape === "sphere";
}

export interface SceneEvent {
  id: string;
  at_yr: number;
  label: string;
  /** "past" | "future" | "authored": drawn differently on the ruler. */
  tone: "past" | "future" | "authored";
}

export interface SystemScene {
  schema: "sse.scene.system/0";
  /** True while the scene comes from a fixture, not from the kernel. */
  fixture: boolean;
  universe: { id: string; seed: string };
  system: string;
  title: string;
  subtitle: string;
  now_yr: number;
  span_yr: [number, number];
  /** Beyond this radius the chart is unsurveyed (hatched). */
  surveyed_to_au: number;
  subjects: SceneSubject[];
  events: SceneEvent[];
  /**
   * Only in a look ahead: the star as the ageing model has it at the date shown, unrounded (its card's facts are
   * rounded). The kernel's own facts are the star's present, so whatever draws the star reads this first.
   */
  star_then?: StarThen;
  /** Only in a look ahead: the star at every age it can show, in order, so a view can read them before they are asked for. */
  star_ages?: readonly StarThen[];
  /** Only in a look ahead: what has become of each world by the date shown, by address (world-then.ts). */
  worlds_then?: Record<string, import("./world-then.ts").WorldFate>;
  /** Only in a look ahead: what the dying star threw off, as the kernel has it at the date shown (its planetary nebula). */
  shed?: ShedShell;
  /**
   * Only in a look ahead: the innermost and the outermost orbit today, AU. A view that fits its scale to the orbits keeps these, so
   * orbits widening round a star that loses mass are seen to widen, and nothing jumps as a world goes.
   */
  drawn_au?: [number, number];
}

/** A dying star's outer layers as a glowing shell (kernel `read_nebulae`, a planetary nebula's descriptor). */
export interface ShedShell {
  /** The star that threw it off. */
  star: string;
  /** Since it left the star, seconds. */
  age_s: number;
  radius_m: number;
  thickness_m: number;
  speed_m_s: number;
  /** Its length over its width (1: round). */
  elongation: number;
  /** Its light: each line's power, W. */
  lines: { line: string; power_w: number }[];
  /** For wisps only, never a fact: the kernel's decoration seed (16 hex digits). */
  seed: string;
  why: string[];
}

/** A star at another date than the system's present (fate.ts `sceneAt`). */
export interface StarThen {
  address: string;
  age_myr: number;
  phase: string;
  mass_sun: number;
  radius_sun: number;
  teff_k: number;
  /** Its light, the Sun's being 1 (the ageing model's own figure, not worked out from the two above). */
  luminosity_sun: number;
  /** What its own air lets out of its glow (light.ts `LightLeft`), where that is not all of it. */
  light_left?: LightLeft;
  /** While a look ahead runs, how long the one picture shown of this age stands for, seconds: half the way to the ages
   * either side. Absent on an age rested on, which is that moment itself. */
  stands_s?: number;
}

/** Kilometres in one astronomical unit (IAU 2012 exact definition). */
export const KM_PER_AU = constant("au") / 1000;

/** The system's primary star: the star with no orbit. */
export function primaryOf(scene: Pick<SystemScene, "subjects">): SceneSubject | undefined {
  return scene.subjects.find((s) => s.kind === "star" && !s.orbit);
}

/**
 * The bodies that orbit `centre`, nearest first. Orbits are local to their
 * parent (handover/rendering-rules.md): a moon belongs to its planet's frame,
 * never to the star's. A body with an orbit and no parent orbits the primary.
 */
export function childrenOf(scene: Pick<SystemScene, "subjects">, centre: string): SceneSubject[] {
  const primary = primaryOf(scene)?.address;
  return scene.subjects
    .filter((s) => s.orbit && (s.parent ?? primary) === centre)
    .sort((a, b) => a.orbit!.a_au - b.orbit!.a_au);
}

/** The moons of `world` a ship can be sent to, nearest first: those with a mass, since the flight computer needs its pull. */
export function moonsIn(scene: Pick<SystemScene, "subjects">, world: string): SceneSubject[] {
  return childrenOf(scene, world).filter((s) => s.kind === "moon");
}

/** Every body in tree order: the primary, then each planet followed by its moons. */
export function systemOrder(scene: Pick<SystemScene, "subjects">): SceneSubject[] {
  const out: SceneSubject[] = [];
  const walk = (s: SceneSubject) => {
    out.push(s);
    for (const c of childrenOf(scene, s.address)) walk(c);
  };
  const p = primaryOf(scene);
  if (p) walk(p);
  return out;
}

/**
 * The frame a body is drawn in: its parent's. Null is the primary's frame
 * (the system chart), so a planet maps to null and a moon to its planet.
 */
export function frameFor(scene: Pick<SystemScene, "subjects">, address: string | null): string | null {
  const primary = primaryOf(scene)?.address;
  const s = address ? scene.subjects.find((x) => x.address === address) : undefined;
  if (!s || s.address === primary) return null;
  const parent = s.parent ?? primary;
  return parent === primary ? null : (parent ?? null);
}
