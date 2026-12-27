// One controller per True view (VP4, SSE4-visual-polish-design.md 8.1 to 8.3): system True, Land, ships and
// stations ask it what to draw at, and tell it how long each frame took. It places the view by the device's measured
// speed (probe.ts `place`), walks the recipe's degrade order with the governor on real frame times, lowers the
// ceiling for the visit when the heat watch sees a hot device, and gives the quality badge its words. Sharpen at rest
// (still.ts) is scheduled here too, so a view needs one object for all of its quality.
//
// The view keeps drawing; this only says how. Presentation only: nothing here reaches the kernel or the state hash.
import type { Tier } from "../../ui-contract/src/index.ts";
import { perf } from "../../ui-contract/src/index.ts";
import { displayRefresh, judgedBudget, type DisplayRefresh } from "./display-refresh.ts";
import { badge, Governor, sureOf, type Badge } from "./governor.ts";
import { DEFAULT_BUDGET_MS, estimateMs, maxLevel, plan, type PassSpec, type Plan, type RecipeDoc } from "./recipe.ts";
import { place, tierWords, type Capabilities, type Placement, type ProbeResult, type QualityChoice } from "./probe.ts";
import { REST_FRAMES, RestClock, type RestState } from "./still.ts";
import * as dev from "./device.ts";

/** What the view needs to draw a frame. */
export interface TrueSettings {
  tier: Tier;
  /** Fraction of the view's pixels drawn (the rest enlarged). */
  render_scale: number;
  /** The plan's passes' parameters by use id (e.g. `finish.glare_rungs`, `bodies.sphere_detail`). */
  params: Record<string, Record<string, unknown>>;
}

export interface TrueStatus {
  tier: Tier;
  level: number;
  max: number;
  badge: Badge;
  /** What the person should be told when Auto has dropped to Light on a device placed above it, for its frames or its heat:
   * what that leaves out. Null otherwise (the badge and note say the lesser steps), and always null for a tier they chose. */
  lowered: string | null;
  /** Why this tier: the placement's own words. */
  note: string;
  ewma_ms: number;
  budget_ms: number;
  estimate_ms: number;
  rest: RestState;
  rest_frames: number;
}

/** The device, as the controller reads it: device.ts by default, a stand-in in tests. */
export interface TrueDevice {
  caps(): Promise<Capabilities>;
  speed(caps: Capabilities): Promise<ProbeResult | null>;
  quality(): QualityChoice;
  heatCeiling(): Tier | null;
  heatDown(now: number, tier: Tier): Tier | null;
  /** The device has drawn easily since its last step: it is not hot. */
  heatCool?(): void;
  onChange(fn: () => void): () => void;
  /** The screen's refresh (display-refresh.ts); absent or null: judge by the tier's budget alone. */
  refresh?(): DisplayRefresh | null;
}

export const DEVICE: TrueDevice = {
  caps: dev.deviceCaps,
  speed: dev.deviceSpeed,
  quality: dev.quality,
  heatCeiling: () => dev.heat.ceiling,
  heatDown: (now, tier) => dev.heat.down(now, tier),
  heatCool: () => dev.heat.cool(),
  onChange: dev.onPlacementChange,
  refresh: displayRefresh,
};

export interface TrueRunOptions {
  recipe: RecipeDoc;
  library: readonly PassSpec[];
  /** The view's output pixels (width × height at the device's pixel ratio). */
  pixels: number;
  /** The view's backend, once it has one ("webgpu" or "webgl2"; null: none). */
  backend: "webgpu" | "webgl2" | null;
  /** A forced tier (a recipe pass or a test); absent: placed by the device. */
  tier?: Tier;
  budget_ms?: number;
  /** The readout source for this view's frames (e.g. "render.system"). */
  source: string;
  /** Told when the settings change (a new placement, a governor step, the person's choice). */
  onChange?: () => void;
  device?: TrueDevice;
}

/** A frame under this share of the budget is easy for the device; this many between two steps say it is not hot. On
 * Alex's PC frames fell back to 5 to 8 ms after each slow spell of loading, yet three spells in a minute were taken for
 * heat and capped the visit (27 Dec 2026). */
const EASY = 0.6;
const EASY_FRAMES = 10;
/** Heat takes minutes to build, so a step says nothing of it until the view has kept its budget this long in all, ms.
 * With the processor busy, both of Alex's cards took three steps while Earth's ground was read and lost Ultra for the
 * visit within 18 s of landing (27 Dec 2026). */
const WARM_MS = 60_000;
/** A gap this long between frames is the page at work (ground read, a tier's ground and plants built). The frames after it
 * are the tail of that work: on Alex's PC they ran at about 20 ms for a second or two, then fell to 5. Judged at once,
 * each climb back to the plants was undone a second after it, at 4 s of freeze each way (27 Dec 2026). */
const STALL_MS = 250;
const TAIL_MS = 4000;
/** Frames left out this way without one in budget between: the device is that slow after all, and is judged. */
const TAILS_MS = 30_000;
/** A climb back to a richer tier that did not last this long was lost. After one lost climb to Ultra, which is only finer,
 * or two to a tier that brings the plants back, this placement tries that tier no more: each try is two freezes of about
 * 4 s, and Alex's AMD card tried an Ultra at 23 ms a frame twice (27 Dec 2026). */
const HELD_MS = 15_000;
const CLIMBS = (to: Tier) => (to === "gpu-ultra" ? 1 : 2);

export class TrueRun {
  #o: TrueRunOptions;
  #dev: TrueDevice;
  #placed: Placement | null = null;
  #tier: Tier = "gpu-basic";
  #gov: Governor;
  #plan: Plan;
  #unsub: () => void;
  #disposed = false;
  /** The heat watch has just lowered the ceiling: the next placement starts no larger than what is drawn now. */
  #lowered = false;
  /** The tier was chosen (the person's Quality, or a forced tier): slow frames are met with a smaller picture, never with
   * a tier that leaves things out (27 Dec 2026: a German forest with Quality at Full had no trees). */
  #held = false;
  /** Frames well under budget since the last step. */
  #easy = 0;
  /** How long frames have kept the budget in this view, ms. */
  #kept = 0;
  /** The clock at the last frame, when the tail of the last stall ends, and how much has been left out for tails in a row. */
  #last: number | null = null;
  #tailTo = Number.NEGATIVE_INFINITY;
  #tails = 0;
  /** When the last step up to a richer tier was taken, and how many to each tier had to be taken back. */
  #climbed: number | null = null;
  #lost: Partial<Record<Tier, number>> = {};
  /** This device's measured speed, as it was placed by. */
  #speed: ProbeResult | null = null;
  readonly rest = new RestClock({ frames: 0 });

  constructor(o: TrueRunOptions) {
    this.#o = o;
    this.#dev = o.device ?? DEVICE;
    this.#tier = o.tier ?? (o.recipe.tiers.includes("gpu-basic") ? "gpu-basic" : o.recipe.tiers[0]!);
    this.#held = !!o.tier;
    this.#gov = this.#newGovernor();
    this.#plan = plan(o.recipe, o.library, this.#tier, 0);
    this.#unsub = this.#dev.onChange(() => void this.place());
  }

  #budget(t: Tier) {
    return this.#o.budget_ms ?? this.#o.recipe.budget_ms?.[t] ?? DEFAULT_BUDGET_MS[t];
  }

  /** What frame times are judged against: the tier's budget, or the screen's own refresh where it is slower. */
  #judged(t: Tier) {
    return judgedBudget(this.#budget(t), this.#dev.refresh?.() ?? null);
  }

  #newGovernor(level = 0) {
    return new Governor(maxLevel(this.#o.recipe, this.#tier, this.#held), { budget_ms: this.#judged(this.#tier), sure: sureOf(this.#tier) }, level);
  }

  /** Place the view by the device (again). Resolves when placed; the probe may place it once more later. */
  async place(): Promise<void> {
    if (this.#disposed) return;
    const o = this.#o;
    let tier: Tier;
    if (o.tier) tier = o.tier;
    else {
      const caps = o.backend ? await this.#dev.caps().catch(() => null) : null;
      const speed = caps && o.backend ? await this.#dev.speed({ ...caps, backend: o.backend }) : null;
      this.#speed = speed;
      this.#placed = place({ caps: { backend: o.backend, compute: o.backend === "webgpu" && !!caps?.compute }, probe: speed, pixels: o.pixels, recipe: o.recipe, library: o.library, choice: this.#dev.quality(), heat_ceiling: this.#dev.heatCeiling() });
      tier = this.#placed.tier;
    }
    if (this.#disposed) return;
    if (!o.recipe.tiers.includes(tier)) tier = o.recipe.tiers.find((t) => t !== "still") ?? tier;
    const changed = tier !== this.#tier;
    this.#held = !!o.tier || this.#placed?.by === "choice";
    this.#tier = tier;
    if (changed || this.#gov.max !== maxLevel(o.recipe, tier, this.#held)) this.#gov = this.#newGovernor(changed && this.#lowered ? this.#noLarger(this.#plan.render_scale) : 0);
    this.#lowered = false;
    if (changed) this.#lost = {};
    this.#replan();
    this.rest.aim(REST_FRAMES[tier], 0);
    o.onChange?.();
  }

  /** The richest level of this tier drawn no larger than this. A lower tier entered at its top drew the whole view again,
   * at a slower tier's budget: the step meant to spare the device gave it twice the pixels (UR3e, on Alex's PC). */
  #noLarger(scale: number): number {
    const max = maxLevel(this.#o.recipe, this.#tier, this.#held);
    for (let l = 0; l < max; l++) if (this.#at(l).render_scale <= scale) return l;
    return max;
  }

  /** What a level of this placement draws. */
  #at(level: number): Plan {
    return plan(this.#o.recipe, this.#o.library, this.#tier, level, {}, this.#held);
  }

  /** What a plan should cost on this device, ms. A richer level is judged by its ratio to the one drawn, so both must be
   * reckoned at the same speed: with only one of them so, a quick device's step back up read three times too dear and
   * the ground stayed at Light at 5 ms a frame (27 Dec 2026). */
  #estimate(p: Plan): number {
    return estimateMs(p, this.#o.library, this.#o.pixels, {}, (this.#speed ?? dev.speedNow())?.factors ?? null);
  }

  #replan() {
    this.#plan = this.#at(this.#gov.level);
  }

  /** The view resized or changed recipe: the governor starts again from the top of the new placement. */
  update(n: Partial<Pick<TrueRunOptions, "pixels" | "backend" | "tier" | "recipe" | "budget_ms">>): void {
    const re = (n.backend !== undefined && n.backend !== this.#o.backend) || n.tier !== this.#o.tier || (n.recipe && n.recipe !== this.#o.recipe);
    this.#o = { ...this.#o, ...n };
    if (re || n.pixels !== undefined) void this.place();
  }

  /**
   * What to draw now. At rest, the recipe's still passes at full size, where this device draws the moving picture
   * within its budget. Where it does not (the governor has stepped down, or its frames run over budget), it sharpens at
   * rest on what it draws moving: the still passes at full size cost many moving frames each, and on CI's software GPU
   * one took 4 to 5 s here and longer there, and the page answered nothing meanwhile (9 Dec 2026, run-through e2e).
   */
  settings(atRest = false): TrueSettings {
    const full = atRest && this.#affordsStill();
    const p = full && this.#o.recipe.tiers.includes("still") ? plan(this.#o.recipe, this.#o.library, "still", 0) : this.#plan;
    const params: TrueSettings["params"] = {};
    for (const x of p.passes) params[x.id.replace(/-(still|basic|high|ultra)$/, "")] = x.params;
    return { tier: p.tier, render_scale: full ? 1 : p.render_scale, params };
  }

  /** The moving picture is drawn at its richest and within the budget (or not timed yet). */
  #affordsStill(): boolean {
    return this.#gov.level === 0 && !(this.#gov.ewma > this.#budget(this.#tier));
  }

  /** The frame budget for the tier it is placed at, ms. */
  get budget_ms(): number {
    return this.#budget(this.#tier);
  }

  /** At its lowest level and still far over budget (twice over, smoothed): the device cannot draw this view moving at a
   * frame rate, however little it draws. */
  get floorSlow(): boolean {
    return this.#gov.level >= this.#gov.max && Number.isFinite(this.#gov.ewma) && this.#gov.ewma > 2 * this.#budget(this.#tier);
  }

  get plan(): Plan {
    return this.#plan;
  }

  /**
   * One frame drawn while moving, `ms` long, at `now`. Returns true when the settings changed (redraw with them).
   * Also restarts the wait for rest: any drawn frame means the view changed.
   */
  frame(ms: number, now: number): boolean {
    perf.record(this.#o.source, ms, { detail: this.#plan.tier });
    this.rest.moved(now);
    const gap = this.#last === null ? 0 : now - this.#last;
    this.#last = now;
    if (sureOf(this.#tier) && this.#inTail(gap, now, ms)) return false;
    // The time between frames cannot fall below one refresh: judged against the screen once it is measured.
    this.#gov.budget_ms = this.#judged(this.#tier);
    const est = this.#estimate(this.#plan);
    const ratio = est > 0 && Number.isFinite(this.#gov.ewma) ? this.#gov.ewma / est : null;
    const move = this.#gov.sample(ms, (lv) => {
      const up = this.#at(lv);
      if (up.tier !== this.#plan.tier && (this.#lost[up.tier] ?? 0) >= CLIMBS(up.tier)) return Number.POSITIVE_INFINITY;
      return ratio === null ? null : this.#estimate(up) * ratio;
    });
    if (ms < EASY * this.#gov.budget_ms) this.#easy++;
    if (ms <= this.#gov.budget_ms) this.#kept += Math.max(ms, Math.min(gap, STALL_MS));
    if (!move) return false;
    if (this.#easy >= EASY_FRAMES) this.#dev.heatCool?.();
    this.#easy = 0;
    const was = this.#plan.tier;
    this.#replan();
    if (this.#plan.tier !== was) {
      if (move === "up") this.#climbed = now;
      else if (this.#climbed !== null && now - this.#climbed < HELD_MS) this.#lost[was] = (this.#lost[was] ?? 0) + 1;
      this.#tailTo = now + TAIL_MS;
    }
    if (move === "down" && !this.#o.tier && this.#kept >= WARM_MS && this.#dev.heatDown(now, this.#tier)) {
      this.#lowered = true;
      void this.place();
    }
    this.#o.onChange?.();
    return true;
  }

  /** Whether this frame is the tail of a stall, and so says nothing of what the device can draw. */
  #inTail(gap: number, now: number, ms: number): boolean {
    if (gap >= STALL_MS) this.#tailTo = now + TAIL_MS;
    if (now >= this.#tailTo) {
      if (ms <= this.#gov.budget_ms) this.#tails = 0;
      return false;
    }
    this.#tails += Math.min(gap, 4 * STALL_MS); // An idle view's wait is not work.
    return this.#tails < TAILS_MS;
  }

  #loweredSays(): string | null {
    const placed = this.#placed;
    if (this.#held || !placed) return null;
    const { recipe } = this.#o;
    const now = this.#plan.tier;
    if (now !== "gpu-basic" || !sureOf(placed.earned) || !recipe.tiers.some(sureOf)) return null;
    return recipe.degrade.find((d) => "tier" in d && d.tier === now)?.says ?? `Dropped to ${tierWords(now)}.`;
  }

  status(): TrueStatus {
    const p = this.#plan;
    const budget = this.#judged(this.#tier);
    return {
      tier: p.tier,
      level: p.level,
      max: this.#gov.max,
      badge: badge({ reductions: p.reductions, ewma_ms: this.#gov.ewma, budget_ms: budget, lift: this.#o.recipe.lift, at_floor: p.level >= this.#gov.max }),
      lowered: this.#loweredSays(),
      note: this.#o.tier ? `Drawn at ${this.#o.tier} as set, not by this device's own choice.` : (this.#placed?.note ?? "Placing…"),
      ewma_ms: this.#gov.ewma,
      budget_ms: budget,
      estimate_ms: this.#estimate(p),
      rest: this.rest.state,
      rest_frames: this.rest.frames,
    };
  }

  dispose(): void {
    this.#disposed = true;
    this.#unsub();
  }
}
