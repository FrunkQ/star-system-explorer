// The campaign's own craft in orbit, each with what it is built as, for the True picture to draw beside its world (UR8).
// Where each is comes from the kernel (`ships_at` `near`); its build from the design kept with it or the one it names.
import { buildOf, changeProgress, craftStateOf, designById, designRefOf, DESIGN_FIELD, facesHere, factOf, STATE_FIELD, readPartsFile, readShipsFile, type Json, type PlayerSubject, type ShipsAt, type ShipState, type ViewSession, constant } from "../../../ui-contract/src/index.ts";
import { faceWorn, type FaceWear, readLooks, placeBuild, spaceModel, turnsSummed, withFloors, type BuildRecipe, type Looks, type SkinSpec, type SpaceModel, asDesigned, everyPart } from "../../../renderer/src/index.ts";
import type { CraftHere } from "../../system-3d/src/index.ts";

/** The most of them read and placed; only those near enough to have a shape are built. */
export const CRAFTS_MOST = 96;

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

  /** The craft in orbit or under way at the date shown, their builds still to come. `next`: the same a moment later, which says how each under way moves until then. */
  static placed(now: ShipsAt | null, next: ShipsAt | null = null): CraftHere[] {
    const here = CraftModels.#placed(now);
    const after_s = now && next ? next.at_s - now.at_s : 0;
    if (!(after_s > 0)) return here;
    const later = new Map(CraftModels.#placed(next).map((c) => [c.id, c]));
    return here.map((c) => {
      const t = later.get(c.id);
      return t && t.with === c.with && (c.course || t.course) ? { ...c, then: { ...t.near, after_s } } : c;
    });
  }

  static #placed(now: ShipsAt | null): CraftHere[] {
    // Those that hold others and those held come first, so that a crowded dock is drawn whole.
    const ships = now?.ships ?? [];
    const holds = new Set(ships.flatMap((s) => (s.held ? [s.held.on, s.construct] : [])));
    return [...ships.filter((s) => holds.has(s.construct)), ...ships.filter((s) => !holds.has(s.construct))].flatMap((s): CraftHere[] => {
      const world = s.near?.with ?? s.with;
      if (!s.near || !world || s.source !== "record") return [];
      return [{ id: s.construct, name: s.name || s.construct, words: s.words, with: world, near: s.near, sun: [-s.r_m[0], -s.r_m[1], -s.r_m[2]] as [number, number, number], heading: s.heading, held: s.held, burn: s.broken ? undefined : s.burn, course: s.kind === "course", ...(s.broken ? { broken: s.broken } : {}), model: null }];
    }).concat(this.#between(now)).slice(0, CRAFTS_MOST);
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
   * scene holds the worlds alone, so their facts are read. */
  async of(session: ViewSession, system: string, ids: readonly string[], now_s: number): Promise<Map<string, SpaceModel | null>> {
    const r = await session.scene(system).catch(() => null);
    const subjects = r?.ok ? r.scene.subjects : [];
    this.due_s = Infinity;
    return new Map(await Promise.all(ids.map(async (id) => [id, await this.#model(session, subjects.find((s) => s.address === id), now_s)] as const)));
  }

  #model(session: ViewSession, subject: PlayerSubject | undefined, now_s: number): Promise<SpaceModel | null> {
    const fact = subject ? factOf(subject, DESIGN_FIELD) : undefined;
    const [own, ref] = [buildOf(fact), designRefOf(fact)];
    if (!own && !ref) return Promise.resolve(null);
    // On its way from one state to the next it is drawn in the one it is leaving until it is there.
    const kept = craftStateOf(subject ? factOf(subject, STATE_FIELD) : undefined);
    const under = changeProgress(kept, now_s) < 1;
    if (under && kept) this.due_s = Math.min(this.due_s, kept.since_s! + kept.s!);
    const state = (under ? kept?.from : kept?.state) ?? null;
    // A pack may give its design a face (SF1).
    const wears = facesHere(session.stack().base)?.wears as Record<string, FaceWear> | undefined;
    const key = JSON.stringify([own ?? ref, state, ref ? (wears?.[ref] ?? null) : null]);
    let m = this.#held.get(key);
    if (!m) this.#held.set(key, (m = this.#make(session, own, ref, state, wears)));
    return m;
  }

  async #make(session: ViewSession, own: unknown, ref: string | null, state: string | null, wears?: Record<string, FaceWear>): Promise<SpaceModel | null> {
    const [w, file, named] = await Promise.all([(this.#wear ??= readWear()), readPartsFile(), own || !ref ? null : designById(session as Parameters<typeof designById>[0], ref)]);
    const build = (own ?? (named?.design.made as { build?: Json } | undefined)?.build) as BuildRecipe | undefined;
    if (!w || !file || !build?.parts) return null;
    const st = session.stack();
    const palette = everyPart(file.palette, [...st.base, ...(st.campaign ? [st.campaign] : [])]);
    const plain = JSON.parse(JSON.stringify(build)) as BuildRecipe;
    const { face: chosen, ...looks } = plain.looks ?? {};
    const face = faceWorn(chosen, wears, ref);
    if (face || chosen) plain.looks = { ...looks, ...(face ? { face } : {}) };
    // A craft never put in a state is in its design's first; the point a spin turns about is the kernel's sum.
    const states = withFloors(JSON.parse(JSON.stringify(named?.design.states ?? [])) as ShipState[], placeBuild(plain, palette).placed);
    const now = states.find((s) => s.id === state) ?? states[0];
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
