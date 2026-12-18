// Push to the store, the app's half (PS2 to PS4; handover/design/SSE4-push-to-store-design.md, accepted by Alex
// 9 Dec 2026). The kernel plans what a pick sends (`plan_push`: goes, comes along, needs, standard, stays) and makes
// the one pack; the goes list (push-goes.ts) builds a campaign; this module names the places of the open packs, puts
// the files together, and talks to Explorers: device pairing (Connect, once per device), then the push route, which
// stages the files privately, checks them, answers with the listing as it will appear, and releases on a second press
// (or the same press when nothing is wrong). Shapes agreed with the Explorers builder in project file
// sse4/push/store-push-api.md. Nothing here publishes on its own: every step is a screen command a person runs.
import { EXPLORERS_ORIGIN } from "./pack-needs.ts";
import { packHolds, type PushPicture } from "./push-pictures.ts";
import { builtOnList, type BuiltOn } from "./pack-label.ts";
import { builtOnFor, campaignForPush, packForPush, type Left } from "./push-goes.ts";
import { gzipText } from "./zip.ts";
import { toBase64 } from "./chronicle-pack.ts";
import type { PackDoc } from "./physics.ts";

export type PushPlace = "app" | "store" | "mine" | "file";

/** What the kernel's `plan_push` is asked. */
export interface PushAsk {
  pick: string[];
  packs?: { pack: unknown; place?: PushPlace }[];
  make?: PushMake;
}

/** The pack a push makes: its id under the maker's own name, its version and its `about`. */
export interface PushMake {
  id: string;
  version: string;
  title?: string;
  summary?: string;
  licence?: string;
  maker?: { name: string; handle?: string };
  fan_setting?: string;
  changes?: string;
  built_on?: BuiltOn[];
  figures?: Record<string, Record<string, number>>;
}

export interface PushItem { thing: string; pack: string; by?: string }
export interface PushNeed { pack: string; version: string; fingerprint?: string; things: string[] }
export interface PushStay { thing: string; pack?: string; by?: string; why: string }
/** The kernel's plan (`sse_pack::push::Plan`). */
export interface PushPlan {
  goes: PushItem[];
  comes: PushItem[];
  needs: PushNeed[];
  standard: Record<string, string[]>;
  stays: PushStay[];
  whole_only: string[];
  whole: string[];
}
export interface PushPlanned {
  plan: PushPlan;
  pack?: Record<string, unknown>;
  fingerprint?: string;
  renamed?: Record<string, string>;
  refused?: string;
}

/** The campaign's own designs, as the kernel names their pseudo-pack. */
export const CAMPAIGN_DESIGNS = "campaign.designs";

/**
 * The place of an open pack: official packs ship with the app; one with an Explorers link is on the store; `local.`,
 * `campaign.` and the maker's own (its first segment is the connected handle) are the user's; anything else came from
 * a file. Suggest, never refuse: the sheet shows the place and its reason.
 */
export function placeOf(id: string, o: { explorers?: boolean; handle?: string | null } = {}): PushPlace {
  if (id.startsWith("sse.")) return "app";
  if (o.explorers) return "store";
  if (id.startsWith("local.") || id.startsWith("campaign.")) return "mine";
  if (o.handle && id.split(".")[0] === o.handle) return "mine";
  return "file";
}

/** A thing's words for the sheet: "palette/parts/alex.ring" reads "part alex.ring". */
export function thingWords(thing: string): string {
  const i = thing.lastIndexOf("/");
  const family = i < 0 ? "" : thing.slice(0, i);
  const id = i < 0 ? thing : thing.slice(i + 1);
  const kind: Record<string, string> = { designs: "ship", "palette/parts": "part", "palette/eras": "era", "palette/fittings": "fitting", "tags/tags": "tag", "tags/groups": "tag group", examples: "example ship" };
  return `${kind[family] ?? family.replace(/_/g, " ").replace(/\//g, " ")} ${id}`.trim();
}

/** The plan in the sheet's words: comes with it, needs, standard, stays, each a line. */
export function planWords(p: PushPlan): { goes: string[]; comes: string[]; needs: string[]; standard: string | null; stays: string[]; wholeOnly: string | null } {
  const std = Object.values(p.standard).reduce((n, l) => n + l.length, 0);
  return {
    goes: [...p.whole.map((w) => `the whole pack ${w}`), ...p.goes.map((g) => thingWords(g.thing))],
    comes: p.comes.map((c) => `${thingWords(c.thing)} (${c.by ? `used by ${thingWords(c.by)}` : "picked"})`),
    needs: p.needs.map((n) => `${n.pack} ${n.version} (${n.things.length} ${n.things.length === 1 ? "thing" : "things"} used)`),
    standard: std ? `Uses ${std} standard ${std === 1 ? "thing" : "things"} that ship with SSE4` : null,
    stays: p.stays.map((s) => `${thingWords(s.thing)}: ${s.why}`),
    wholeOnly: p.whole_only.length ? `${p.whole_only.join(", ")} can go only as a whole pack` : null,
  };
}

/** A name segment from words ("Frontier Yards" to "frontier-yards"). */
export function pushSlug(words: string): string {
  return words.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "pack";
}

/** One file of a push, as the store takes it. */
export interface PushFile {
  name: string;
  base64: string;
  fingerprint?: string;
  /** What it holds, in the store's things, for its card (push-pictures.ts `packHolds`, `campaignHolds`). */
  holds?: import("./push-pictures.ts").Holds;
  /** A campaign's system, for the store's Diagram cover (`campaignSketch`). */
  sketch?: import("./push-pictures.ts").Sketch;
}

/** A pack as a push file: only its manifest's fields, as JSON. */
export function packFile(pack: unknown, fingerprint?: string): { file: PushFile; left: Left[]; bytes: Uint8Array } {
  const { doc, left } = packForPush(pack);
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  const id = typeof doc.id === "string" ? doc.id : "pack";
  const version = typeof doc.version === "string" ? doc.version : "0.0.0";
  const holds = packHolds(doc);
  return { file: { name: `${id}-${version}.json`, base64: toBase64(bytes), ...(fingerprint ? { fingerprint } : {}), ...(Object.keys(holds).length ? { holds } : {}) }, left, bytes };
}

/** A campaign as a push file: built from the goes list with the ticks chosen, gzipped. */
export async function campaignFile(save: unknown, o: { ticks?: Iterable<string>; licence?: string; built_on?: BuiltOn[]; title?: string; holds?: import("./push-pictures.ts").Holds; sketch?: import("./push-pictures.ts").Sketch | null } = {}): Promise<{ file: PushFile; left: Left[]; bytes: Uint8Array }> {
  const { doc, left } = campaignForPush(save, o);
  const bytes = await gzipText(JSON.stringify(doc));
  return { file: { name: `${pushSlug(o.title ?? String(doc.title ?? "campaign"))}.sse-campaign.json.gz`, base64: toBase64(bytes), ...(o.holds && Object.keys(o.holds).length ? { holds: o.holds } : {}), ...(o.sketch ? { sketch: o.sketch } : {}) }, left, bytes };
}

/** The listing that rides with a push (the store's page; not part of any file). */
export interface PushListing { title?: string; summary?: string; licence?: string; fanSetting?: string; whatChanged?: string; /** The store's card in one of its screens (night, amber, mono, green). */ screen?: Screen }
/** The store's screens (its palette table), applied by the store to a picture or its card; left out: as taken. */
export const SCREENS = ["night", "amber", "mono", "green"] as const;
export type Screen = (typeof SCREENS)[number];

export interface StoreItem { name?: string; licence?: string; kind: string; slug: string; listing: string; title: string; packId?: string; version?: string; revision?: number; problems: string[]; warnings: string[] }
export interface StorePush { id: string; expiresAt: string; state: string }
/** What a release made public, each with its listing page. */
export interface StoreReleased { slug: string; listing: string; revision?: number; url: string }
export type StoreAnswer = { ok: true; push: StorePush; items: StoreItem[]; problems: string[]; released?: StoreReleased[] } | { ok: false; why: string; status?: number; problems?: string[] };

type Fetch = typeof fetch;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

async function storeCall(path: string, token: string, body: unknown, get: Fetch, method = "POST"): Promise<StoreAnswer> {
  let r: Response;
  try {
    r = await get(`${EXPLORERS_ORIGIN}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch (e) {
    return { ok: false, why: `Explorers could not be reached (${(e as Error).message}).` };
  }
  let j: unknown = null;
  try {
    j = await r.json();
  } catch {
    /* an answer with no body */
  }
  if (r.status === 401) return { ok: false, status: 401, why: "Explorers no longer knows this device: connect again." };
  if (!isObj(j) || !isObj(j.push) || !Array.isArray(j.items)) {
    const said = isObj(j) ? (typeof j.message === "string" ? j.message : typeof j.error === "string" ? j.error : null) : null;
    const msg = r.status === 503 ? "Explorers is not taking pushes yet (its database change has not been run)." : (said ?? `Explorers answered ${r.status}.`);
    const itemProblems = isObj(j) && Array.isArray(j.items) ? (j.items as StoreItem[]).flatMap((i) => (i.problems ?? []).map((p) => `${i.title ?? i.name}: ${p}`)) : [];
    return { ok: false, status: r.status, why: msg, problems: [...(isObj(j) && Array.isArray(j.problems) ? j.problems.map(String) : []), ...itemProblems] };
  }
  const released = Array.isArray(j.released) ? (j.released as StoreReleased[]).filter((r) => isObj(r) && typeof r.url === "string" && r.url.startsWith(`${EXPLORERS_ORIGIN}/`)) : undefined;
  return { ok: true, push: j.push as unknown as StorePush, items: j.items as StoreItem[], problems: Array.isArray(j.problems) ? j.problems.map(String) : [], ...(released ? { released } : {}) };
}

/** Send files to the store, staged privately; with `release`, released in the same call when the store finds nothing wrong. */
export function sendPush(token: string, files: PushFile[], listing: PushListing, o: { release?: boolean; get?: Fetch; pictures?: PushPicture[] } = {}): Promise<StoreAnswer> {
  // `attest`: the sheet's rights statement, ticked by the person (the store refuses a push without it). The first file
  // is the pick: the listing's fields go to it. Pictures (push-pictures.ts) ride beside the files, the cover marked.
  return storeCall("/api/v4/push", token, { files, listing, attest: true, ...(o.pictures?.length ? { pictures: o.pictures } : {}), ...(o.release ? { release: true } : {}) }, o.get ?? fetch);
}

/** Release a staged push: every file public in one act, or none. */
export function releasePush(token: string, id: string, get: Fetch = fetch): Promise<StoreAnswer> {
  return storeCall(`/api/v4/push/${encodeURIComponent(id)}/release`, token, {}, get);
}

/** Read a staged push's preview again. */
export function readPush(token: string, id: string, get: Fetch = fetch): Promise<StoreAnswer> {
  return storeCall(`/api/v4/push/${encodeURIComponent(id)}`, token, undefined, get, "GET");
}

/** The store's page for a listing. */
export const listingUrl = (slug: string) => `${EXPLORERS_ORIGIN}/l/${encodeURIComponent(slug)}`;

// Connect: the device pairing Explorers already has (`/api/device/start`, `/poll`). The app shows a short code, the
// person approves it in the browser, and the token comes back once. It is a device preference, kept in this browser
// only, never in a save (the goes list would not carry it anyway).
export interface Pairing { device_code: string; user_code: string; verification_url: string; expires_in: number; interval: number }
export interface Connected { token: string; handle: string | null }
const TOKEN_KEY = "sse.explorers.device";

export async function startPairing(get: Fetch = fetch, version?: string): Promise<{ ok: true; pairing: Pairing } | { ok: false; why: string }> {
  try {
    const r = await get(`${EXPLORERS_ORIGIN}/api/device/start`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client: "Star System Explorer 4", ...(version ? { version } : {}) }) });
    if (!r.ok) return { ok: false, why: r.status === 404 ? "Explorers is not taking new connections just now." : `Explorers answered ${r.status}.` };
    const j = (await r.json()) as Pairing;
    if (typeof j.device_code !== "string" || typeof j.user_code !== "string") return { ok: false, why: "Explorers' answer could not be read." };
    return { ok: true, pairing: j };
  } catch (e) {
    return { ok: false, why: `Explorers could not be reached (${(e as Error).message}).` };
  }
}

/** One poll: ready with the token, still waiting, or over. */
export async function pollPairing(deviceCode: string, get: Fetch = fetch): Promise<{ status: "ready"; connected: Connected } | { status: "pending" | "slow_down" | "expired" | "failed"; why?: string }> {
  try {
    const r = await get(`${EXPLORERS_ORIGIN}/api/device/poll`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ device_code: deviceCode }) });
    const j = (await r.json().catch(() => ({}))) as { status?: string; token?: string; handle?: string | null };
    if (j.status === "ready" && typeof j.token === "string") return { status: "ready", connected: { token: j.token, handle: j.handle ?? null } };
    if (j.status === "pending" || j.status === "slow_down" || j.status === "expired") return { status: j.status };
    return { status: "failed", why: `Explorers answered ${r.status}.` };
  } catch (e) {
    return { status: "failed", why: (e as Error).message };
  }
}

/**
 * The whole pairing, start to token: shows the code through `onCode`, polls at the store's pace, keeps the connection
 * on this device when approved. One loop for every sheet that connects (Publish, Report); `wanted` stops it early.
 */
export async function pairDevice(o: { onCode: (p: Pairing) => void; wanted?: () => boolean; version?: string; get?: Fetch; sleep?: (ms: number) => Promise<void>; now?: () => number; store?: Pick<Storage, "setItem" | "removeItem"> | null }): Promise<{ ok: true; connected: Connected } | { ok: false; why: string }> {
  const get = o.get ?? fetch;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const st = await startPairing(get, o.version);
  if (!st.ok) return st;
  o.onCode(st.pairing);
  const until = now() + st.pairing.expires_in * 1000;
  let wait = Math.max(1, st.pairing.interval) * 1000;
  while ((o.wanted?.() ?? true) && now() < until) {
    await sleep(wait);
    const p = await pollPairing(st.pairing.device_code, get);
    if (p.status === "ready") {
      keepConnection(p.connected, o.store === undefined ? (globalThis.localStorage ?? null) : o.store);
      return { ok: true, connected: p.connected };
    }
    if (p.status === "slow_down") wait += 1000;
    if (p.status === "expired" || p.status === "failed") break;
  }
  return { ok: false, why: "The code was not approved in time: connect again" };
}

/** The device's connection, if any (a browser preference). */
export function connection(store: Pick<Storage, "getItem"> | null = globalThis.localStorage ?? null): Connected | null {
  try {
    const v = JSON.parse(store?.getItem(TOKEN_KEY) ?? "null") as Connected | null;
    return v && typeof v.token === "string" ? v : null;
  } catch {
    return null;
  }
}
export function keepConnection(c: Connected | null, store: Pick<Storage, "setItem" | "removeItem"> | null = globalThis.localStorage ?? null): void {
  if (!store) return;
  if (c) store.setItem(TOKEN_KEY, JSON.stringify(c));
  else store.removeItem(TOKEN_KEY);
}

/** The built-on list of every pack a plan copies from that is not the user's own (PS6): read from their `about.built_on`. */
export function builtOnOf(pack: unknown): BuiltOn[] {
  return builtOnList(isObj(pack) && isObj(pack.about) ? pack.about.built_on : undefined);
}

/** The headline figures of stated designs a pack carries, as published (`about.figures`): what the record states. */
export function statedFigures(pack: unknown): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  const designs = isObj(pack) && isObj(pack.provides) && isObj(pack.provides.other) && Array.isArray(pack.provides.other.designs) ? pack.provides.other.designs : [];
  for (const d of designs) {
    if (!isObj(d) || typeof d.id !== "string" || !isObj(d.made) || !isObj(d.made.stated)) continue;
    const s = d.made.stated;
    const f: Record<string, number> = {};
    for (const k of ["wet_t", "dry_t", "accel_g", "exhaust_km_s", "crew", "cargo_t"]) if (typeof s[k] === "number" && Number.isFinite(s[k])) f[k] = s[k] as number;
    if (Object.keys(f).length) out[`designs/${d.id}`] = f;
  }
  return out;
}

// One home (PS3, design section 5): once a thing is published it stays in the pack it first went out in. The campaign
// keeps, for each of its things that went out, the pack and version it went out in and the id it went out as, so the
// next push of that thing grows the same pack by a version, never a second pack under another name.
export interface PushHome {
  /** The thing as the campaign knows it (`designs/wayfarer`). */
  thing: string;
  /** The pack it went out in, and that pack's version then. */
  pack: string;
  version: string;
  /** The id it went out as (`alex.wayfarer`). */
  as: string;
  /** When it was released (ISO). */
  at: string;
}

/** The next version for a pack that grows: a minor step (things were added or changed; never a major by default). */
export function nextVersion(v: string): string {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  return m ? `${m[1]}.${Number(m[2]) + 1}.0` : "0.1.0";
}

/** The home the picked things share, if they have one: every picked thing that has a home names the same pack. */
export function homeOfPick(homes: readonly PushHome[], pick: readonly string[]): { pack: string; version: string } | null {
  const found = pick.map((t) => homes.filter((h) => h.thing === t).sort((a, b) => (a.at < b.at ? 1 : -1))[0]).filter((h): h is PushHome => !!h);
  if (!found.length) return null;
  const packs = new Set(found.map((h) => h.pack));
  if (packs.size !== 1) return null;
  const newest = found.sort((a, b) => (a.version < b.version ? 1 : -1))[0]!;
  return { pack: newest.pack, version: newest.version };
}

/** The homes after a release: each of the campaign's own things that went (picked or came along) now lives in that pack. */
export function homesAfter(homes: readonly PushHome[], plan: PushPlan, renamed: Readonly<Record<string, string>>, pack: string, version: string, at: string): PushHome[] {
  const out = [...homes];
  const own = [...plan.goes, ...plan.comes].filter((g) => g.pack === CAMPAIGN_DESIGNS || g.pack.startsWith("local.") || g.pack.startsWith("campaign."));
  for (const g of own) {
    const slash = g.thing.lastIndexOf("/");
    const id = g.thing.slice(slash + 1);
    const as = renamed[id] ?? id;
    const i = out.findIndex((h) => h.thing === g.thing);
    const h = { thing: g.thing, pack, version, as, at };
    if (i >= 0) out[i] = h;
    else out.push(h);
  }
  return out;
}

// Credit on copies (PS6, design section 6): a thing copied from someone else's work carries that work in `built_on`.
// A design opened from a pack's ship and kept says so in `made.build.from` (the catalogue ship it was opened from) or
// `made.of`; when that ship lives in a pack that is not the app's own and not the maker's, the pack is credited.
/** The packs a made pack's designs were copied from, as built-on entries, given the open packs and their places. */
export function copiedFrom(made: unknown, packs: readonly { pack: PackDoc; place: PushPlace }[]): BuiltOn[] {
  const designs = isObj(made) && isObj(made.provides) && isObj(made.provides.other) && Array.isArray(made.provides.other.designs) ? made.provides.other.designs : [];
  const from = new Set<string>();
  for (const d of designs) {
    if (!isObj(d) || !isObj(d.made)) continue;
    if (typeof d.made.of === "string") from.add(d.made.of);
    if (isObj(d.made.build) && typeof d.made.build.from === "string") from.add(d.made.build.from);
  }
  let out: BuiltOn[] = [];
  for (const id of from) {
    const holder = packs.find((p) => p.place !== "app" && p.place !== "mine" && holds(p.pack, id));
    if (!holder) continue;
    const doc = holder.pack as unknown as Record<string, unknown>;
    const about = isObj(doc.about) ? doc.about : {};
    const maker = isObj(about.maker) && typeof about.maker.name === "string" ? about.maker.name : typeof about.maker === "string" ? about.maker : undefined;
    out = builtOnFor({ pack: holder.pack.id, version: String(doc.version ?? "0.0.0"), ...(maker ? { maker } : {}), ...(typeof doc.licence === "string" ? { licence: doc.licence } : {}), built_on: builtOnOf(doc) }, out);
  }
  return out;
}

/** Whether a pack holds a thing of this id in any family (ships, designs, examples, parts...). */
function holds(pack: unknown, id: string): boolean {
  const other = isObj(pack) && isObj(pack.provides) && isObj(pack.provides.other) ? pack.provides.other : {};
  const seen = (v: unknown, depth: number): boolean => {
    if (depth > 3) return false;
    if (Array.isArray(v)) return v.some((x) => (isObj(x) && x.id === id) || seen(x, depth + 1));
    if (isObj(v)) return Object.entries(v).some(([k, x]) => k === id || seen(x, depth + 1));
    return false;
  };
  return seen(other, 0);
}
