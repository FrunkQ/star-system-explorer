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
import { EDGE_LOOKS, ratioSteps, restRatio } from "./stage/sharp.ts";
import { REST_FRAMES, RestClock, SLOW_REST_MS, type RestState } from "./still.ts";
import * as dev from "./device.ts";

/** What the view needs to draw a frame. */
export interface TrueSettings {
  tier: Tier;
  /** Fraction of the view's pixels drawn (the rest enlarged). */
  render_scale: number;
  /** The plan's passes' parameters by use id (e.g. `finish.glare_rungs`, `bodies.sphere_detail`). */
  params: Record<string, Record<string, unknown>>;
  /** Looks taken at each pixel's edges (finish.ts `samples`): more than one where the picture has thin built parts
   * (`TrueRun.smooths`), on a device placed at Full or above, until slow frames take them. */
  samples: number;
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
  /** The card draws far quicker than its measured speed says: measure it again. */
  doubt?(): void;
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
  doubt: () => dev.doubtSpeed(),
  onChange: dev.onPlacementChange,
  refresh: displayRefresh,
};

export interface TrueRunOptions {
  recipe: RecipeDoc;
  library: readonly PassSpec[];
  /** The view's output pixels while it moves: what the device is placed by. */
  pixels: number;
  /** The most of the screen's pixels it may draw for each of those, along a side (stage/sharp.ts); absent, 1. Never part
   * of the placement: counted there, a quick device could be placed lower and lose the plants. */
  sharpest?: number;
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
/** This many frames in a row, each twice over its budget by the card's own clock, and a chosen Full's ratio gives way. */
const HEAVY_FRAMES = 6;
/** A device with this much memory or less draws no more than one look a pixel, GB (as the browser says it). */
const SHORT_GB = 4;
/** On Auto a picture that keeps moving (a running clock, a sea) is drawn sharper too where the card would then spend no
 * more than this share of the frame's budget, seen over this many frames in a row; past the second share it is given up. */
const SPARE = 0.5;
const SPARE_FRAMES = 90;
const SPENT = 0.8;
/** Rest frames that come within this many times the budget, or the screen's own pace, keep up with it. */
const KEEPS_UP = 1.25;
/** The card's time is read a few frames after it was spent. */
const LATE_FRAMES = 6;
/** On Auto at Light, this many frames each under this share of what the measured speed foretells, by the card's own clock:
 * the measure was of a card asleep or at other work, and is taken again. */
const DOUBT = 0.6;
const DOUBT_FRAMES = 30;
/** A climb back to a richer tier that did not last this long was lost. After one lost climb to Ultra, which is only finer,
 * or two to a tier that brings the plants back, this placement tries that tier no more: each try is two freezes of about
 * 4 s, and Alex's AMD card tried an Ultra at 23 ms a frame twice (27 Dec 2026). */
const HELD_MS = 15_000;
/** Where the frames' time is the page's own work, the governor hears the card only past this many budgets (stage.ts). */
const HEARD = 2;
const CLIMBS = (to: Tier) => (to === "gpu-ultra" ? 1 : 2);

export class TrueRun {
  #o: TrueRunOptions;
  #dev: TrueDevice;
  #placed: Placement | null = null;
  #tier: Tier = "gpu-basic";
  #gov: Governor;
  /** This device's last timed frame over its estimate. A step starts the governor's timing again; this stands in till then. */
  #pace = 1;
  /** The graphics card's own time for the last moving frame, at one pixel a point (null: the device cannot say). */
  #card: number | null = null;
  /** The last such time there was: while the card also makes things for later its time is no picture's, and the pauses that
   * go with it are not either. Judged by those, a stand at Starbase rested soft, for good (RTX 4070, 29 Dec 2026). */
  #cardKept: number | null = null;
  /** Set by the stage: the card's own time can be had here, though none has come yet. */
  timed = false;
  #doubts = 0;
  /** Set by the stage: a craft is in the picture, whose edges are smoothed with several looks a pixel (finish.ts
   * `samples`). They cost the card up to 2.5 ms a frame and some 350 MB at 4K on an RTX 4070, so on a slow card or a
   * device short of memory they go before any pixels or anything of the recipe's do. */
  smooths = false;
  #plainEdges = false;
  /** Frames in a row the card itself took longer over than the budget. */
  #over = 0;
  /** Moving frames still to come whose card time may be an older picture's, drawn with the smoothed edges. */
  #late = 0;
  /** The device is short of memory: the smoothed edges stay off for good. */
  #short = false;
  /** On Auto: which of the ratios it moves at (the last, 1, until the card shows time to spare), the moving frames in a
   * row that had it, and how many it takes, doubled each time it was taken back. */
  #free = Number.POSITIVE_INFINITY;
  #roomy = 0;
  #roomyFor = SPARE_FRAMES;
  /** Pixels a point the last rest was drawn at, how many rests in a row then had slow frames, and the most the next may
   * be drawn at. What was foreseen can be far off (a GPU in software, 27 Dec 2026: 600 ms a frame at rest). */
  #restAt = 1;
  #slowRests = 0;
  #restMost = Number.POSITIVE_INFINITY;
  /** What a frame at rest really costs with everything it is meant to have, ms at one pixel a point, learned from the rests'
   * own frames, and what a moving one cost then. It stands in for what is foretold from the moving frames. */
  #own: { ms: number; moving: number | null } | null = null;
  /** The same from the rest being drawn, kept for the next. */
  #ownNext: { ms: number; moving: number | null } | null = null;
  /** The least the card took over a frame of this rest, ms. */
  #least: number | null = null;
  /** Moving frames in a row whose card time is far over what a chosen Full's ratio may cost. */
  #heavy = 0;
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
  /** The card's own time over the frames since the last step, ms, and how many told it. */
  #cardSum = 0;
  #cardTold = 0;
  /** How long frames have kept the budget in this view, ms. */
  #kept = 0;
  /** The clock at the last frame, when the tail of the last stall ends, and how much has been left out for tails in a row. */
  #last: number | null = null;
  #tailTo = Number.NEGATIVE_INFINITY;
  #tails = 0;
  /** When the last step up to a richer tier was taken, and how many to each tier had to be taken back. */
  #climbed: number | null = null;
  #lost: Partial<Record<Tier, number>> = {};
  /** Pixels a point, sharpest first, ending at 1. */
  #ratios: number[] = [1];
  /** This device's measured speed, as it was placed by. */
  #speed: ProbeResult | null = null;
  readonly rest = new RestClock({ frames: 0 });

  constructor(o: TrueRunOptions) {
    this.#o = o;
    this.#dev = o.device ?? DEVICE;
    this.#tier = o.tier ?? (o.recipe.tiers.includes("gpu-basic") ? "gpu-basic" : o.recipe.tiers[0]!);
    this.#held = !!o.tier;
    this.#ratios = ratioSteps(o.sharpest ?? 1);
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

  /** A chosen Full or Ultra moves at the screen's own ratio, and gives that up before anything else: this many of the
   * governor's levels come before the recipe's. */
  get #first(): number {
    return this.#held && sureOf(this.#tier) ? this.#ratios.length - 1 : 0;
  }

  get #max(): number {
    return this.#first + maxLevel(this.#o.recipe, this.#tier, this.#held);
  }

  /** Pixels a point while moving, at a level. */
  #ratioAt(level: number): number {
    const first = this.#first;
    return first > 0 ? this.#ratios[Math.min(level, first)]! : 1;
  }

  /** Whether a craft's edges are drawn with one look a pixel. */
  get plainEdges(): boolean {
    return this.#plainEdges;
  }

  /** Give up the smoothed edges, where there are any left to give: true when that is what goes. */
  #plainer(): boolean {
    if (!this.smooths || this.#plainEdges) return false;
    this.#plainEdges = true;
    // What the card took with them foretells no rest without them: judged by that, a pad rested at 85% of its size for a
    // minute after they went (AMD 890M, 29 Dec 2026).
    this.#card = this.#cardKept = null;
    this.#forgetRests();
    this.#late = LATE_FRAMES;
    this.#gov.restart(this.#gov.level);
    this.#o.onChange?.();
    return true;
  }

  /** Pixels a point while moving, now. */
  get #moving(): number {
    if (this.#first > 0) return this.#ratioAt(this.#gov.level);
    return this.#gov.level === 0 && sureOf(this.#tier) ? this.#ratios[Math.min(this.#free, this.#ratios.length - 1)]! : 1;
  }

  /** Where a new governor starts: the sharpest ratio this device's measured speed says it can keep up, else 1. */
  #start(): number {
    const first = this.#first;
    if (!first || !this.#speed) return first;
    for (let l = 0; l < first; l++) if (this.#estimate(this.#at(l), this.#ratioAt(l)) <= this.#judged(this.#tier)) return l;
    return first;
  }

  #newGovernor(level = this.#start()) {
    return new Governor(this.#max, { budget_ms: this.#judged(this.#tier), sure: sureOf(this.#tier) }, level);
  }

  /** Place the view by the device (again). Resolves when placed; the probe may place it once more later. */
  async place(): Promise<void> {
    if (this.#disposed) return;
    const o = this.#o;
    let tier: Tier;
    let fresh = false;
    if (o.tier) tier = o.tier;
    else {
      const caps = o.backend ? await this.#dev.caps().catch(() => null) : null;
      if (caps?.memory_gb && caps.memory_gb <= SHORT_GB) this.#plainEdges = this.#short = true;
      const speed = caps && o.backend ? await this.#dev.speed({ ...caps, backend: o.backend }) : null;
      fresh = !!speed && speed !== this.#speed;
      this.#speed = speed;
      this.#placed = place({ caps: { backend: o.backend, compute: o.backend === "webgpu" && !!caps?.compute }, probe: speed, pixels: o.pixels, recipe: o.recipe, library: o.library, choice: this.#dev.quality(), heat_ceiling: this.#dev.heatCeiling() });
      tier = this.#placed.tier;
    }
    if (this.#disposed) return;
    if (!o.recipe.tiers.includes(tier)) tier = o.recipe.tiers.find((t) => t !== "still") ?? tier;
    const changed = tier !== this.#tier;
    const size = this.#plan.render_scale * this.#ratioAt(this.#gov.level);
    this.#held = !!o.tier || this.#placed?.by === "choice";
    this.#tier = tier;
    if (changed || this.#gov.max !== this.#max || (fresh && this.#first > 0)) this.#gov = this.#newGovernor(changed && this.#lowered ? this.#noLarger(size) : undefined);
    this.#lowered = false;
    if (changed) (this.#lost = {}), this.#forgetRests();
    this.#replan();
    this.rest.aim(REST_FRAMES[tier], 0);
    o.onChange?.();
  }

  /** The richest level of this tier drawn no larger than this. A lower tier entered at its top drew the whole view again,
   * at a slower tier's budget: the step meant to spare the device gave it twice the pixels (UR3e, on Alex's PC). */
  #noLarger(scale: number): number {
    const max = this.#max;
    for (let l = 0; l < max; l++) if (this.#at(l).render_scale * this.#ratioAt(l) <= scale) return l;
    return max;
  }

  /** What a level of this placement draws. */
  #at(level: number): Plan {
    return plan(this.#o.recipe, this.#o.library, this.#tier, Math.max(0, level - this.#first), {}, this.#held);
  }

  /** What a plan should cost on this device, ms. A richer level is judged by its ratio to the one drawn, so both must be
   * reckoned at the same speed: with only one of them so, a quick device's step back up read three times too dear and
   * the ground stayed at Light at 5 ms a frame (27 Dec 2026). */
  #estimate(p: Plan, ratio: number): number {
    return estimateMs(p, this.#o.library, this.#o.pixels * ratio * ratio, {}, (this.#speed ?? dev.speedNow())?.factors ?? null);
  }

  #replan() {
    this.#plan = this.#at(this.#gov.level);
  }

  /** The view resized or changed recipe: the governor starts again from the top of the new placement. */
  update(n: Partial<Pick<TrueRunOptions, "pixels" | "backend" | "tier" | "recipe" | "budget_ms" | "sharpest">>): void {
    const re = (n.backend !== undefined && n.backend !== this.#o.backend) || n.tier !== this.#o.tier || (n.recipe && n.recipe !== this.#o.recipe);
    this.#o = { ...this.#o, ...n };
    if (n.pixels !== undefined) this.#cardKept = null;
    if (re || n.pixels !== undefined) this.#forgetRests();
    if (n.sharpest !== undefined) (this.#ratios = ratioSteps(n.sharpest)), (this.#free = Number.POSITIVE_INFINITY);
    if (re || n.sharpest !== undefined || n.pixels !== undefined) void this.place();
  }

  /**
   * What to draw now. At rest, the recipe's still passes at full size, where this device draws the moving picture
   * within its budget. Where it does not (the governor has stepped down, or its frames run over budget), it sharpens at
   * rest on what it draws moving: the still passes at full size cost many moving frames each, and on CI's software GPU
   * one took 4 to 5 s here and longer there, and the page answered nothing meanwhile (9 Dec 2026, run-through e2e).
   * Unless the rests' own frames have shown they are quick (`rested`).
   */
  settings(atRest = false): TrueSettings {
    const full = atRest && this.#whole();
    const p = full ? this.#restPlan() : this.#plan;
    const params: TrueSettings["params"] = {};
    for (const x of p.passes) params[x.id.replace(/-(still|basic|high|ultra)$/, "")] = x.params;
    return { tier: p.tier, render_scale: full ? 1 : p.render_scale, params, samples: this.smooths && !this.#plainEdges && sureOf(this.#tier) ? EDGE_LOOKS : 1 };
  }

  /**
   * Pixels to draw for each point of the page: moving, 1 (or, at a chosen Full or Ultra, what the governor allows, and on
   * Auto more where the card has time to spare); at
   * rest, the sharpest of the screen's own whose frame this device draws without holding the page.
   */
  ratio(atRest = false): number {
    return atRest ? (this.#restAt = this.#atRest()) : this.#moving;
  }

  #atRest(): number {
    const now = this.#moving;
    if (this.#ratios.length < 2) return now;
    // The pauses of rests seen before the card first told its time are the page's too: once it tells, they count no more.
    const most = this.#cardKept === null ? this.#restMost : Number.POSITIVE_INFINITY;
    const own = this.#restMs();
    if (own !== null && this.#whole()) return Math.max(now, Math.min(restRatio(this.#ratios, 1, own), most));
    const est = this.#estimate(this.#plan, now);
    const timed = Number.isFinite(this.#gov.ewma);
    const card = this.#card ?? this.#cardKept;
    // Not timed and not measured: nothing says this device can.
    if (!timed && !this.#speed && !dev.speedNow()) return now;
    // The card's own time first: an AMD 890M drew a ship in 4 ms, but frames came 25 to 44 ms apart under a drag, and
    // judged by those it never sharpened (27 Dec 2026).
    const ms = card !== null ? card * now ** 2 : this.timed && this.#speed ? est : timed ? this.#gov.ewma : est * this.#pace;
    // The still passes cost more than the moving ones, where they are drawn.
    const p = this.#affordsStill() ? this.#restPlan() : this.#plan;
    const foreseen = restRatio(this.#ratios, now, est > 0 ? ms * Math.max(1, this.#estimate(p, now) / est) : ms);
    return Math.max(now, Math.min(foreseen, most));
  }

  /** A moving frame's cost as last known, ms at one pixel a point: the card's own where it tells. */
  #movingMs(): number | null {
    return this.#card ?? this.#cardKept ?? (Number.isFinite(this.#gov.ewma) ? this.#gov.ewma / this.#moving ** 2 : null);
  }

  /** What a whole frame at rest should cost by the rests before it, ms at one pixel a point: more where moving frames have
   * since grown dearer (another view, a device gone slow). Null: no rest has told. */
  #restMs(): number | null {
    if (!this.#own) return null;
    const { ms, moving } = this.#own;
    const now = this.#movingMs();
    return ms * (now !== null && moving ? Math.max(1, now / moving) : 1);
  }

  #forgetRests() {
    this.#own = this.#ownNext = this.#least = null;
  }

  /** What a whole picture at rest is drawn with. */
  #restPlan(): Plan {
    return { ...(this.#o.recipe.tiers.includes("still") ? plan(this.#o.recipe, this.#o.library, "still", 0) : this.#plan), render_scale: 1 };
  }

  /** The picture at rest is drawn whole: by what moving frames foretell, or by what rests have really cost. */
  #whole(): boolean {
    if (this.#affordsStill()) return true;
    const own = this.#restMs();
    // A device not known to be quick is held to its frame's budget: the page must go on answering.
    return own !== null && own <= (sureOf(this.#tier) ? SLOW_REST_MS : this.#budget(this.#tier));
  }

  /**
   * One more frame of a rest is drawn, `card` its own time on the card where that is told. True when the rest should
   * begin again, sharper: its frames are quick, and it was drawn soft for what older times foretold. No moving frame comes
   * while a view is still, so nothing else would ever tell: after one slow spell of the page a stand at Starbase stayed
   * at half its sharpness for good, on a card drawing it in 6 to 9 ms (RTX 4070, 31 Dec 2026). It only ever goes up within
   * one rest, so it ends. This sets how sharp a rest is and never the governor's level.
   */
  rested(card: number | null): boolean {
    // The card's time is read late: the first ones are an older picture's.
    if (this.rest.frames <= LATE_FRAMES) return false;
    if (card !== null) this.#least = Math.min(this.#least ?? card, card);
    // Where the card tells its time, the gaps between frames are the page's (`moved`).
    const mute = !this.timed && this.#cardKept === null && card === null;
    const ms = this.#least ?? (mute && this.rest.frame_ms > 0 ? this.rest.frame_ms : null);
    if (ms === null) return false;
    const whole = this.#whole();
    const at = this.#restAt;
    const drawn = this.#estimate(whole ? this.#restPlan() : this.#plan, at);
    const own = { ms: (ms / at ** 2) * (whole || !(drawn > 0) ? 1 : this.#estimate(this.#restPlan(), at) / drawn), moving: this.#movingMs() };
    // Frames as quick as the screen shows them say only that the device keeps up: its measured speed says by how much.
    if (mute && this.#speed && ms <= KEEPS_UP * this.#judged(this.#tier)) own.ms = Math.min(own.ms, this.#estimate(this.#restPlan(), 1));
    const was = this.#own;
    const most = this.#restMost;
    this.#own = own;
    if (mute) this.#restMost = Math.max(most, restRatio(this.#ratios, 1, own.ms));
    if ((this.#whole() && !whole) || this.#atRest() > at) {
      this.#least = this.#ownNext = null;
      return true;
    }
    this.#own = was;
    this.#restMost = most;
    if (!mute) this.#ownNext = own;
    return false;
  }

  /** The view moved again at `now`: the rest that ends says what its frames really took, and so how sharp the next may
   * be. Twice in a row, as one long gap may be the page at work. */
  moved(now: number): void {
    if (this.#ownNext) this.#own = this.#ownNext;
    this.#least = this.#ownNext = null;
    const ms = this.rest.frame_ms;
    // Where the card tells its own time, that foresees the next rest (`ratio`), and gaps between the frames of the last one
    // are the page's: two pauses of 0.9 s held a stand at Starbase soft at 28 ms a frame (AMD 890M, 29 Dec 2026).
    if (this.rest.frames > 0 && ms > 0 && this.#cardKept === null) {
      const fits = restRatio(this.#ratios, 1, ms / this.#restAt ** 2);
      this.#slowRests = ms > SLOW_REST_MS ? this.#slowRests + 1 : 0;
      if (this.#slowRests >= 2 || fits > this.#restMost) this.#restMost = fits;
    }
    this.rest.moved(now);
  }

  /**
   * The picture's time is held and stepped, as when a film is captured: nobody waits on a frame. A chosen Full or Ultra
   * is then drawn at its richest however long each takes, and true is returned: the frame's time is not to be judged.
   * At 0.5 to 0.8 s a picture, most of it saving the picture, a 4K film of the zoom fell to 1920x1080 in 54 of 73
   * pictures (29 Dec 2026). On Auto it changes nothing.
   */
  filmed(): boolean {
    if (!this.#held || !sureOf(this.#tier)) return false;
    if (this.#gov.level > 0 || (this.#plainEdges && !this.#short)) {
      this.#plainEdges = this.#short;
      this.#gov.restart(0);
      this.#replan();
      this.#o.onChange?.();
    }
    return true;
  }

  /** The moving picture is drawn at its richest and within the budget (or not timed yet). A smaller ratio is no plainer. */
  #affordsStill(): boolean {
    return this.#gov.level <= this.#first && !(this.#gov.ewma > this.#budget(this.#tier));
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
   * Also restarts the wait for rest: any drawn frame means the view changed. `card` is the graphics card's own part of
   * it, where the device can say: under a hand's drag frames come at the pace of the hand, which is no cost of the picture.
   */
  frame(ms: number, now: number, card: number | null = null): boolean {
    const late = this.#late > 0 && this.#late-- > 0;
    this.#card = card === null || late ? null : card / this.#moving ** 2;
    if (this.#card !== null) this.#cardKept = this.#card;
    if (card !== null) this.#doubt(card);
    if (card !== null && !late) (this.#cardSum += card), this.#cardTold++;
    perf.record(this.#o.source, ms, { detail: this.#plan.tier });
    this.moved(now);
    const gap = this.#last === null ? 0 : now - this.#last;
    this.#last = now;
    if (card !== null && (this.#tooSharp(card) || (this.#card !== null && this.#spare()) || this.#overspent(card))) return true;
    if (sureOf(this.#tier) && this.#inTail(gap, now, ms)) return false;
    // The time between frames cannot fall below one refresh: judged against the screen once it is measured.
    this.#gov.budget_ms = this.#judged(this.#tier);
    const est = this.#estimate(this.#plan, this.#moving);
    const ratio = est > 0 && Number.isFinite(this.#gov.ewma) ? this.#gov.ewma / est : null;
    if (ratio !== null) this.#pace = ratio;
    // Where the page's own work is what is timed (the ground), a plainer picture does not shorten it: 12 to 15 ms a frame
    // at Light, never well under 17, and after one busy spell neither of Alex's cards climbed back in 90 s (1 Jan 2027).
    // So there a frame in budget is enough to climb by, and the card's time says what the richer level would take. It only
    // ever allows a step up: told to the governor as the frame's own time it would take the trees away.
    const drawn = this.timed ? (this.#card ?? this.#cardKept) : null;
    const move = this.#gov.sample(ms, (lv) => {
      const up = this.#at(lv);
      if (up.tier !== this.#plan.tier && (this.#lost[up.tier] ?? 0) >= CLIMBS(up.tier)) return Number.POSITIVE_INFINITY;
      const then = this.#estimate(up, this.#ratioAt(lv));
      // A richer level stays where its frames are not heard as slow; a chosen Full's sharpness is held to the budget itself.
      if (drawn !== null && est > 0) return (drawn * this.#moving ** 2 * then) / est / (lv < this.#first ? 1 : HEARD);
      return ratio === null ? null : then * ratio;
    }, drawn !== null);
    if (ms < EASY * this.#gov.budget_ms) this.#easy++;
    if (ms <= this.#gov.budget_ms) this.#kept += Math.max(ms, Math.min(gap, STALL_MS));
    if (!move) return false;
    // The step is taken back: the smoothed edges go in its place, and the next is judged without them.
    if (move === "down" && this.smooths && !this.#plainEdges) return this.#gov.restart(this.#gov.level - 1), this.#plainer();
    if (this.#easy >= EASY_FRAMES) this.#dev.heatCool?.();
    this.#easy = 0;
    // A card that kept the budget by its own clock is neither hot nor slow: the page held the frames up. Counted as heat,
    // one busy spell at the Cape cost a quick card its trees for the whole visit (RTX 4070, 31 Dec 2026).
    const page = this.#cardTold > 0 && this.#cardSum / this.#cardTold <= this.#judged(this.#tier);
    this.#cardSum = this.#cardTold = 0;
    const was = this.#plan.tier;
    this.#replan();
    if (this.#plan.tier !== was) {
      if (move === "up") this.#climbed = now;
      else if (this.#climbed !== null && now - this.#climbed < HELD_MS) this.#lost[was] = (this.#lost[was] ?? 0) + 1;
      this.#tailTo = now + TAIL_MS;
    }
    // A smaller ratio is the size giving way, not the device slowing: it says nothing of heat.
    if (move === "down" && !page && !this.#o.tier && this.#gov.level > this.#first && this.#kept >= WARM_MS && this.#dev.heatDown(now, this.#tier)) {
      this.#lowered = true;
      void this.place();
    }
    this.#o.onChange?.();
    return true;
  }

  /**
   * A chosen Full drawn at more pixels than the card can keep up with gives them up within a few frames, straight to a
   * ratio that fits. The card's own time holds in a stall's tail too, where nothing else is judged: every drag starts
   * after a pause, and on an AMD 890M a galaxy at Full turned at 10 frames a second through each (27 Dec 2026).
   */
  #tooSharp(card: number): boolean {
    const at = this.#gov.level;
    const budget = this.#judged(this.#tier);
    if (!this.#first) return false;
    this.#heavy = at < this.#first && card > 2 * budget ? this.#heavy + 1 : 0;
    if (this.#heavy < HEAVY_FRAMES) return false;
    this.#heavy = 0;
    if (this.#plainer()) return true;
    const was = this.#ratioAt(at);
    let to = at + 1;
    while (to < this.#first && card * (this.#ratioAt(to) / was) ** 2 > budget) to++;
    this.#gov.restart(to);
    this.#replan();
    this.#o.onChange?.();
    return true;
  }

  /** The smoothed edges go where the card stays over the budget with them, though the page may keep up: at rest the
   * picture still has every edge smooth, and no quality is lost for them. */
  #overspent(card: number): boolean {
    this.#over = card > this.#judged(this.#tier) ? this.#over + 1 : 0;
    return this.#over >= SPARE_FRAMES && this.#plainer();
  }

  /** On Auto at Light: whether the card is far quicker than the speed it was placed by. */
  #doubt(card: number): void {
    if (this.#held || !this.#speed || this.#placed?.earned !== "gpu-basic" || !this.#o.recipe.tiers.some(sureOf)) return;
    if (card < DOUBT * this.#estimate(this.#plan, this.#moving) && ++this.#doubts === DOUBT_FRAMES) this.#dev.doubt?.();
  }

  /** On Auto: sharper while moving once the card has shown time to spare, by its own clock, and back when it has not. */
  #spare(): boolean {
    const last = this.#ratios.length - 1;
    if (this.#held || last < 1 || !sureOf(this.#tier) || this.#gov.level > 0) return (this.#free = last), (this.#roomy = 0), false;
    const budget = this.#judged(this.#tier);
    const now = Math.min(this.#free, last);
    const cost = (i: number) => this.#card! * this.#ratios[i]! ** 2;
    if (now < last && cost(now) > SPENT * budget) {
      if (++this.#heavy < HEAVY_FRAMES) return false;
      if (this.#plainer()) return (this.#heavy = 0), true;
      this.#roomyFor = Math.min(this.#roomyFor * 2, 3600);
    } else {
      this.#heavy = 0;
      this.#roomy = now > 0 && cost(now - 1) <= SPARE * budget ? this.#roomy + 1 : 0;
      if (this.#roomy < this.#roomyFor) return false;
    }
    this.#heavy = this.#roomy = 0;
    const fits = this.#ratios.findIndex((_, i) => cost(i) <= SPARE * budget);
    this.#free = fits < 0 ? last : fits;
    this.#o.onChange?.();
    return true;
  }

  /**
   * A moving frame drawn while some of its shaders are still being built: what is on screen stands in for the picture, and
   * the builds keep the page and the browser's graphics process busy, so its time says nothing of what the device can draw.
   * On a device measured quick it is not judged (true), nor are slow frames just after. On an RTX 4070 in WebGL2 the ground
   * was dropped to Light 1 s before its first picture at High was ready, the card at 3 ms a frame, and then waited 18 s
   * more for Light's own shader (2 Jan 2027). Elsewhere it is judged as any other, so a slow device still gives way at once.
   */
  standsIn(now: number): boolean {
    if (!sureOf(this.#tier)) return false;
    this.#last = now;
    this.#tailTo = now + TAIL_MS;
    this.moved(now);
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
    const level = this.#gov.level;
    const less = this.#first > 0 && level > 0 ? ["Drawn at less than your screen's own sharpness while it moves."] : [];
    return {
      tier: p.tier,
      level,
      max: this.#gov.max,
      badge: badge({ reductions: [...less, ...p.reductions], ewma_ms: this.#gov.ewma, budget_ms: budget, lift: this.#o.recipe.lift, at_floor: level >= this.#gov.max }),
      lowered: this.#loweredSays(),
      note: this.#o.tier ? `Drawn at ${this.#o.tier} as set, not by this device's own choice.` : (this.#placed?.note ?? "Placing…"),
      ewma_ms: this.#gov.ewma,
      budget_ms: budget,
      estimate_ms: this.#estimate(p, this.#ratioAt(level)),
      rest: this.rest.state,
      rest_frames: this.rest.frames,
    };
  }

  dispose(): void {
    this.#disposed = true;
    this.#unsub();
  }
}
