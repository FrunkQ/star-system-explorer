// A tower's arms for a craft that comes down to be caught (LP5): a design that says so (`caught`) lands on a catch pad
// sized for the rocket it flew up on, and hangs in the arms where it would else stand. The kernel flies it down to a deck
// as high as that; this holds the pad, says where the craft hangs, and swings the arms shut as it arrives. A seat's is
// what the game master's screen sent.
import { packDesigns, type CatchShow, type LandingDeck, type Part, type PartsPalette, type ShipDesign } from "../../../ui-contract/src/index.ts";
import { catchStands, hangsAt, launchScene, padFor, stagedRocket, type BuildRecipe, type LaunchPad, type LaunchScene, type StagedRocket } from "../../../renderer/src/index.ts";
import { packParts } from "./held-here.ts";
import { layPad, padLook, type TakeoffGround } from "./takeoff.svelte.ts";

type Held = { pad: LaunchPad; rocket: StagedRocket; hang_m: number; deck: LandingDeck };

/** West-south-west of the pad: the gap between the craft and its tower is seen, and no mast stands before it. No launch's cloud is there to keep clear of. */
const WATCH = [-0.92, -0.39] as const;

export class Catching {
  /** Whether a craft that can be caught is; the game master's switch. */
  on = $state(true);
  /** The picked craft's own tower. */
  found = $state.raw<CatchShow | null>(null);
  /** What the game master's screen sent, on a seat. */
  sent = $state.raw<CatchShow | null>(null);
  readonly show = $derived(this.sent ?? (this.on ? this.found : null));
  private scene: LaunchScene | null = null;
  private sceneKey = "";
  private drawn = "";
  private kept: { palette: PartsPalette; show: CatchShow; held: Held | null } | null = null;
  private asked = 0;

  /** The tower a design comes down to, from the packs that hold the rocket it flew up on. */
  async find(design: ShipDesign | null, packs: readonly { id: string }[]) {
    const g = ++this.asked;
    const by = design && "build" in design.made ? (design.made.build as BuildRecipe).parts.find((p) => p.caught)?.caught : undefined;
    const up = by && packDesigns(packs).find((d) => d.design.id === by.rocket)?.design;
    const build = up && "build" in up.made ? (up.made.build as BuildRecipe) : null;
    if (!by || !build) return void (this.found = null);
    const parts = (await packParts(packs))?.(build) ?? [];
    if (g === this.asked) this.found = JSON.parse(JSON.stringify({ name: up!.name ?? up!.id, build, look: "catch", held_m: by.held_m, ...(parts.length ? { parts } : {}) })) as CatchShow;
  }
  private paletteFor(p: PartsPalette, s: CatchShow): PartsPalette {
    return s.parts?.length ? { ...p, parts: [...p.parts, ...(s.parts as unknown as Part[])] } : p;
  }
  /** The pad, how high over its ground the craft's lowest point hangs, and that as a deck the kernel can fly down to. */
  held(p: PartsPalette | undefined): Held | null {
    const s = this.show;
    if (!s || !p) return null;
    if (this.kept?.palette === p && this.kept.show === s) return this.kept.held;
    const rocket = stagedRocket(s.build as unknown as BuildRecipe, this.paletteFor(p, s));
    const pad = rocket && padFor(rocket, padLook(s.look), s.held_m);
    const caught = pad?.moves.catch;
    let held: Held | null = null;
    if (rocket && pad && caught) {
      const hang_m = hangsAt(rocket, pad, s.held_m);
      // The arms stacked the rocket, so they lift the heaviest of its stages as it stands empty.
      held = { pad, rocket, hang_m, deck: { name: "the tower's arms", rated_kg: Math.max(...rocket.flown.stages.map((x) => x.dry_kg)), radius_m: caught.held_m / 2, height_m: hang_m, catches: true } };
    }
    this.kept = { palette: p, show: s, held };
    return held;
  }
  /** Where the craft's lowest point hangs, site frame; null while no pad is laid. */
  get base_z(): number | null {
    return this.show && this.scene ? this.scene.end_z : null;
  }
  /** Where to watch from. */
  watch(p: PartsPalette | undefined): [number, number] | null {
    const h = this.held(p);
    if (!h) return null;
    const far = Math.max(1.5 * h.rocket.flown.length_m, 1.3 * h.pad.radius_m);
    return [WATCH[0] * far, WATCH[1] * far];
  }
  /** Set the scene for this frame. `held_s`: when the arms have it, on the same clock as `t_s`. */
  draw(g: TakeoffGround, held_s: number, t_s: number) {
    const [s, h] = [this.show, this.held(g.palette)];
    if (!s || !h) return this.clear(g.gpu);
    const ground = layPad(h.rocket, g.height);
    if (!Number.isFinite(ground.hi)) return;
    const key = `${s.name}|${s.held_m}|${Math.round(ground.hi * 2)}`;
    const lit = `${g.lamp.lit}|${g.lamp.rgb.map((v) => Math.round(200 * Math.log(Math.max(1e-9, v))))}|${g.library ? 1 : 0}`;
    if (!this.scene || key !== this.sceneKey) {
      this.scene = launchScene(h.rocket, s.build as unknown as BuildRecipe, padLook(s.look), this.paletteFor(g.palette, s), g.albedo, ground, g.library ?? undefined, s.held_m);
      this.sceneKey = key;
      this.drawn = "";
    }
    if (!this.scene) return;
    const stands = catchStands(this.scene, held_s, t_s);
    if (this.drawn !== lit) {
      g.gpu.setLaunch(this.scene.things.map((thing, i) => ({ thing, stand: stands[i]! })), g.lamp, g.soil, g.library);
      this.drawn = lit;
    }
    g.gpu.launchFrame({ stands, flames: [], puffs: [], ground_z: this.scene.ground_z, t_s });
  }
  /** Take it away; with no `gpu`, something else is drawn in its place. */
  clear(gpu?: TakeoffGround["gpu"]) {
    if (this.drawn) gpu?.setLaunch(null);
    this.drawn = this.sceneKey = "";
    this.scene = null;
  }
}
