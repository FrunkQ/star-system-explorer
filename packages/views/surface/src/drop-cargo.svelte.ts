// What a lifter brings down and leaves (GV6): the vehicle picked for under her deck, where it hangs, the letting go that
// puts it in the campaign as a thing of its own, and her leaving without it. The Surface view keeps one of these; a seat's
// follows what the game master's screen sent. Times are the picture's own clock, so a film holds them.
import { baseVehicles, packDesigns, pictureNow, putConstructs, readPartsFile, type Json, type LandingBuilt, type LandingShow, type PartsPalette, type ShipDesign, type ViewSession, type Workspace } from "../../../ui-contract/src/index.ts";
import { builtModel, fitsUnder, gone, hangs_m, leavingAt, letDown, LET_DOWN_S, slungStand, type BuiltStand, type BuiltThing, type BuildRecipe, type Library, type SlingRoom } from "../../../renderer/src/index.ts";
import { packPartsOf } from "./built-here.ts";

type Craft = { at: readonly number[]; heading: readonly number[]; up: readonly number[] };
export interface Carried {
  id: string;
  name: string;
  model: LandingBuilt["model"];
}
interface Offered extends Carried {
  /** Why she cannot take it, in words; none: she can. */
  not?: string;
}
/** The id it is drawn by while it is hers. */
export const ABOARD = "aboard-the-lander";

export class DropCargo {
  /** Picked for under her deck, by design; none: she comes down empty. */
  pick = $state("");
  offered = $state.raw<Offered[]>([]);
  /** Hanging under her, or being let down. */
  has = $state.raw<Carried | null>(null);
  busy = $state(false);
  says = $state("");
  /** When she began to let it down and when she left the ground, on the picture's clock, ms. */
  letAt = $state<number | null>(null);
  leftAt = $state<number | null>(null);
  /** She has flown out of the picture. */
  away = $state(false);
  /** What it is in the record, once it is there. */
  placed = $state("");
  #thing: BuiltThing | null = null;
  #of = "";

  /** The vehicles there are, each with whether she can take it. */
  async read(session: ViewSession, room: SlingRoom, albedo: Record<string, readonly number[]>): Promise<void> {
    const file = await readPartsFile();
    const packs = session.stack().base;
    const known = baseVehicles([...(file ? [{ provides: { other: { base_vehicles: file.vehicles } } }] : []), ...packs]);
    const designs = new Map<string, ShipDesign>([...(file?.designs ?? []), ...packDesigns(packs).map((d) => d.design)].map((d) => [d.id, d]));
    const out: Offered[] = [];
    for (const v of known) {
      const d = designs.get(v.id);
      const build = d && "build" in d.made ? (d.made.build as unknown as BuildRecipe) : null;
      if (!d || !build || !file) continue;
      const parts = packPartsOf(session, build);
      const palette = { ...file.palette, parts: [...file.palette.parts, ...parts] } as PartsPalette;
      const model = builtModel(build, palette, albedo, 12);
      if (!model) continue;
      const mass = 1000 * build.parts.reduce((t, p) => t + (palette.parts.find((x) => x.id === p.part)?.figures["mass_t"]?.v ?? 0), 0);
      const fit = fitsUnder(room, model, mass);
      out.push({ id: d.id, name: d.name ?? d.id, model: JSON.parse(JSON.stringify({ build, ...(parts.length ? { parts } : {}) })) as LandingBuilt["model"], ...(fit.ok ? {} : { not: fit.why }) });
    }
    this.offered = out.sort((a, b) => Number(!!a.not) - Number(!!b.not) || a.name.localeCompare(b.name));
    if (this.pick && !this.offered.some((o) => o.id === this.pick && !o.not)) this.pick = "";
  }
  /** She sets out with what was picked. */
  load(): void {
    const o = this.offered.find((x) => x.id === this.pick && !x.not);
    this.clear();
    if (o) this.has = { id: o.id, name: o.name, model: o.model };
  }
  /** As on a landing with nothing aboard. */
  clear(): void {
    this.has = null;
    this.letAt = this.leftAt = null;
    this.away = false;
    this.placed = this.says = "";
    this.#thing = null;
    this.#of = "";
  }
  /** A seat's: as the game master's screen says. */
  follow(s: LandingShow | null): void {
    const c = s?.cargo;
    if (!c && !this.has && !s?.left) return this.leftAt === null ? undefined : this.clear();
    if (c && c.id !== this.has?.id) (this.clear(), (this.has = { id: c.id, name: c.name, model: c.model }));
    if (c?.let_down && this.letAt === null) this.letAt = pictureNow();
    if (!c && this.has) this.has = null;
    if (s?.left && this.leftAt === null) this.leftAt = pictureNow();
  }
  show(): Pick<LandingShow, "cargo" | "left"> {
    return { ...(this.has ? { cargo: { ...this.has, ...(this.letAt !== null ? { let_down: true as const } : {}) } } : {}), ...(this.leftAt !== null ? { left: true as const } : {}) };
  }

  /** It as it is drawn, for the pack's own materials; one object while it is the same. */
  thing(palette: PartsPalette, library: Library | undefined, albedo: Record<string, readonly number[]>): BuiltThing | null {
    if (!this.has) return null;
    if (this.#of === this.has.id) return this.#thing;
    this.#of = this.has.id;
    const parts = (this.has.model as { parts?: PartsPalette["parts"] }).parts ?? [];
    const model = builtModel(this.has.model.build as unknown as BuildRecipe, { ...palette, parts: [...palette.parts, ...parts] }, albedo, 28, { ...(library ? { forms: library } : {}) });
    return (this.#thing = model && { id: ABOARD, name: this.has.name, at_m: [0, 0], model, wrecked: false });
  }
  /** Where it stands this moment under a craft. */
  stand(craft: Craft, room: SlingRoom, thing: BuiltThing, now: number): BuiltStand {
    const off = this.letAt === null ? 1 : letDown((now - this.letAt) / 1000);
    return slungStand(craft, thing.model, off * hangs_m(room, thing.model));
  }
  /** Still on its way down to the ground. */
  letting(now: number): boolean {
    return this.letAt !== null && !!this.has && now - this.letAt < 1000 * LET_DOWN_S + 200;
  }
  /** She lets it go: it is a thing of the campaign's from here, standing where it was let down. */
  async release(session: ViewSession, workspace: Workspace, at: { world: string; radius_m: number; lat_deg: number; lon_deg: number; faces_deg: number; since_present_s: number }): Promise<void> {
    const c = this.has;
    if (!c || this.busy || this.letAt !== null) return;
    this.busy = true;
    this.says = "";
    this.letAt = pictureNow();
    try {
      const r = await putConstructs(session, workspace, {
        name: c.name,
        set: [{ from: { design: { id: c.id, kind: "vehicle", label: c.name } }, name: c.name, at: { around: "world", world: at.world, label: "", radius_m: at.radius_m, height_km: 0, angle_deg: 0, ground: { lat_deg: at.lat_deg, lon_deg: at.lon_deg, faces_deg: at.faces_deg } } }],
        since_present_s: at.since_present_s,
        // Everyone who watched her land saw it.
        players_know: true,
      });
      if (r.ok) this.placed = r.made[0] ?? "";
      else (this.letAt = null), (this.says = `She could not let it go: ${r.message}`);
    } finally {
      this.busy = false;
    }
  }
  /** It stands here in its own right now: what hung under her is drawn no more. */
  settled(there: readonly { id: string }[], now: number): void {
    if (this.has && this.placed && !this.letting(now) && there.some((t) => t.id === this.placed)) this.has = null;
  }

  leave(): void {
    if (this.leftAt === null) this.leftAt = pictureNow();
  }
  /** On her way up. */
  get leaving(): boolean {
    return this.leftAt !== null && !this.away;
  }
  /** The moment of her own way down that she is at, going up; marks her gone when she is. */
  upAt(now: number, start_s: number, end_s: number): number {
    const since = (now - (this.leftAt ?? now)) / 1000;
    if (gone(since)) this.away = true;
    return leavingAt(end_s, start_s, since);
  }
}
