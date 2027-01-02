// The campaign's own craft in orbit, each with what it is built as, for the True picture to draw beside its world (UR8).
// Where each is comes from the kernel (`ships_at` `near`); its build from the design kept with it or the one it names.
import { buildOf, changeProgress, craftStateOf, doorsStand, DOORS_FIELD, withDoorsAs, designById, designRefOf, DESIGN_FIELD, facesHere, factOf, STATE_FIELD, readPartsFile, readShipsFile, type Json, type PlayerSubject, type ShipsAt, type ShipState, type ViewSession, constant, heldFiles, withFlown } from "../../../ui-contract/src/index.ts";
import { faceWorn, type FaceWear, readLooks, placeBuild, spaceModel, turnsSummed, withFloors, type BuildRecipe, type Looks, type SkinSpec, type SpaceModel, asDesigned, craftModel, dayAt, everyPart } from "../../../renderer/src/index.ts";
import type { CraftHere } from "../../system-3d/src/index.ts";

type DoorPoses = ReturnType<typeof doorsStand>["poses"];

/** The most of them read and placed; only those near enough to have a shape are built. */
export const CRAFTS_MOST = 96;

/** How near one craft must be to another to be drawn in its picture, metres. */
const BESIDE_M = 50_000;

/** Each pack's craft by the name its log gives them, and the row of the catalogue each is; a pack in the stack never changes. */
const rows = new WeakMap<object, ReadonlyMap<string, string>>();
function loggedAs(packs: readonly unknown[], id: string): string | null {
  for (const p of [...packs].reverse()) {
    if (!p || typeof p !== "object") continue;
    let by = rows.get(p);
    if (!by) {
      const logs = (p as { provides?: { other?: { files?: { logs?: unknown } } } }).provides?.other?.files?.logs;
      const index = typeof logs === "string" ? (heldFiles(p)?.(`${logs}index.json`) as { logs?: { construct?: unknown; gcat?: unknown }[] } | null | undefined) : null;
      rows.set(p, (by = new Map((Array.isArray(index?.logs) ? index.logs : []).flatMap((r) => (typeof r?.construct === "string" && typeof r.gcat === "string" ? [[r.construct, r.gcat] as const] : [])))));
    }
    const row = by.get(id);
    if (row) return row;
  }
  return null;
}

interface Wear {
  skin: SkinSpec;
  looks: Looks;
}
/** The style and the materials the Shipyard dresses a build in, from the ships pack. */
async function readWear(): Promise<Wear | null> {
  const o = await readShipsFile();
  const styles = (o?.ship_styles ?? {}) as Record<string, { skin: SkinSpec }>;
  const style = styles.spine ?? Object.values(styles)[0];
  return style ? { skin: style.skin, looks: readLooks(o ?? {}) } : null;
}

/** Builds as models, kept while they are drawn: the same words are the same build. */
export class CraftModels {
  #held = new Map<string, Promise<SpaceModel | null>>();
  /** What each model was built from, for the sums of its mass. */
  #from = new WeakMap<SpaceModel, BuildRecipe>();
  #wear: Promise<Wear | null> | null = null;
  /** When the next change of state under way among those last read ends, seconds from the present: they are read again then. */
  due_s = Infinity;

  /** The craft in orbit or under way at the date shown, their builds still to come. `next`: the same a moment later, which says how each under way moves until then. `asked`: those looked at, never left out for want of room (a history pack has hundreds up at once). */
  static placed(now: ShipsAt | null, next: ShipsAt | null = null, asked: readonly string[] = []): CraftHere[] {
    const here = CraftModels.#placed(now, asked);
    const after_s = now && next ? next.at_s - now.at_s : 0;
    if (!(after_s > 0)) return here;
    const later = new Map(CraftModels.#placed(next, asked).map((c) => [c.id, c]));
    return here.map((c) => {
      const t = later.get(c.id);
      return t && t.with === c.with && (c.course || t.course) ? { ...c, then: { ...t.near, after_s } } : c;
    });
  }

  static #placed(now: ShipsAt | null, asked: readonly string[]): CraftHere[] {
    // Those that hold others and those held come first, so that a crowded dock is drawn whole.
    const ships = now?.ships ?? [];
    const holds = new Set(ships.flatMap((s) => (s.held ? [s.held.on, s.construct] : [])));
    return [...ships.filter((s) => holds.has(s.construct)), ...ships.filter((s) => !holds.has(s.construct))].flatMap((s): CraftHere[] => {
      const world = s.near?.with ?? s.with;
      if (!s.near || !world || (s.source !== "record" && !asked.includes(s.construct))) return [];
      return [{ id: s.construct, name: s.name || s.construct, words: s.words, with: world, near: s.near, sun: [-s.r_m[0], -s.r_m[1], -s.r_m[2]] as [number, number, number], heading: s.heading, held: s.held, burn: s.broken ? undefined : s.burn, course: s.kind === "course", ...(s.broken ? { broken: s.broken } : {}), model: null }];
    }).concat(this.#between(now)).sort((a, b) => Number(asked.includes(b.id)) - Number(asked.includes(a.id))).slice(0, CRAFTS_MOST);
  }

  /** The asked craft and what flies beside them, close enough to have a shape: of a pack's own craft only these are built. */
  static besides(crafts: readonly CraftHere[], asked: readonly string[]): string[] {
    const to = crafts.filter((c) => asked.includes(c.id));
    return to.length ? crafts.filter((c) => to.some((t) => t.with === c.with && Math.hypot(...t.near.r_m.map((x, i) => x - c.near.r_m[i]!)) < BESIDE_M)).map((c) => c.id) : [];
  }

  /** Those between the stars, each by where it stands off the one beside it there. */
  static #between(now: ShipsAt | null): CraftHere[] {
    return (now?.elsewhere ?? []).flatMap((s): CraftHere[] => {
      if (!s.near || !s.at_pc || !s.v_km_s || s.source !== "record") return [];
      // They pass each other by the clocks aboard, which run slow by this much of the picture's.
      const slow = Math.sqrt(1 - Math.min(1, (Math.hypot(...s.v_km_s) * 1000) / constant("c")) ** 2);
      const [r, v] = [s.at_pc, s.v_km_s];
      return [{ id: s.construct, name: s.name || s.construct, words: s.words, with: `between:${s.near.with}`, open: true, course: true, near: { r_m: s.near.r_m, v_m_s: s.near.v_m_s.map((x) => x * slow) as typeof r }, way: { r, v: Math.hypot(...v) > 0 ? v : [r[1], -r[0], r[2]] }, sun: [-r[0], -r[1], -r[2]], heading: s.heading, held: s.held, burn: s.burn, model: null }];
    });
  }

  /** What each of these is built as and the state it stands in at `now_s` (seconds from the present); the chart's own
   * scene holds the worlds alone, so their facts are read. One that is no construct of the campaign's is flown by a
   * pack's log (`packed`: those of them to build), and looks as that pack says it does. */
  async of(session: ViewSession, system: string, ids: readonly string[], now_s: number, packed: readonly string[] = []): Promise<Map<string, SpaceModel | null>> {
    const r = await session.scene(system).catch(() => null);
    const subjects = r?.ok ? r.scene.subjects : [];
    this.due_s = Infinity;
    return new Map(await Promise.all(ids.map(async (id) => {
      const subject = subjects.find((s) => s.address === id);
      return [id, await (subject || !packed.includes(id) ? this.#model(session, subject, now_s) : this.#flown(session, id, now_s))] as const;
    })));
  }

  /** A craft a pack flies: the design, station or rocket its pack names for it. */
  #flown(session: ViewSession, id: string, now_s: number): Promise<SpaceModel | null> {
    const packs = withFlown(session.stack().base);
    const row = loggedAs(packs, id);
    const m = row ? craftModel(packs, row, dayAt(now_s)) : null;
    if (!m) return Promise.resolve(null);
    const key = m.design ?? JSON.stringify(m.build);
    let held = this.#held.get(key);
    if (!held) this.#held.set(key, (held = this.#make(session, m.design ? undefined : m.build, m.design ?? null, null)));
    return held;
  }

  async #model(session: ViewSession, subject: PlayerSubject | undefined, now_s: number): Promise<SpaceModel | null> {
    const fact = subject ? factOf(subject, DESIGN_FIELD) : undefined;
    const [own, ref] = [buildOf(fact), designRefOf(fact)];
    if (!own && !ref) return null;
    // On its way from one state to the next it is drawn in the one it is leaving until it is there.
    const kept = craftStateOf(subject ? factOf(subject, STATE_FIELD) : undefined);
    const under = changeProgress(kept, now_s) < 1;
    if (under && kept) this.due_s = Math.min(this.due_s, kept.since_s! + kept.s!);
    const state = (under ? kept?.from : kept?.state) ?? null;
    // A door asked to open by itself stands as it was asked, and nothing else of the craft moves (DK2).
    const asked = subject ? factOf(subject, DOORS_FIELD) : undefined;
    const in_state = asked && ref ? ((await designById(session as Parameters<typeof designById>[0], ref))?.design.states ?? []) : [];
    const doors = doorsStand(asked, (in_state.find((s) => s.id === state) ?? in_state[0])?.id ?? null, now_s);
    this.due_s = Math.min(this.due_s, doors.due_s);
    // A pack may give its design a face (SF1).
    const wears = facesHere(session.stack().base)?.wears as Record<string, FaceWear> | undefined;
    const key = JSON.stringify([own ?? ref, state, ref ? (wears?.[ref] ?? null) : null, doors.poses]);
    let m = this.#held.get(key);
    if (!m) this.#held.set(key, (m = this.#make(session, own, ref, state, wears, doors.poses)));
    return m;
  }

  async #make(session: ViewSession, own: unknown, ref: string | null, state: string | null, wears?: Record<string, FaceWear>, doors: DoorPoses = {}): Promise<SpaceModel | null> {
    const [w, file, named] = await Promise.all([(this.#wear ??= readWear()), readPartsFile(), own || !ref ? null : designById(session as Parameters<typeof designById>[0], ref)]);
    const build = (own ?? (named?.design.made as { build?: Json } | undefined)?.build) as BuildRecipe | undefined;
    if (!w || !file || !build?.parts) return null;
    const st = session.stack();
    const palette = everyPart(file.palette, [...st.base, ...(st.campaign ? [st.campaign] : [])]);
    const plain = withDoorsAs(JSON.parse(JSON.stringify(build)) as BuildRecipe, null, doors).build;
    const { face: chosen, ...looks } = plain.looks ?? {};
    const face = faceWorn(chosen, wears, ref);
    if (face || chosen) plain.looks = { ...looks, ...(face ? { face } : {}) };
    // A craft never put in a state is in its design's first; the point a spin turns about is the kernel's sum.
    const states = withFloors(JSON.parse(JSON.stringify(named?.design.states ?? [])) as ShipState[], placeBuild(plain, palette).placed);
    const now = withDoorsAs(plain, states.find((s) => s.id === state) ?? states[0] ?? null, doors).state;
    // Its engines' light is the kernel's too, from what each throws out, and so is what keeps its tanks cold and its cabins warm.
    const warm = plain.parts.some((p) => ["engine", "habitat", "radiator", "store", "tank"].includes(palette.parts.find((q) => q.id === p.part)?.kind ?? ""));
    const sums = now?.spin || now?.sections?.length || warm ? await session.shipSums({ build: plain, ...(states.length ? { states } : {}) }).catch(() => null) : null;
    const model = spaceModel(named ? asDesigned(plain, named.design) : plain, palette, w.skin, [w.looks], now ? { state: now, turns: turnsSummed(sums?.ok ? sums.sums.states : [])[now.id] } : null);
    const jets = sums?.ok ? sums.sums.jets : undefined;
    const skins = sums?.ok ? sums.sums.skins : undefined;
    const m = model ? { ...model, ...(jets?.length ? { jets } : {}), ...(skins?.length ? { skins } : {}) } : model;
    if (m) this.#from.set(m, plain);
    return m;
  }

  /** The build as it stands: a part its state has let go is not in it. */
  recipeOf(m: SpaceModel): BuildRecipe | null {
    const r = this.#from.get(m);
    const here = new Set(m.placed.map((q) => q.key));
    return r ? { ...r, parts: r.parts.filter((p) => here.has(p.key)) } : null;
  }
}
