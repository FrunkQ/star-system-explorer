// The campaign's own craft in orbit, each with what it is built as, for the True picture to draw beside its world (UR8).
// Where each is comes from the kernel (`ships_at` `near`); its build from the design kept with it or the one it names.
import { buildOf, designById, designRefOf, DESIGN_FIELD, factOf, readPartsFile, stackPalette, type Json, type PlayerSubject, type ShipsAt, type ViewSession } from "../../../ui-contract/src/index.ts";
import { readLooks, spaceModel, type BuildRecipe, type Looks, type SkinSpec, type SpaceModel } from "../../../renderer/src/index.ts";
import type { CraftHere } from "../../system-3d/src/index.ts";

/** The most of them drawn: each is a build's worth of shapes to hold. */
export const CRAFTS_MOST = 24;

interface Wear {
  skin: SkinSpec;
  looks: Looks;
}
let wear: Promise<Wear | null> | null = null;
/** The style and the materials the Shipyard dresses a build in (base-ships), read once. */
const readWear = (): Promise<Wear | null> =>
  (wear ??= fetch(new URL("packs/base-ships.json", document.baseURI))
    .then((r) => r.json())
    .then((p: { provides: { other: Record<string, unknown> & { ship_styles: Record<string, { skin: SkinSpec }> } } }) => {
      const o = p.provides.other;
      const style = o.ship_styles.spine ?? Object.values(o.ship_styles)[0];
      return style ? { skin: style.skin, looks: readLooks(o as Parameters<typeof readLooks>[0]) } : null;
    })
    .catch(() => null));

/** Builds as models, kept while they are drawn: the same words are the same build. */
export class CraftModels {
  #held = new Map<string, Promise<SpaceModel | null>>();

  /** The craft in orbit at the date shown, their builds still to come. */
  static placed(now: ShipsAt | null): CraftHere[] {
    return (now?.ships ?? []).flatMap((s) => (s.near && s.with && s.source === "record" ? [{ id: s.construct, name: s.name || s.construct, words: s.words, with: s.with, near: s.near, model: null }] : [])).slice(0, CRAFTS_MOST);
  }

  /** What each of these is built as; the chart's own scene holds the worlds alone, so their facts are read. */
  async of(session: ViewSession, system: string, ids: readonly string[]): Promise<Map<string, SpaceModel | null>> {
    const r = await session.scene(system).catch(() => null);
    const subjects = r?.ok ? r.scene.subjects : [];
    return new Map(await Promise.all(ids.map(async (id) => [id, await this.#model(session, subjects.find((s) => s.address === id))] as const)));
  }

  #model(session: ViewSession, subject: PlayerSubject | undefined): Promise<SpaceModel | null> {
    const fact = subject ? factOf(subject, DESIGN_FIELD) : undefined;
    const [own, ref] = [buildOf(fact), designRefOf(fact)];
    if (!own && !ref) return Promise.resolve(null);
    const key = JSON.stringify(own ?? ref);
    let m = this.#held.get(key);
    if (!m) this.#held.set(key, (m = this.#make(session, own, ref)));
    return m;
  }

  async #make(session: ViewSession, own: unknown, ref: string | null): Promise<SpaceModel | null> {
    const [w, file, named] = await Promise.all([readWear(), readPartsFile(), own || !ref ? null : designById(session as Parameters<typeof designById>[0], ref)]);
    const build = (own ?? (named?.design.made as { build?: Json } | undefined)?.build) as BuildRecipe | undefined;
    if (!w || !file || !build?.parts) return null;
    const st = session.stack();
    const palette = stackPalette(file.palette, [...st.base, ...(st.campaign ? [st.campaign] : [])]);
    return spaceModel(JSON.parse(JSON.stringify(build)) as BuildRecipe, palette, w.skin, [w.looks]);
  }
}
