// The device as the renderer sees it (VP4): its capabilities and measured speed, read once a page and shared by
// every view; the visit's heat watch; the person's Quality choice. Views read placement from here through probe.ts
// `place()`. Presentation only: nothing here reaches the kernel, and nothing is sent anywhere.
import { cardShare, inTurn, threadsFrom, type GraphicsCard } from "../../ui-contract/src/index.ts";
import { HeatWatch, loadProbe, loadQuality, probeKey, saveProbe, saveQuality, type Capabilities, type ProbeResult, type QualityChoice } from "./probe.ts";

/** The device's capabilities and measured speed (VP4 probe.ts): read once a page, the speed cached on the device. */
let capsRead: Promise<Capabilities> | null = null;
/** The page's measurings by what they measured (`probeKey`), one of each, and the last begun: they run one after another,
 * as two at once slow each other. There was one for the page: where True's preparing asked for WebGPU first, a view that
 * drew in WebGL2 was told for ever that its speed was on the way, and stayed at Light (RTX 4070, 2 Jan 2027). */
const probes = new Map<string, Promise<ProbeResult | null>>();
const speeds = new Map<string, ProbeResult>();
let measuring: Promise<unknown> | null = null;
export const speedListeners = new Set<() => void>();
/** The heat watch is the visit's, not one view's: a hot device stays lowered on every view. */
export const heat = new HeatWatch();
let lastSpeed: ProbeResult | null = null;

const storage = (): Storage | null => {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
};

export async function deviceCaps(): Promise<Capabilities> {
  capsRead ??= import("./probe-gpu.ts").then((m) => m.readCapabilities());
  return capsRead;
}

type Measure = (caps: Capabilities) => Promise<ProbeResult | null>;
const measured: Measure = (caps) => import("./probe-gpu.ts").then((m) => m.measureProbe(caps));

/** The measured speed: the cached probe for this adapter and browser, else null while one is measured in the background. */
export async function deviceSpeed(caps: Capabilities, measure: Measure = measured): Promise<ProbeResult | null> {
  const key = probeKey(caps, typeof navigator !== "undefined" ? navigator.userAgent : "");
  const kept = loadProbe(storage(), key);
  if (kept) return (lastSpeed = kept);
  const had = speeds.get(key);
  if (had) return (lastSpeed = had);
  if (!probes.has(key)) {
    const probe = (measuring ? measuring.then(() => measure(caps)) : measure(caps))
      .then((r) => {
        // Begun again meanwhile (`measureAgain`): this one is let go.
        if (probes.get(key) !== probe) return r;
        // A measure its own times disagree about does for this page; the next one measures again.
        if (r) (speeds.set(key, (lastSpeed = { ...r, key })), r.steady && saveProbe(storage(), lastSpeed));
        for (const l of speedListeners) l();
        return r;
      })
      .catch(() => null);
    probes.set(key, probe);
    measuring = probe;
  }
  return null;
}

/**
 * The speed once this page has it, and the kind of drawing it was measured with: the measuring is waited for if it is
 * under way, and never when it is over. A listener (`onPlacementChange`) hears only a measuring that ends after it began
 * to listen. The kind is the one the views draw with, which is not always the one `caps` names.
 */
export async function speedSettled(caps: Capabilities, measure: Measure = measured): Promise<{ speed: ProbeResult | null; backend: Capabilities["backend"] }> {
  // Kept on this device the views' way: asked the other way it would be measured again, and the kept one written over.
  const agent = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const had = lastSpeed ?? (["webgpu", "webgl2"] as const).map((backend) => loadProbe(storage(), probeKey({ ...caps, backend }, agent))).find((r) => r) ?? null;
  // One already begun is the views' own, whichever kind it is.
  if (!had && !measuring) await deviceSpeed(caps, measure);
  const speed = had ?? (await measuring, lastSpeed);
  const kind = speed?.key.split("|")[0];
  return { speed, backend: kind === "webgpu" || kind === "webgl2" ? kind : caps.backend };
}

let doubted = false;
/** The card draws much faster than its measured speed says (true-run.ts): measured again, once a page. */
export function doubtSpeed(): void {
  if (doubted) return;
  doubted = true;
  void measureAgain().catch(() => null);
}

/** Forget the measured speed and measure again (More › Performance › Measure again). Resolves with the new result. */
export async function measureAgain(): Promise<ProbeResult | null> {
  const caps = await deviceCaps();
  try {
    storage()?.removeItem("sse4.render.probe");
  } catch {
    // Nothing kept.
  }
  probes.clear();
  speeds.clear();
  lastSpeed = null;
  await deviceSpeed(caps);
  return (await measuring, lastSpeed);
}

/** The quality choice (More › Performance): kept on the device, and every open view is placed again at once. */
export function setQuality(q: QualityChoice): void {
  saveQuality(storage(), q);
  for (const l of speedListeners) l();
}

/** The Quality choice now (Auto unless the person chose). */
export const quality = (): QualityChoice => loadQuality(storage());

const CARD_STORE = "sse4.render.card";
let told: GraphicsCard | null = null;
/** What the person said of the card (More › Performance), kept on the device; what they left out is worked out. */
export function cardTold(): GraphicsCard {
  if (told) return told;
  try {
    const kept = JSON.parse(storage()?.getItem(CARD_STORE) ?? "{}") as GraphicsCard | null;
    const n = (x: unknown) => (typeof x === "number" && x > 0 ? x : undefined);
    return (told = { threads: n(kept?.threads), memory_gb: n(kept?.memory_gb) });
  } catch {
    return (told = {});
  }
}
export function tellCard(c: GraphicsCard): void {
  told = c;
  try {
    storage()?.setItem(CARD_STORE, JSON.stringify(c));
  } catch {
    // Kept for this page only.
  }
}
/** The card's threads by its measured speed; undefined until it is measured. */
export const threadsMeasured = (): number | undefined => lastSpeed ? threadsFrom(lastSpeed.factors.march) : undefined;
/** What the card is given at once now (ui-contract at-once.ts). Not measured and not told: no limit but each job's own. */
export const cardNow = (): ReturnType<typeof cardShare> => cardShare({ threads: cardTold().threads ?? threadsMeasured(), memory_gb: cardTold().memory_gb });
/** Background work on the card waits here for its turn. */
export const cardTurn = inTurn(() => cardNow().jobs);

/** The device's capabilities and its cached speed, for the performance readout. */
export async function deviceReadout(): Promise<{ caps: Capabilities; probe: ProbeResult | null }> {
  const caps = await deviceCaps();
  const key = probeKey(caps, typeof navigator !== "undefined" ? navigator.userAgent : "");
  return { caps, probe: loadProbe(storage(), key) ?? (lastSpeed?.key === key ? lastSpeed : null) };
}

/** The speed now, if it has been measured (the readout's estimated shares use it). */
export const speedNow = (): ProbeResult | null => lastSpeed;

/** Told when the speed is measured or the Quality choice changes: a view places itself again. Returns the unsubscribe. */
export function onPlacementChange(fn: () => void): () => void {
  speedListeners.add(fn);
  return () => speedListeners.delete(fn);
}

/** Whether this is a phone or a tablet: the browser says so, or a finger is its main pointer. */
export function isPhone(): boolean {
  const said = typeof navigator !== "undefined" ? (navigator as { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile : undefined;
  return said === true || (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches);
}
