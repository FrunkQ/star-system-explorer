// The session: the one door from any interface to the kernel. Views and
// shells receive a ViewSession and never see the kernel client behind it.
// Only this file and host-browser.ts may import the kernel client (checked by
// tests/ui/boundary.test.ts).
import { fuelRequest, type FuelAnswer, type FuelLoads, type FuelTrip } from "./fuelling.ts";
import type { Belt, CometsNear } from "./small-bodies.ts";
import type { OrbitPlaced } from "./orbits.ts";
import { systemKnown } from "./player-system.ts";
import { cavesForPlayers } from "./record-caves.ts";
import { shipsFrom } from "./ships.ts";
/** One orbital stability check (kernel `orbit_stability`): level 0 lasts, 1 watch, 2 will not last, 3 the orbits cross. */
export interface StabilityCheck {
  check: string;
  block?: string;
  around?: string;
  bodies: string[];
  level: number;
  says: string;
  /** The block's results in SI (`limit`, metres, for the widest lasting orbit). */
  results?: Record<string, number>;
}

/** A pack's calendar as the kernel serves it (`provides.other.calendar`). */
/** Where and how a sky is asked for (`sky_from_here`, `sky_glow`): a system address or a galactic position in pc (neither: the Sun's place). */
export interface SkyAsk {
  observer?: string;
  position_pc?: [number, number, number];
  t_myr?: number;
  limit_mag?: number;
  band?: string;
  bands?: string[];
}

/** One ask of the kernel `weather` op (presentation reads; nothing is recorded). */
export interface WeatherAsk {
  /** A what-if to read the world on (ED17); left out, the campaign. */
  branch?: string;
  /** `from_here`: what light is like at every level of a giant's air, for going down into it. `place`: the weather card for a spot (place-weather.ts). */
  want: "climate" | "systems" | "field" | "report" | "glint" | "column" | "sound" | "from_here" | "place";
  world?: string;
  system?: string;
  body?: string;
  at_s?: number;
  day?: number;
  /** [face 0-5, level, x, y] on the surface atlas. */
  tile?: [number, number, number, number];
  /** Cells across the tile, 1 to 64. */
  n?: number;
  lat?: number;
  lon?: number;
  /** `place`: the ground pressed on, its height above the datum and whether it is under the sea. */
  height_m?: number;
  sea?: boolean;
  /** `place`: ice covers it; below the datum of a world with a sea, that sea is frozen over. */
  ice?: boolean;
  /** A world given as conditions alone (a lab giant), in place of `system` and `body`. */
  conditions?: Json;
}

export interface PackCalendar {
  name: string;
  epoch_s: number;
  epoch_year?: number;
  day_s: number;
  year_days: number;
  months?: { name: string; days: number }[];
  /** Long years (a day added to `leap_month`, counted from 0), as the kernel's calendar gives them. */
  leap?: { every: number; except_every?: number; but_every?: number };
  leap_month?: number;
  /** A calendar that counts a number, not days (a stardate): `units_per_year` units a year, written to `digits` places by `{value}`. */
  ratio?: { units_per_year: number; digits?: number };
  format: string;
}

/** The calendar the screens show, and where it comes from: the campaign's own list (`set_calendars`), else a pack's. */
export interface CalendarRead {
  ok: true;
  calendar?: PackCalendar;
  /** "campaign" when it is the campaign's own; then `calendars` is its whole list and `shown` the one shown. */
  source?: "campaign";
  calendars?: PackCalendar[];
  shown?: string;
}
import { parseLane, type KernelClient, type LaneArray } from "../../kernel-client/src/index.ts";
import { readNearby } from "./galaxies-nearby.ts";
import { skyStore } from "./sky-store.ts";
import { COMMON_NAME, GALAXY_KINDS, isGalaxy } from "./galaxy-names.ts";
import { NodeStore, nodeKey } from "./node-store.ts";
import { WantLoader } from "./want-list.ts";
import { needsOf, readsOnly, touchesOf, ALL_SCOPES, type Answer, type Ask, type Scope } from "../../contracts/src/index.ts";
import { mayNot } from "./access.ts";
import { ROUTE, ordersOf } from "./orders.ts";
import { decodeExact, encodeRequest, type Json } from "./json.ts";
import { crossesFlightDoor, flightIntentOut, flightReplyIn, flightRequestOut, PRESENT_S } from "./present.ts";
import { carriedOp, checkIntent, factOfSceneField, intentSeconds, secondsNotAfter, secondsToYears, stackFor, yearsToSeconds, type Intent } from "./intent.ts";
import { doorFor, type WriteOp } from "./writes.ts";
import { packExport, unpackExport } from "./chronicle-pack.ts";
import { audienceOf, type Decision, type Seat } from "./seat.ts";
import { kindDims, providerOf, type FlowDoc, type PackDoc } from "./physics.ts";
import type { PlayerScene } from "./player-scene.ts";
import type { WorldStackRead } from "./world.ts";
import { unpackTile, type SurfaceTile } from "./globe.ts";
import { groundHeldBy, trimGround } from "./picture-memory.ts";
import { unpackLiving } from "./living.ts";
import type { LifeView } from "./life.ts";
import type { Adopted, FormationRan, FormationRequest, ListedSystem, SystemResolved, V3Imported } from "./make.ts";
import { readStarEngines } from "./star-engines.ts";
import { shedAsks, shedShell, type LookedAhead, type SystemSpec } from "./fate.ts";
import type { ShedShell } from "./scene.ts";
import { SKY_BLUE, SKY_EYE } from "./sky-store.ts";

export type IntentResult =
  /** For a stack change the kernel chronicles a `stack.adopt` event; `view` is the data view a scan_toggle left in force. */
  | { status: "applied"; event_id: string; state_hash: string; affected: string[]; view?: string | null; reply?: Record<string, Json> }
  | { status: "pending"; intent: Intent }
  | { status: "refused"; reason: string }
  | { status: "error"; code: string; message: string };

export interface HistoryEvent {
  id: string;
  kind: string;
  at_yr: number;
  evidence: string;
  subject: string[];
  /** The facts it set or unset at the asked address (only when asked): a value too large to send is marked `large`. */
  changes?: { field: string; value: unknown; unset?: boolean; large?: boolean }[];
}

/** One input to a derivation, as the kernel takes it (H5.2 quantities with units). */
export interface InputValue {
  value: number;
  unit?: string;
  source?: "catalogued" | "resolved" | "derived" | "authored" | "authored-impossible" | "assumed";
}

/** What to derive: a flow and its inputs. Also the address of a "why?". */
export interface DeriveRef {
  flow: string;
  inputs: Record<string, InputValue>;
  /** RB7: the world a flow that reads a climate is asked for. */
  world?: NonNullable<Ask<"derive">["world"]>;
  /** The date `world` is read at, universe seconds; left out, the campaign's now. */
  at_s?: bigint;
  /** CT1: the start point this run is made for (the flow must declare it); left out, it runs because somebody asked. */
  start?: string;
  /** CT1: the address of the thing it runs for, so the flow editor can say when it last ran. */
  thing?: string;
  /** CT1: with `start`, what is known of the thing by fact name, for the flow's own condition. */
  facts?: NonNullable<Ask<"derive">["facts"]>;
}

/** The kernel's `derive` for a ref: a "why?" is one too, and carries more than the op takes. */
const deriveAsk = (r: DeriveRef) => ({ op: "derive" as const, flow: r.flow, inputs: r.inputs, ...(r.world ? { world: r.world } : {}), ...(r.at_s === undefined ? {} : { at_s: r.at_s }), ...(r.start ? { start: r.start } : {}), ...(r.thing ? { thing: r.thing } : {}), ...(r.facts ? { facts: r.facts } : {}) });

/** CT1: the start points in words, and where each flow starts (kernel `flow_starts`). */
export type FlowStartsRead = Extract<Answer<"flow_starts">, { type: "flow_starts" }>;

export interface Derived {
  /** SI value. */
  value: number;
  dim: string;
  validity: string;
  fictional: boolean;
  publisher: string;
}

/** The kernel's explanation bundle (H6.5), as shown by a "why?". */
export interface Explanation {
  /** A value that is not a number (a flag, a choice), where the thing explained is one. */
  shown?: Json;
  subject: string;
  value: { value: number; dim: number[] };
  formula_display: string;
  lenses: { curious?: string; science?: string; engine?: string };
  inputs: { port: string; quantity: string; source: string; value: { value: number; dim: number[] }; explanation_ref: string | null }[];
  params: Record<string, number>;
  /** Text, or text with an optional DOI or URL (see reference.ts). */
  references: import("./reference.ts").ReferenceIn[];
  validity: string;
  out_of_range: string[];
  publisher: Record<string, string>;
  fictional: boolean;
}

export interface DeviceEdge {
  tier: string;
  unitsPerSecond: number;
}

/** What a view or shell may do. Nothing here can reach the kernel another way. */
/** One atom as the kernel describes it (op `atoms`). */
/** What `figures` answers: the figures met, or with nothing asked the families they come in. */
export interface FiguresRead {
  total: number;
  rows: import("../../contracts/src/generated/FigureRow.ts").FigureRow[];
  groups: import("../../contracts/src/generated/FigureGroup.ts").FigureGroup[];
}

export interface AtomInfo {
  id: string;
  version: string;
  cost_class: string;
  inputs: { name: string; kind: string; dim: string; valid: [number, number] | null; /** A code block's port in words, with units (RB4). */ says?: string }[];
  outputs: { name: string; kind: string; dim: string; valid: [number, number] | null; /** A code block's port in words, with units (RB4). */ says?: string }[];
  params: { name: string; default: number; range: [number, number] | null; dim: string; description: string }[];
  references: { text: string; doi?: string; url?: string }[];
  explain: { curious?: string; science?: string; formula?: string };
  /** A code block (CB2): its working is kernel code, read-only here; a PR or a fork changes it. */
  code?: boolean;
  /** Why a code block is locked, in the kernel's words (RB4). */
  note?: string;
  /** Logic, engine or code; absent for a physics block on numbers. */
  class?: "logic" | "engine" | "code";
}

/** RW16a: what the small-body designer pins (kernel `make_small_body`); everything left out the field decides. */
export interface SmallDesign {
  kind: "asteroid" | "comet-nucleus" | "contact-binary" | "binary-pair";
  diameter_km?: number;
  mass_kg?: number;
  a_au: number;
  e?: number;
  pair?: "single" | "contact" | "separated";
  /** Mass shares of metal, rock, carbon and ice. */
  makeup?: [number, number, number, number];
  structure?: "rubble-pile" | "monolith" | "relaxed";
  spin_hours?: number;
  battered?: number;
  size_ratio?: number;
}

/** What a `read_ground_character` asks for: tiles by key (at most 16) and, optionally, the landforms round a site. */
export interface GroundCharacterAsk {
  /** A what-if to read the world on (ED17); left out, the campaign. */
  branch?: string;
  system: string;
  body: string;
  tiles: readonly { face: number; level: number; x: number; y: number }[];
  site?: { lat_deg: number; lon_deg: number; radius_m?: number; min_size_m?: number };
}

/** The read's answer (crates/sse-kernel/src/ground.rs): packed tiles and, when a site was asked, its landform placement. */
export interface GroundCharacterRead {
  floor_m: number;
  airless: boolean;
  /** The seed of everything placed on this world by its cell (rocks, beds, landforms): the renderer draws from the same one. */
  place_seed: number;
  /** Each channel base64 text, or on the binary lane (OT2) its typed array. */
  tiles: { key: { face: number; level: number; x: number; y: number }; samples: number; spacing_m: number; packed: Record<string, string | LaneArray> }[];
  landforms?: { floor_m: number; landforms: { row: string; shape: string; lat_deg: number; lon_deg: number; size_m: number; height_m: number; facing_rad: number }[]; counts: Record<string, number>; stamped?: { row: string; shape: string; lat_deg: number; lon_deg: number; size_m: number; height_m: number; facing_rad: number }[] };
  /** GU3c: the rivers crossing the site window, each a downstream line of vertices (crates/sse-surface/src/rivers.rs). */
  rivers?: { id: number; joins?: number; state: string; style: string; liquid?: string; dry_for_myr?: number; slope: number; vertices: { lat_deg: number; lon_deg: number; z_m: number; bank_m: number; width_m: number; depth_m: number; channel_width_m: number; channel_depth_m: number; speed_m_s: number; heading_rad: number; discharge_m3_s: number; channel_discharge_m3_s: number; bed_grain_m: number; bed_moving: boolean }[] }[];
}

/** A kernel's identity (launch review 3.1): what made a save, a room or a postcard. */
export interface KernelIdentity {
  /** The crate version (0.1.0 on every build: not an identity, kept for packs' kernel ranges). */
  version: string;
  /** The build id: the SHA-256 of the kernel's wasm bytes, or the crate version where no host stamped one. */
  build: string;
  /** The generator epoch, which universe a seed makes; null from a kernel older than epochs. */
  epoch: number | null;
}

export interface ViewSession {
  readonly seat: Readonly<Seat>;
  readonly universe: Readonly<{ id: string; seed: string; root: string }>;
  /**
   * KR2c, the door's stamp: what the universe was when an answer was read (the pack stack and the door's era, moved by
   * every request that may write). A screen keeps a kernel answer under the stamp it was read at and asks again when the
   * stamp moves; it never invents an invalidation rule of its own (drive API design 4.1).
   */
  stamp?(scope?: Scope): string;
  /**
   * Called after each request that may write has finished, with the new stamp and the scopes it touched (the op table's
   * `touches`). With `scopes`, only when the write touched one of them. Returns a function that stops watching.
   */
  watch?(listener: (stamp: string, touched: readonly Scope[]) => void, scopes?: readonly Scope[]): () => void;
  /** How many asks are queued or running at the door now (drive API `settled`), background reads not counted. */
  readonly asking?: number;
  /** How many background reads (world pictures ahead of need, the sky behind everything) are queued or running. */
  readonly behind?: number;
  /**
   * Resolves once every ask queued before this call has its answer (background reads not counted). Unlike `asking`
   * reaching nought, this ends while a running clock keeps asking: the door's `settled` waits on it (DR3c).
   */
  drained?(): Promise<void>;
  /** Called whenever `asking` changes. Returns a function that stops watching. */
  watchAsking?(listener: (asking: number) => void): () => void;
  /**
   * Called with the universe's state hash as the kernel returned it with each change applied through this session, the
   * moment the change lands. A screen that shows the state hash takes it from here rather than asking again: a fresh ask
   * waits its turn behind queued reads, and an Undo that puts back an earlier state shows that state's hash at once.
   * Returns a function that stops watching.
   */
  watchHash?(listener: (stateHash: string) => void): () => void;
  send(intent: Intent): Promise<IntentResult>;
  /** The events at an address, oldest first; with `changes`, each event's fact changes at exactly that address. */
  history(address: string, opts?: { changes?: boolean }): Promise<HistoryEvent[]>;
  stateHash(at_yr?: number): Promise<string>;
  /**
   * What-if branches (U4, H6.3): a branch of the chronicle the GM edits
   * without touching the main line. GM seat only; players never see one.
   */
  openBranch(label: string): Promise<{ ok: true; branch: string } | { ok: false; message: string }>;
  /** Apply a set_value on a branch only. The main chronicle and its state hash do not move. */
  branchSend(branch: string, intent: Intent): Promise<IntentResult>;
  branchStateHash(branch: string, at_yr?: number): Promise<string>;
  /**
   * One world's result from a system read, by its key in the surface record (`locked`, `core.dynamo_now`), on the
   * main line or a what-if branch: what `resolvedSystem` gives there as a number (a yes or no as 1 or 0), null where
   * the record has none. The kernel works out only what the key needs (GM only).
   */
  bodyResult(system: string, body: string, key: string, branch?: string): Promise<number | null>;
  /** Drop a branch and everything on it. */
  discardBranch(branch: string): Promise<boolean>;
  /** Read a V3 save into facts and a difference report; writes nothing (GM only). */
  importV3(save: string, opts?: { universe_id?: string; reconstruct?: number }): Promise<{ ok: true; result: V3Imported } | { ok: false; code: string; message: string }>;
  /** One system through the formation pipeline; writes nothing (GM only). */
  runFormation(req: FormationRequest): Promise<{ ok: true; result: FormationRan } | { ok: false; code: string; message: string }>;
  /** Age a system forward on a branch (T2); GM only. */
  lookAhead(system: SystemSpec, target_myr: number, also_s?: readonly number[]): Promise<{ ok: true; result: LookedAhead } | { ok: false; code: string; message: string }>;
  /** Keep a look-ahead as history, optionally moving the system's "now"; GM only. */
  commitLookAhead(branch: string, move_now_myr?: number, write_back?: boolean): Promise<{ ok: true; event_id: string; state_hash: string; aged_event?: string; aged_at_myr?: number } | { ok: false; code: string; message: string }>;
  /** Write an imported save or a formation run into the open universe as history (GM only). */
  adopt(source: { import_v3: string } | { formation: FormationRequest }, occurred_at_s?: number): Promise<{ ok: true; result: Adopted } | { ok: false; code: string; message: string }>;
  /** A body's world stack (P4) with the kernel's ladder and physics notes, by body address or fixture name. */
  readWorldStack(by: { body?: string; stack?: unknown; branch?: string }): Promise<{ ok: true; result: WorldStackRead } | { ok: false; code: string; message: string }>;
  /** A world's six level-0 surface tiles (S1, at the GM's disclosure), through resolved_system. Heavy: about 8 MB and a second or more. With `branch`, the world as that what-if holds it (a class sample's). */
  surfaceTiles(system: string, body: string, branch?: string, season?: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: Json[]; regime?: string; record?: Json; kind?: string } | { ok: false; code: string; message: string }>;
  /** A world's level-0 ground, coarse: a quick first picture while the full read runs (Session.coarseGround). */
  coarseGround?(system: string, body: string, samples?: number, branch?: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: Json[]; regime?: string; record?: Json; kind?: string } | { ok: false; code: string; message: string }>;
  /**
   * KR2c: the key of what a world's picture is drawn from (the kernel's `kept.picture` on the system read): the same key,
   * the same picture, whatever else in the universe changed. Undefined where the kernel gives none.
   */
  pictureKey?(system: string, body: string, branch?: string): Promise<string | undefined>;
  /** VE1: a world's volcanoes at a date. */
  readEruptions?(system: string, body: string, at_s?: number): Promise<{ ok: true; read: Exclude<Answer<"read_eruptions">, { type: "error" }> } | { ok: false; code: string; message: string }>;
  /**
   * Run `f`, a few asks a person is waiting on (a held value's answer while dragging), ahead of every ask already
   * queued: the kernel finishes the one it is on, then takes these before anything else, and holds back other asks
   * between them until `f` is done. Asks made inside keep their own order. The kernel worker is one queue, so without
   * this an interactive answer waited behind every background read queued before it. Only the asks `f` makes through
   * the session it is handed go first (and those it makes before its first await): another caller's asks made while
   * `f` runs keep their own lane and order.
   */
  urgently?<T>(f: (session: ViewSession) => Promise<T>): Promise<T>;
  /**
   * How far a world's level-0 ground read has got (background pictures): `waiting` while it is queued behind other
   * reads, `half` once the first three faces are in; undefined when no read of it is under way (kept, or never asked).
   * Optional: a session that cannot say leaves it out, and the picture shows "Drawing" without steps.
   */
  groundStage?(system: string, body: string): "waiting" | "half" | undefined;
  /** Keep at least this many worlds' level-0 ground (the background pictures' count, by device; never below GROUND_KEEP). Optional. */
  keepGround?(worlds: number): void;
  /** A catalogued Solar System body's six level-0 tiles by its base-sol id (`mars`, `moon`, ...), with no campaign: for the size comparison and other reference views. Any seat may read it: these are public facts. */
  referenceTiles(body: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: Json[]; regime?: string } | { ok: false; code: string; message: string }>;
  /** Tiles of a world at any level (S1, through resolved_system; at most 24 a call), with the kernel's refusals; GM only. The ground round a landing site (SL1). */
  surfaceTilesAt(system: string, body: string, keys: readonly { face: number; level: number; x: number; y: number }[], branch?: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: { face: number; level: number; x: number; y: number; why: string }[] } | { ok: false; code: string; message: string }>;
  /** A world's landmarks (SL1): its named landscape from a quick survey (`survey_surface`'s register, the same world the globe shows); GM only. */
  surfaceLandmarks(system: string, body: string, limit?: number, branch?: string): Promise<{ ok: true; landmarks: import("./landing.ts").Landmark[]; total: number } | { ok: false; code: string; message: string }>;
  /**
   * Read which worlds of a system this seat's audience knows the face of, and let the seat draw them (their tiles from
   * orbit, not their ground from a landing). Asked again when what it knows changes. The game master's needs no asking.
   */
  openFaces?(system: string): Promise<string[]>;
  /**
   * Let this seat read one world's ground while the table watches its landing (the landing run-through): its tiles
   * and a descent planned to a site, on this seat's own kernel, for that body only. Null ends it. A GM needs none.
   */
  grantLanding?(g: { system: string; body: string } | null): void;
  /** A players' seat may read the upper levels (the web, the galaxies nearby, our galaxy) while it plays a travelogue the GM sent (TL5; Alex 14 Dec 2026). */
  grantJourney?(on: boolean): void;
  /** A descent planned to any site (SL1, kernel `plan_descent` on the quick survey): the site judged, a lander flown down; GM only. */
  /** A rocket flown up from a site, from its own numbers (LP1). */
  planAscent(ask: import("./launching.ts").AscentAsk): Promise<{ ok: true; plan: import("./launching.ts").AscentPlan } | { ok: false; code: string; message: string }>;
  /** How anything floats in the liquid at a place, and how the waves going by carry it (FL1, kernel `float_craft`); as `planAscent`, who may land there may ask. */
  floatCraft(ask: import("./floating.ts").FloatAsk): Promise<{ ok: true; plan: import("./floating.ts").FloatPlan } | { ok: false; code: string; message: string }>;
  planDescent(ask: { system: string; body: string; lat_deg: number; lon_deg: number; lander: string | Record<string, unknown>; deck?: import("./landing.ts").LandingDeck; rough?: import("./landing.ts").RoughAir[]; blast?: import("./landing.ts").LandingBlast; branch?: string }): Promise<{ ok: true; plan: import("./landing.ts").DescentPlan } | { ok: false; code: string; message: string }>;
  /** A launch or a landing flown at a range of fuel loads (FU1, kernel `plan_ascent` and `plan_descent` with `loads`); GM only. */
  fuelLoads?: NonNullable<import("./fuelling.ts").FuelReader["fuelLoads"]>;
  /** A hop from one place on a world to another, or how far the craft could go when no place is given (HP1, kernel `plan_hop`); GM only. */
  planHop?(ask: import("./hop.ts").HopAsk): Promise<{ ok: true; plan: import("./hop.ts").HopPlan } | { ok: false; code: string; message: string }>;
  /** The lava tube passages within `radius_km` of a site (S14a, kernel `survey_caves` on the quick survey): their fallen-roof openings are cut into the ground (renderer cave-mouths.ts). */
  surveyCaves(ask: { system: string; body: string; lat_deg: number; lon_deg: number; radius_km?: number; branch?: string }): Promise<{ ok: true; caves: Json } | { ok: false; code: string; message: string }>;
  /** GU3's ground character below the fact floor: packed per-sample tiles (at most 16) and the landforms placed round a site. */
  groundCharacter(ask: GroundCharacterAsk): Promise<{ ok: true; ground: GroundCharacterRead } | { ok: false; code: string; message: string }>;
  /** The caves a world is known for (its deepest), found by searching the whole world once: seconds the first time, so ask behind the picture. Places are measured from `lat_deg`, `lon_deg` when given. A player who may land there gets only those that reach within 5 km of the site, and no words about them. */
  recordCaves(ask: { system: string; body: string; lat_deg?: number; lon_deg?: number; branch?: string }): Promise<{ ok: true; caves: import("./record-caves.ts").RecordCave[] } | { ok: false; code: string; message: string }>;
  /** VG2's living cover: what grows on a world's own ground, tile by tile, and what its plants look like. */
  livingCover(ask: import("./living.ts").LivingCoverAsk): Promise<{ ok: true; living: import("./living.ts").LivingRead } | { ok: false; code: string; message: string }>;
  /** A world's one climate (W7a), from a quick survey (kernel `survey_surface`, about half a second, cached by the kernel); GM only. */
  /**
   * A world's climate from its quick survey; with `places`, also its register's places for the planet map (the
   * remarkable first, the climate's extremes among them, at most `places` of them), and with `under`, the climate as
   * it is at that date of its star's life (`faceUnder`), on the same ground.
   */
  surveyClimate(system: string, body: string, opts?: { places?: number; under?: import("./living.ts").DateUnder; branch?: string }): Promise<{ ok: true; climate: import("./climate.ts").ClimateSummary; places?: import("./landing.ts").Landmark[]; ores?: import("./resources.ts").OrePlace[] } | { ok: false; code: string; message: string }>;
  /** A world's heat books over its life (track HF's screen): the quick survey's envelope with its core history, the same numbers that drive the world, and the climate's sunlight books (HV2b); GM only. */
  surveyHeat(system: string, body: string, branch?: string): Promise<{ ok: true; envelope: import("./heat-flow.ts").HeatEnvelope; sunlight: import("./heat-flow.ts").Sunlight | null } | { ok: false; code: string; message: string }>;
  /** The open universe as a document to keep (U10, kernel `export_chronicle`); GM only. */
  exportChronicle(): Promise<{ ok: true; export: Json } | { ok: false; code: string; message: string }>;
  /** Replace the open universe with a kept one (U10, kernel `import_chronicle`). */
  importChronicle(doc: Json): Promise<{ ok: true; state_hash: string; events: number; stack_matches: boolean; made_build?: string; made_epoch?: number } | { ok: false; code: string; message: string }>;
  /** One world's life (U7, kernel `life_view`): a body of any system on the chart (L3, with `held`: what was held at today's value), or one of the example fixtures. GM only. */
  /** A world's life; with `dials`, a read-only what-if under other dial values (the kernel changes nothing). */
  lifeView(by: { body?: string; fixture?: string; dials?: Record<string, number>; branch?: string }): Promise<{ ok: true; source: string; view: LifeView; held?: string[] } | { ok: false; code: string; message: string }>;
  /** Bodies on their orbits at given times (kernel `orbits_at`, U11 part 2): relative to each host, up to 64 times. `bodies` places a scene the kernel does not hold; `also` adds bodies nobody has kept to those it does. */
  orbitsAt(system: string, at_s: readonly bigint[], bodies?: { address: string; facts: Record<string, number | string | bigint> }[], also?: { address: string; facts: Record<string, number | string | bigint> }[]): Promise<{ ok: true; bodies: OrbitPlaced[] } | { ok: false; code: string; message: string }>;
  /**
   * K1, the sweep (ED2): one field of a body run over a range on a what-if branch the kernel throws away, step by step
   * (`start_job` then `step_job`); per step the value, the asked results and the stability verdict, and where the
   * verdict or class changes, the tipping point narrowed. Nothing is written. GM only.
   */
  /** K2: what the science expects for each set field if it were left out (GM only); nothing moves. */
  expects?(system: string, address: string, fields: string[], at_s?: bigint): Promise<{ ok: true; fields: { field: string; set: Json | null; expects: Json | null; from?: string; why?: string }[] } | { ok: false; code: string; message: string }>;
  sweep?(ask: import("./sweep.ts").SweepAsk, onprogress?: (done: number, total: number) => void): Promise<{ ok: true; result: import("./sweep.ts").Swept } | { ok: false; code: string; message: string }>;
  /**
   * Whether the orbits at or under a system last (kernel `orbit_stability`, ST1): the worst verdict, and every check
   * with its block, its numbers and what it says. `bodies` lays facts over the kernel's (a held value not yet written).
   */
  orbitStability(system: string, opts?: { bodies?: { address: string; facts: Record<string, number | string> }[]; at_s?: bigint }): Promise<{ ok: true; verdict: string; checks: StabilityCheck[] } | { ok: false; code: string; message: string }>;
  /** The campaign's now kept in the universe (kernel `campaign_now`); absent if never set. */
  campaignNow(): Promise<{ ok: true; at_s: bigint; set: boolean } | { ok: false; code: string; message: string }>;
  /** Move the campaign's now (kernel `set_campaign_now`); GM only. */
  setCampaignNow(at_s: bigint): Promise<{ ok: true; state_hash: string } | { ok: false; code: string; message: string }>;
  /** Enter a pack's star system sheet, or bring one entered before up to date (kernel `enter_sheet`); without `apply` it only counts. GM only. */
  enterSheet(ask: { system: string; title: string; pack: string; id: string; sheet?: import("./sol.ts").SolSheet; evidence?: "catalogued" | "authored"; apply?: boolean }): Promise<{ ok: true; entered: import("./sol.ts").SheetEntered } | { ok: false; code: string; message: string }>;
  /** The calendar shown (kernel `calendar`): the campaign's own, else the top pack's, if any. */
  calendar(): Promise<CalendarRead | { ok: false; code: string; message: string }>;
  /** Write the campaign's own calendars and the one shown (kernel `set_calendars`); an empty list clears them. GM only. */
  setCalendars?(calendars: PackCalendar[], shown?: string): Promise<CalendarRead | { ok: false; code: string; message: string }>;
  /** How a system in the open universe was made (kernel `formation_record`, F10): a grown system's run, re-run from its kept request. GM only. */
  formationRecord?(system: string): Promise<{ ok: true; result: import("./formation-record.ts").FormationRecordRead } | { ok: false; code: string; message: string }>;
  /** Every system in the open universe that has facts (kernel `systems`): adopted ones and authored ones. */
  listSystems(): Promise<{ ok: true; systems: ListedSystem[] } | { ok: false; code: string; message: string }>;
  /** The links between places the record holds (kernel `links_in`, HW1): gates, lanes, routes; the GM sees all. Read only. */
  linksIn?(ask?: { bounds?: string; audience?: string }): Promise<{ ok: true; links: import("./your-systems.ts").RecordLink[] } | { ok: false; code: string; message: string }>;
  /** The lights people placed under a place (kernel `lights_in`, track LT), on or off; the GM sees all. Read only. */
  lightsIn?(ask?: { bounds?: string; audience?: string }): Promise<{ ok: true; lights: import("./placed-lights.ts").PlacedLight[] } | { ok: false; code: string; message: string }>;
  /** What was dug out or filled in on a world by a date, in the order it is laid, as `audience` (absent: the GM) is told of it (kernel `groundworks_on`). Read only. */
  groundworksOn?(ask: { world: string; at_s?: number; audience?: string }): Promise<{ ok: true; works: import("./groundworks.ts").Groundwork[] } | { ok: false; code: string; message: string }>;
  /** Walls across a world's river valleys and the lakes they hold (kernel `read_dams`): of a `wall`, of the shortest one `through` a place, or the best places on the world. Read only. */
  readDams?(ask: { system: string; body: string; at_s?: number; wall?: [number, number][]; crest_m?: number; through?: [number, number]; height_m?: number; freeboard_m?: number; most?: number; near?: [number, number][]; within_m?: number; storm?: import("./groundworks.ts").DamStorm }): Promise<{ ok: true; read: import("./groundworks.ts").DamsRead } | { ok: false; code: string; message: string }>;
  /** Set down, switch, move or take away a light (kernel `set_light`, a deed in the record). GM machine only. */
  setLight?(d: import("./placed-lights.ts").LightDraft): Promise<{ ok: true; light: string } | { ok: false; code: string; message: string }>;
  /** Link two places, or withdraw a link (kernel `set_link`, HW1): one dated record event. GM only. */
  setLink?(ask: { id: string; a: string; b: string; name?: string; kind?: string; one_way?: boolean; withdraw?: boolean }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  /** The galaxy's stars within a reach of a system, each with its velocity against it (kernel `local_stars`, LG1). Read only; GM only. */
  localStars?(ask: { centre?: string; radius_pc?: number; t_myr?: number; systems?: string[]; limit?: number }): Promise<{ ok: true; local: Json } | { ok: false; code: string; message: string }>;
  /** What the engines on a system's star do, with one tried and not written if asked (kernel `star_engines`). Read only; GM only. */
  starEngines?(ask: { system: string; span_s?: number; points?: number; try_form?: Json }): Promise<{ ok: true; read: import("./star-engines.ts").StarEnginesRead } | { ok: false; code: string; message: string }>;
  /** One map layer's holdings under a place (kernel command `holdings` with `inside`, OV3): one answer per place held there. */
  holdingsIn?(ask: { bounds: string; layer: string; audience?: string }): Promise<{ ok: true; holdings: import("./overlay.ts").Holding[] } | { ok: false; code: string; message: string }>;
  /** Candidate courses (V8, kernel `plan_route`, T3): from an inline system any seat may ask about; an adopted `system` is GM only. Writes nothing. */
  planRoute(ask: import("./route.ts").RouteAsk): Promise<{ ok: true; plan: import("./route.ts").RoutePlan } | { ok: false; code: string; message: string }>;
  /** What a ship can do at each of some worlds (kernel `ship_at_world`): aerocapture, entry, landing, take-off, with dangers, margins and rough chances; nothing rolled. An adopted `system` is GM only. Writes nothing. */
  /** V8 flight log: write one entry of a construct's log on the record (GM only). */
  logFlight(ask: { construct: string; at_s: number } & ({ piece: Json } | { event: Json } | { name?: string; about?: string } | { withdraw: string })): Promise<{ ok: true; event_id: string; seeded: string[]; notes: string[] } | { ok: false; code: string; message: string }>;
  /** V8 flight log: a construct's log as written, and with `where_at` and a system, where the craft was then (GM only). */
  flightLog(ask: { construct: string; at_s?: number; where_at?: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; log: Json; entries: Json[]; at?: Json } | { ok: false; code: string; message: string }>;
  shipAtWorld(ask: import("./ship-at-world.ts").ShipAtWorldAsk): Promise<{ ok: true; report: import("./ship-at-world.ts").ShipAtWorldReport } | { ok: false; code: string; message: string }>;
  /** DK2: the doors of a craft or a building that another can go through, as they stand; with `visitor`, how that one goes behind each (`fit` null: not known yet). */
  doorsOf?(ask: { address: string; visitor?: string; at_s: number }): Promise<{ ok: true; doors: import("./ships.ts").DoorThere[] } | { ok: false; code: string; message: string }>;
  /** DK2: ask one door to open or shut, nothing else of the craft moving. By hand it stays as it is left; for a `visitor` it shuts by itself from `through_s`, or with none stays open until that one asks again. `granted: false` says why not. GM only. */
  askDoor?(ask: { address: string; door: string; open: boolean; visitor?: string; through_s?: number; at_s: number }): Promise<{ ok: true; granted: boolean; there_s?: number; why?: string } | { ok: false; code: string; message: string }>;
  /** AT1: `address` held by `on` at the place its berth says (renderer berth.ts), and let go again; both in the flight logs. GM only. */
  attachCraft(ask: { address: string; on: string; place: "front" | "behind" | "inside" | "hull" | "outside"; port?: string; own_port?: string; /** Where the builds meet; none at a structure's dock. */ berth?: NonNullable<NonNullable<import("./ships.ts").ShipNow["held"]>["berth"]> & { come?: { at_m: [number, number, number]; x: [number, number, number]; y: [number, number, number]; clear_m: number; over_s: number } }; heading?: import("./ships.ts").HeadingSaid; ends?: import("./ships.ts").LineEnds; made?: import("./ships.ts").LineMade; system: string; at_s: number }): Promise<{ ok: true; notes: string[] } | { ok: false; code: string; message: string }>;
  /** AT3: which way a free craft points and how fast it turns, from an exact second (kernel `point_construct`). GM only. */
  pointCraft(ask: { address: string; heading?: Pick<import("./ships.ts").HeadingSaid, "of" | "x" | "y">; rpm?: number; from_rpm?: number; axis?: [number, number, number]; over_s?: number; at_s: number }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  /** AT2: a word to the line between a held craft and its carrier (kernel `line_construct`): so much out, or turning so fast, `over_s` seconds on. */
  lineCraft(ask: { address: string; let_out_m?: number; rpm?: number; over_s: number; ends?: import("./ships.ts").LineEnds; made?: import("./ships.ts").LineMade; system: string; at_s: number }): Promise<{ ok: true; figures: import("./ships.ts").PairFigures; notes: string[] } | { ok: false; code: string; message: string }>;
  /** AT3: propellant from one craft to another it is held with (kernel `transfer_propellant`), on the game master's word that a hose was run; `*_held_t` is what a tank never set holds. */
  movePropellant(ask: { from: string; to: string; t: number; from_held_t?: number; to_held_t?: number; at_s: number }): Promise<{ ok: true; from_t: number; to_t: number } | { ok: false; code: string; message: string }>;
  /** DS1: how near a craft's hull is to coming apart; `at_m` is where the middle of each of its parts is (renderer `partMiddles`). GM only. */
  craftLimits(ask: { address: string; at_m: Record<string, import("./ships.ts").V3>; push_m_s2?: number; at_s: number }): Promise<{ ok: true; limits: import("./ships.ts").CraftLimits } | { ok: false; code: string; message: string }>;
  /** DS1: the game master destroys a craft at an exact second: its charges go off (`self_destruct`), or its hull gives way (`hull`). Players see it as it was until `told`. GM only. */
  destroyCraft(ask: { address: string; cause: "self_destruct" | "hull"; at_m: Record<string, import("./ships.ts").V3>; push_m_s2?: number; heading?: Pick<import("./ships.ts").HeadingSaid, "of" | "x" | "y">; told?: boolean; system: string; at_s: number }): Promise<{ ok: true; broken: import("./ships.ts").ShipBroken; notes: string[] } | { ok: false; code: string; message: string }>;
  /** DS1: tell the players of a break, or (`told` left out) take it back: it never happened. GM only. */
  amendBreak(ask: { address: string; told?: boolean; at_s: number }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  detachCraft(ask: { address: string; push_m_s?: number; system: string; at_s: number }): Promise<{ ok: true; notes: string[] } | { ok: false; code: string; message: string }>;
  /** TV1: a planned flight-log piece (a voyage leg) solved into the pieces that place the ship at any second, to write with `logFlight`. Writes nothing. */
  solveFlight?(ask: { piece: Json; accel_g?: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; pieces: Json[]; notes: string[] } | { ok: false; code: string; message: string }>;
  /** TV15: whether a ship can make some stops from where it is (kernel `can_fly`), with the way out where it cannot. Writes nothing. */
  canFly?(ask: { ship: unknown; from: string; stops: { to: string; aim?: "hold" | "dock" | "land" | "fly_past" }[]; cargo_t?: number; depart_s?: number; fixture?: string; nav?: unknown; system?: string; at_s?: number }): Promise<{ ok: true; verdict: Json } | { ok: false; code: string; message: string }>;
  /** TV20: the places of one world for a ship from where it is (kernel `places_for`), each with its verdict. Writes nothing. */
  placesFor?(ask: { ship: unknown; from: string; body: string; known?: { kind: "construct" | "site"; id: string; name: string; r_m?: number }[]; cargo_t?: number; depart_s?: number; fixture?: string; nav?: unknown; system?: string; at_s?: number; dials?: import("./route.ts").FlightDials; window_days?: number }): Promise<{ ok: true; places: Json } | { ok: false; code: string; message: string }>;
  /** TV10: planned legs solved and written to a construct's log as one flight (kernel `commit_flight`, GM only). */
  commitFlight?(ask: { construct: string; legs: Json[]; accel_g?: number; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; flight: Json } | { ok: false; code: string; message: string }>;
  /** TV10: cancel, put back or move a flight (kernel `change_flight`, GM only); `dry_run` writes nothing. */
  changeFlight?(ask: { construct: string; change: "cancel" | "put_back" | "move"; when_s: number; to?: Json; dry_run?: boolean; ship?: unknown; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; result: Json } | { ok: false; code: string; message: string }>;
  /** TV10: where a construct is in its flights at a second and what Cancel would do there (kernel `flight_now`). */
  flightNow?(ask: { construct: string; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; now: Json } | { ok: false; code: string; message: string }>;
  /** TV6: the Flight HUD's figures for a construct at a second and the light delay to its home or `light_to` (kernel `flight_figures`). Writes nothing. */
  flightFigures?(ask: { construct: string; at_s: number; ship?: unknown; light_to?: string; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; figures: import("./flight-hud.ts").FlightFiguresRead } | { ok: false; code: string; message: string }>;
  /** TV3: every ship in a system at a date, each placed from its flight log (record ships, and logs held with `holdFlights`). Writes nothing. */
  shipsAt?(ask: { at_s: number; audience?: string; fixture?: string; nav?: unknown; system?: string; follow?: string }): Promise<{ ok: true; ships: import("./ships.ts").ShipsAt } | { ok: false; code: string; message: string }>;
  /** TV3: a ship's track for drawing (ink behind the date, pencil ahead). Writes nothing. */
  flightTrack?(ask: { construct: string; at_s: number; from_s?: number; to_s?: number; all?: boolean; points?: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; track: import("./ships.ts").Track } | { ok: false; code: string; message: string }>;
  /** TV3: hold a pack's flight logs beside the record for drawing (never in the record); an empty list lets the source go. */
  holdFlights?(ask: { source: string; system?: string; logs: Json[]; public?: boolean; count_from?: "present" | "origin" }): Promise<{ ok: true; held: number; skipped: string[] } | { ok: false; code: string; message: string }>;
  /** One galaxy grown from the universe's seed (U6, kernel `galaxy_chart`, G1 to G4). Read only; GM only. */
  /** `background`: a read nobody is waiting on (a neighbour's face, read ahead), asked in the picture lane behind every
   * click, view and edit, so it never holds up a screen being opened. */
  galaxyChart(ask: import("./galaxy.ts").GalaxyAsk, o?: { light?: boolean; background?: boolean }): Promise<{ ok: true; chart: import("./galaxy.ts").GalaxyChart } | { ok: false; code: string; message: string }>;
  /** GE3b: how a charted galaxy's satellites and torn stars move (kernel `galaxy_motion`), read once to play time.
   * Null when the kernel cannot say. */
  galaxyMotion?(chart: import("./galaxy.ts").GalaxyChart, over_msun: number, edits?: import("./galaxy.ts").GalaxyAsk["edits"]): Promise<import("./galaxy.ts").GalaxyMotion | null>;
  /** GH6: the tails and bridges a charted galaxy's heavy companions pulled out (kernel `galaxy_tails`), read once to play
   * time. Null when the kernel cannot say. */
  galaxyTails?(chart: import("./galaxy.ts").GalaxyChart, over_msun: number, edits?: import("./galaxy.ts").GalaxyAsk["edits"]): Promise<import("./galaxy.ts").GalaxyTails | null>;
  /** AM1: a charted galaxy's books of turning (kernel `galaxy_spin`). Null when the kernel cannot say. */
  galaxySpin?(chart: import("./galaxy.ts").GalaxyChart, edits?: import("./galaxy.ts").GalaxyAsk["edits"]): Promise<import("./galaxy.ts").GalaxySpin | null>;
  /** UR2: a charted galaxy's light as a scene node (kernel `scene_node`), at the chart's time and with its edits, for True;
   * a chart asked with `light: false` takes it here once True is shown. Null when the kernel cannot give it. */
  galaxyLight?(chart: import("./galaxy.ts").GalaxyChart, edits?: import("./galaxy.ts").GalaxyAsk["edits"], background?: boolean): Promise<import("./galaxy.ts").GalaxyLight | null>;
  /**
   * Which body lands in which class of `scheme` under a candidate stack (kernel `classify_preview`), without loading it.
   * Read only; GM only. Used to preview a drafted game table.
   */
  /**
   * A mid-band sample world for each class asked (kernel `class_sample`, V14i), hand-set on a what-if branch the kernel
   * opens, for the class gallery's pictures. `extra` are atlases shown but not on the stack. Nothing is committed; drop
   * the branch with `discardBranch` when done. GM only.
   */
  classSample?(classes: readonly string[], extra?: readonly PackDoc[]): Promise<{ ok: true; result: ClassSampled } | { ok: false; code: string; message: string }>;
  /**
   * The giant lab's worlds (kernel `lab_giants`, parity P4): giants made from dials alone (a mix, a temperature at a
   * depth, an age) on a base giant from the weather's worlds, each as the conditions `weather` takes. Read only; nothing
   * in the universe moves.
   */
  labGiants?(cells: readonly LabCellAsk[], o?: { base?: string; base_age_myr?: number }): Promise<{ ok: true; result: LabGiants } | { ok: false; code: string; message: string }>;
  /**
   * One star read off the life line formation draws (kernel `describe_star`, K18): mass, age from birth and [Fe/H] in;
   * the phase now with its temperature, luminosity and radius, each phase's ages, the remnant and the mass walls. Read
   * only, no system, no events; the star chooser (ED6) reads its strips from it.
   */
  describeStar?(mass_msun: number, age_yr: number, feh?: number): Promise<{ ok: true; star: import("./star-chooser.ts").StarDescription } | { ok: false; code: string; message: string }>;
  /**
   * The lines round one star from its light now (kernel `star_zones`, world histories design 2E): formation's
   * condensation lines placed in today's light, and the liquid-water zone's edges. Read only; the system edit screen's
   * strip draws them.
   */
  starZones?(luminosity_w: number, teff_k: number, offered?: unknown): Promise<{ ok: true; zones: import("./system-strip.ts").StarZones } | { ok: false; code: string; message: string }>;
  classifyPreview?(ask: ClassifyAsk): Promise<{ ok: true; result: ClassifyPreview } | { ok: false; code: string; message: string }>;
  /** The story finder (U8, kernel `sift`): sifters over the campaign, hits with evidence. GM only. */
  sift(ask: import("./story.ts").SiftAsk): Promise<{ ok: true; result: import("./story.ts").SiftResult } | { ok: false; code: string; message: string }>;
  /** What a ship's sensor sees from beside a body (V8 Window, kernel `window_view`). Read only; any seat, on the system it knows. */
  windowView(ask: import("./window.ts").WindowAsk): Promise<{ ok: true; view: import("./window.ts").WindowView } | { ok: false; code: string; message: string }>;
  /** The universe's home galaxy, one of the web's own (GZ12, kernel `home_galaxy`). Read only; GM only. */
  /** `route`: also the way to it along the web's strands from the entry place kept (V9w7), or null. */
  homeGalaxy(route?: boolean): Promise<{ ok: true; home: import("./galaxy.ts").HomeGalaxy } | { ok: false; code: string; message: string }>;
  /**
   * The galaxies nearby, as the kernel's sky from home knows them: several seconds of work, kept while the universe's
   * state stays the same (UR3). `light: false` reads them without their light first: the same galaxies, sooner.
   */
  nearby(o?: { light?: boolean }): Promise<{ ok: true; nearby: import("./galaxies-nearby.ts").NearbyRead } | { ok: false; code: string; message: string }>;
  /**
   * Ask for something the picture would like next (UR3, want-list.ts): read one at a time, the highest `priority` first
   * (its size on screen), and let go with `drop` when it stops mattering; `answer` is null if it never had its turn.
   */
  want<T>(id: string, priority: number, read: () => Promise<T>): { answer: Promise<T | null>; drop: () => void };
  /** "Make this home" (GZ12, kernel `set_home`): a catalogued halo's address, or null for the web's own choice. GM only. */
  setHome(halo: string | null, entry?: [number, number, number]): Promise<{ ok: true; home: import("./galaxy.ts").HomeGalaxy } | { ok: false; code: string; message: string }>;
  /** A system's star slot (GZ13, kernel `star_slot`). Read only; GM only. */
  starSlot(system: string): Promise<{ ok: true; slot: import("./galaxy.ts").StarSlot } | { ok: false; code: string; message: string }>;
  /** Catalogue a drawn star (Y7a, kernel `promote_star`): its whole description written to the record, so no later change to the fill rules moves it. GM only. */
  promoteStar(address: string): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  /** "Move it" (GZ13, kernel `set_star_slot`): another drawn star as the system's slot, or null to look again as at adoption. GM only. */
  setStarSlot(system: string, star: string | null): Promise<{ ok: true; slot: import("./galaxy.ts").StarSlot } | { ok: false; code: string; message: string }>;
  /** What a system's slot has lived through (GZ13, kernel `site_history`). Read only; GM only. */
  siteHistory(system: string, window?: { from_myr?: number; to_myr?: number }): Promise<{ ok: true; history: import("./galaxy.ts").SiteHistory } | { ok: false; code: string; message: string }>;
  /** The whole chain of places from the cosmic web down to a system, a body or a site (GZ2, kernel `place_chain`). Read only; GM only. */
  placeChain(address: string, at?: { at_s?: number; lat_deg?: number; lon_deg?: number }): Promise<{ ok: true; chain: import("./galaxy.ts").PlaceChain } | { ok: false; code: string; message: string }>;
  /** One halo cell's galaxies (V9 cluster map, kernel `halo_cell`, G2). Read only; GM only. */
  haloCell(ask: import("./galaxy.ts").HaloCellAsk): Promise<{ ok: true; cell: import("./galaxy.ts").HaloCell } | { ok: false; code: string; message: string }>;
  /** One 10 pc star cell of the campaign's galaxy (kernel `star_cell`, Y7a). Read only; GM only. */
  starCell(ask: { cell?: [number, number, number]; t_myr?: number; own?: boolean }): Promise<{ ok: true; cell: import("./voyage.ts").StarCell } | { ok: false; code: string; message: string }>;
  /** A voyage between stars for one ship (kernel `plan_voyage`, V8 part 3). Read only; GM only for now (players ask through their console later). */
  /** Effect at range (RK12, kernel `effect_at_range`): each ask's reading and the distances where it changes. */
  effectAtRange(asks: import("./range-rings.ts").RangeAsk[]): Promise<{ ok: true; effects: import("./range-rings.ts").RangeEffect[] } | { ok: false; code: string; message: string }>;
  /** A ship's figures from the kernel's ship blocks (SS1 `ship_sums`): what it needs, carries and can do, for a ship
   * record or id, or a build recipe summed from the loaded parts. Every screen's ship numbers come from here. */
  fleetPlan(ask: ReturnType<typeof import("./scenario.ts").fleetAsk>): Promise<{ ok: true; plan: import("./scenario.ts").FleetPlan } | { ok: false; code: string; message: string }>;
  shipSums(ask: import("./ship-sums.ts").ShipSumsAsk): Promise<{ ok: true; sums: import("./ship-sums.ts").ShipSums } | { ok: false; code: string; message: string }>;
  /** A station's figures from the kernel's station blocks (SS2 `station_sums`): ask once for what its shape is sized
   * from, then with the shape's `frame` for spin, strength, escape speed and berths. */
  /** MG1: the system's megastructures worked out, and one tried out where it is not built (kernel `built_forms`), at a
   * date (left out: the system's own present). One tried `instead_of` another is worked out as if that were gone. */
  builtForms(system: string, tried?: { at: string; form: import("./built-forms.ts").FormAsk; instead_of?: string } | null, at_s?: bigint): Promise<{ ok: true; forms: import("./built-forms.ts").FormHere[]; tried?: import("./built-forms.ts").BuiltForm; afar?: import("./built-forms.ts").StarAfar[] } | { ok: false; code: string; message: string }>;
  /** MG16: the ground people live on, on one that stands or one tried, and a map of a stretch of it, base64, a zone's
   * number a cell (kernel `built_ground`); nothing `of` one that has none. */
  builtGround(system: string, of: { address: string } | { at: string; form: import("./built-forms.ts").FormAsk }, at_s?: bigint): Promise<{ ok: true; of?: { ground: import("./built-forms.ts").BuiltGround; map: string } } | { ok: false; code: string; message: string }>;
  /** MG1: the mirror or shade that makes a world this warm, K, or why none can (kernel `warm_to`). */
  warmTo(ask: { world: string; t_k: number; instead_of?: string; form?: import("./built-forms.ts").FormAsk }): Promise<{ ok: true; warmed: import("./built-forms.ts").WarmedTo } | { ok: false; code: string; message: string }>;
  stationSums(ask: import("./station-sums.ts").StationSumsAsk): Promise<{ ok: true; sums: import("./station-sums.ts").StationSums } | { ok: false; code: string; message: string }>;
  /** HL1: a craft held over a world on her engines with a line let down into its air (`hang_line`). */
  hangLine(ask: import("./hang-line.ts").HangLineAsk): Promise<{ ok: true; hang: import("./hang-line.ts").LineHangs } | { ok: false; code: string; message: string }>;
  /** DV1: a craft's dive from orbit into a world's air, to a level or a station afloat there, and back (`plan_dive`). */
  planDive(ask: import("./dive.ts").DiveAsk): Promise<{ ok: true; dive: import("./dive.ts").DivePlan } | { ok: false; code: string; message: string }>;
  /** HL1: one craft towing another, or a lump, on a line in empty space (`tow_line`). */
  towLine(ask: import("./tow-line.ts").TowLineAsk): Promise<{ ok: true; tow: import("./tow-line.ts").LineTows } | { ok: false; code: string; message: string }>;
  /** SD5: settings blocks by key as the packs in force have them, the topmost pack's first (`settings_in_force`); a key no
   * pack carries is missing. A screen reads its rules here, never from a built-in pack file. */
  settings(keys: readonly string[]): Promise<Record<string, unknown>>;
  /** The same for what packs add to rather than replace: every pack's block under a key, the built-in one first. */
  settingsOfEach(keys: readonly string[]): Promise<Record<string, unknown[]>>;
  /** BM1: what a base needs of its people and its spot (`base_sums`): ask once for what it is laid out from, then with
   * the `shell_m2` its layout drew for the heat it loses. */
  baseSums(ask: import("./base-sums.ts").BaseSumsAsk): Promise<{ ok: true; sums: import("./base-sums.ts").BaseSums } | { ok: false; code: string; message: string }>;
  keepDesign(design: import("./ship-design.ts").ShipDesign, opts?: { reason?: string; source?: string }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  withdrawDesign(id: string): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  /** YD1: judge one part (`sse.part/1`) against the setting's technology: Real, Plausible, Fictional or Unjudged, with
   * what judged each figure. Read-only; nothing is refused for its physics. */
  checkPart(part: Json, year?: number): Promise<{ ok: true; check: Json } | { ok: false; code: string; message: string }>;
  /** YD1: judge a whole set (a pack's parts and designs) and sum each design with the set's parts. */
  checkSet(pack: Json): Promise<{ ok: true; check: Json } | { ok: false; code: string; message: string }>;
  designs(): Promise<{ ok: true; designs: import("./ship-design.ts").KeptDesign[] } | { ok: false; code: string; message: string }>;
  /** Plan a push to the store (kernel `plan_push`); with `make`, the pack that would go. A read: sends nothing. */
  planPush(ask: import("./push.ts").PushAsk): Promise<{ ok: true; planned: import("./push.ts").PushPlanned } | { ok: false; code: string; message: string }>;
  /** A ship's power books (RK9 kernel `ship_power`), for the Power card (RK13). */
  shipPower(ask: { ship: string | Json; flux_w_m2?: number; at_s?: bigint; radiator?: import("./power.ts").RadiatorRule }): Promise<{ ok: true; power: import("./power.ts").PowerBooks } | { ok: false; code: string; message: string }>;
  planVoyage(ask: import("./voyage.ts").VoyageAsk): Promise<{ ok: true; plan: import("./voyage.ts").VoyagePlan | import("./voyage.ts").SystemVoyagePlan } | { ok: false; code: string; message: string }>;
  /** The stacked packs' templates for ships, stations, sites and the like (kernel `templates`, J7). Read only. */
  templates?(): Promise<{ ok: true; templates: import("./constructs.ts").ConstructTemplate[] } | { ok: false; code: string; message: string }>;
  /** Make an object from a template under `under` (kernel `create`): its facts and tags as one universe event, its kept values in the record. GM only. */
  createFrom?(ask: import("./by-hand.ts").MadeFrom & { under: string; key?: string; name?: string; known?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./constructs.ts").Created } | { ok: false; code: string; message: string }>;
  /** What a world's packs would put there (kernel `dressing`: a Traveller world's port and bases by its codes), not yet adopted or held off. GM only. */
  dressing?(scope: string): Promise<{ ok: true; candidates: import("./by-hand.ts").DressingCandidate[] } | { ok: false; code: string; message: string }>;
  /** Make one of them real, as an object of the campaign's own (kernel `adopt_dressing`). GM only. */
  adoptDressing?(candidate: string, name?: string, at_s?: number | bigint, known?: string): Promise<{ ok: true; result: import("./constructs.ts").Created } | { ok: false; code: string; message: string }>;
  /** Take an object made from a template out of play (kernel `retire`); nothing is deleted. GM only. */
  retire?(address: string, reason?: string, at_s?: number | bigint): Promise<{ ok: true; event_id: string } | { ok: false; code: string; message: string }>;
  /** The record at `address` (kernel `record`): its notes, kept values with their history, and actors. GM only: seats get disclosures. */
  record?(address: string, at_s?: number | bigint): Promise<{ ok: true; record: import("./constructs.ts").RecordRead } | { ok: false; code: string; message: string }>;
  /** Write a note in the record (kernel `add_note`, J1) about `address`, for `audience` ("everyone", "gm" or audience ids). `narrative` marks a storyteller's text. Notes never change the universe's state. GM only. */
  /** Track MC: add a record actor (a person or a lot aboard, an empire, a crew) at the universe root or under another actor. GM only. */
  addActor?(a: { id: string; name: string; kind: string; parent?: string; at_s?: number | bigint }): Promise<{ ok: true; address: string } | { ok: false; code: string; message: string }>;
  /** Track MC: change one kept value (kernel `set_kept`; null clears it), with a reason for the record. GM only. */
  /** A ship's standing orders (RF3) as its record holds them at a date. GM only. */
  shipOrders?(ship: string, at_s: bigint): Promise<{ ok: true; orders: import("./orders.ts").ShipOrders } | { ok: false; code: string; message: string }>;
  /** Give a ship its stops and start it on them from `from`, or stop it (`stops` null) once the trip it is on is done. GM only. */
  orderShip?(o: { ship: string; stops: import("./orders.ts").OrderStop[] | null; loop?: boolean; from?: string; at_s: bigint }): Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  setKept?(k: { address: string; kind: string; value: Json | null; reason?: string; at_s?: number | bigint }): Promise<{ ok: true; change_id: string } | { ok: false; code: string; message: string }>;
  addNote?(n: { address: string; text: string; audience: "everyone" | "gm" | string[]; tags?: string[]; narrative?: boolean; supersedes?: string; at_s?: number | bigint }): Promise<{ ok: true; note_id: string } | { ok: false; code: string; message: string }>;
  /** Game-system codes (X3a, kernel `codes`) for every body at or under `scope`, read by a code sheet (the first in the stack when none is named). Read only; GM only. */
  codes?(ask: { scope: string; sheet?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").CodesRead } | { ok: false; code: string; message: string }>;
  /** The hex map's worlds (X3c, kernel `sector_map`): each mapped system's main world with its reading, by hex. Read only; GM only. */
  sectorMap?(ask: { scope: string; sheet?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").SectorMap } | { ok: false; code: string; message: string }>;
  /** Read a sector file (X3c, kernel `import_sector`): a preview without `apply`; with it, every world written as history (and with `grow`, its whole system grown first). GM only. */
  /** Roll a pack's profile for one world (WBH part 2, kernel `roll_profile`): a preview, or with `apply` written as authored codes. GM only. */
  rollProfile?(ask: { program: string; body: string; reroll?: boolean; apply?: boolean; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").ProfileRolled } | { ok: false; code: string; message: string }>;
  importSector?(ask: import("./sector.ts").SectorImportAsk): Promise<{ ok: true; result: import("./sector.ts").SectorImported } | { ok: false; code: string; message: string }>;
  /** Write the mapped systems as a sector file (X3c, kernel `export_sector`). Read only; GM only. */
  exportSector?(ask: { scope: string; format: import("./sector.ts").SectorFormat; sheet?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").SectorExported } | { ok: false; code: string; message: string }>;
  /** A slice of the cosmic web at one epoch (V9, kernel `web_slice`, G1). Read only; GM only. */
  webSlice(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebSlice } | { ok: false; code: string; message: string }>;
  /** A cube of the cosmic web for the 3D view (kernel `web_slice` with `cube`): n^3 parcels moved by the truncated Zel'dovich approximation. Read only; GM only. */
  webCube(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebCube } | { ok: false; code: string; message: string }>;
  /** The galaxies in the same cube (kernel `web_slice` with `cube` and `haloes`, V9w): what True lights. Read only; GM only. */
  /** The same cube with every strand its parcels can show, packed (V9w6). */
  webStrands?(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebStrands } | { ok: false; code: string; message: string }>;
  webGalaxies?(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebGalaxies } | { ok: false; code: string; message: string }>;
  /** A system as the universe now holds it: facts, a SystemSpec for look-ahead, and S0 surfaces. */
  /** With `branch`, the what-if's own line resolved (kernel BC1): nothing is committed (editing design ED1). */
  resolvedSystem(system: string, at_s?: bigint, branch?: string): Promise<{ ok: true; result: SystemResolved } | { ok: false; code: string; message: string }>;
  /** Air optics for the renderer's sky (kernel `read_air_optics`, light track): Rayleigh scattering and optical depth per wavelength. Read only; any seat. */
  readAirOptics(airs: Json[], wavelengths_m?: number[]): Promise<{ ok: true; airs: Json[] } | { ok: false; code: string; message: string }>;
  /** Light through layers of gas and particles (kernel `light_through_gas`, light track ND2): colour in and out per passage. Read only; any seat. */
  lightThroughGas(passages: Json[]): Promise<{ ok: true; passages: Json[] } | { ok: false; code: string; message: string }>;
  /** The light inside a world's shadow (kernel `read_shadow_light`, VP-L3): starlight bent through its air, its colour and brightness. Read only; any seat. */
  readShadowLight(items: Json[]): Promise<{ ok: true; items: Json[] } | { ok: false; code: string; message: string }>;
  /** An eclipse seen from a place on the ground (kernel `read_eclipse`): the star's light left there and the sky's each way. Read only; any seat. */
  readEclipse(items: Json[]): Promise<{ ok: true; items: Json[] } | { ok: false; code: string; message: string }>;
  /** Stellar activity (kernel `read_activity`, light track O10): regime, spin, X-rays, spots, cycle, and flares in a window. Read only; any seat. */
  /** Time-lapse keyframes of a world's surface (surface_frames): a fixture, or a body of an adopted system. Read only. */
  surfaceFrames(ask: { fixture?: string; system?: string; body?: string; at_s?: number; detail?: "orbit" | "survey"; frames_max?: number; branch?: string }): Promise<{ ok: true; frames: Json; label: string; source: string } | { ok: false; code: string; message: string }>;
  /** The kernel `weather` op: a fixture `world`, or a `body` of an adopted `system` at `at_s`; `want` picks climate, systems, field (a cube-sphere `tile`), report, column or sound, at `day` (days since the campaign epoch). */
  /** Y2: the stars seen from a place at a time down to a limiting magnitude (kernel `sky_from_here`); read only. */
  /**
   * `behind: true`: a picture read (the sky store's stars, glow and galaxies), run behind every click and edit like a
   * world's ground (`#picture`), so a press made meanwhile waits for one read at most, never for a whole sky.
   */
  skyFromHere(ask: SkyAsk & { behind?: boolean | "first"; cone?: { l_deg: number; b_deg: number; half_angle_deg: number }; max_stars?: number; galaxies?: boolean; stars?: boolean; satellite_paths?: boolean; galaxy_light?: boolean; min_halo_msun?: number; galaxy_reach_mpc?: number; points?: boolean }): Promise<{ ok: true; sky: Json } | { ok: false; code: string; message: string }>;
  /** GZ7: one part of the stars seen from any place in our galaxy (parsecs from its centre), in the drawing form, kept by
   * the node store: the Grand Zoom's stars on the way in to a system. */
  skyAt?(ask: { position_pc: readonly [number, number, number]; limit_mag: number; part: number }): Promise<{ ok: true; sky: Json } | { ok: false; code: string; message: string }>;
  /** Y3: the light of every star the sky draw leaves out, as a HEALPix map per band (kernel `sky_glow`); read only. */
  skyGlow(ask: Omit<SkyAsk, "observer"> & { nside?: number; behind?: boolean; strands_apart?: boolean }): Promise<{ ok: true; glow: Json } | { ok: false; code: string; message: string }>;
  weather(ask: WeatherAsk): Promise<{ ok: true; want: string; world: string; provenance: Json; data: Json } | { ok: false; code: string; message: string }>;
  readActivity(ask: { stars: Json[]; seed?: string; at_s?: number; window?: { from_s: number; to_s: number; min_energy_j?: number }; prominences?: { from_s: number; to_s: number } }, o?: { background?: boolean }): Promise<{ ok: true; stars: Json[] } | { ok: false; code: string; message: string }>;
  /** XO19: a star's light now and its light curve (kernel `read_light_curve`): whether a heat valve works in it, its
   * modes with periods from its own density, swing and shape, the star at `at_s`, its light now with every modulator,
   * and with `from_s`, `to_s` and `samples` that many samples. Read only. */
  readLightCurve(ask: { stars: Json[]; seed?: string; at_s?: number; from_s?: number; to_s?: number; samples?: number }): Promise<{ ok: true; stars: Json[] } | { ok: false; code: string; message: string }>;
  /** What stops the wind at each body, and its field (read only): `fixture: "solar-system"` or handed `bodies`. */
  readField(ask: { fixture?: string; bodies?: Json[]; system?: string; branch?: string; storms?: { world: string; speed_m_s: number; mass_kg: number; half_width_rad: number; arrived_s: number }[] }): Promise<{ ok: true; bodies: Json[] } | { ok: false; code: string; message: string }>;
  /** SB2: one member of a belt, ring or cloud resolved into a definite body (kernel `small_body`): by `member` address,
   * or `cloud` and `rank` (1 the largest); with neither, the notable bodies formation made. `r_au` sets where an icy
   * body's activity is worked out (where its orbit puts it, the answer's `place`, when left out). Nothing is stored; the same body comes back every time. */
  smallBody(ask: { system: string; member?: string; cloud?: string; rank?: number; r_au?: number }): Promise<{ ok: true; body: Json | null; notables: Json[] } | { ok: false; code: string; message: string }>;
  /** R4: some of a belt's or cloud's bodies, the largest first, and how much of its matter is left in it (kernel `belt_members`). Read only. */
  beltMembers(ask: { system: string; cloud: string; from?: number; count?: number }): Promise<{ ok: true; belt: Belt } | { ok: false; code: string; message: string }>;
  /** R4: the comets near their star at a date or due within `ahead_s`, and the passing stars that send them (kernel `comets_near`). Read only. */
  cometsNear(ask: { system: string; at_s?: bigint; ahead_s?: number; most?: number }): Promise<{ ok: true; near: CometsNear } | { ok: false; code: string; message: string }>;
  /** SB5: what an icy body gives off at a date and how it looks (kernel `comet_light`): the renderer's `CometLight`. */
  cometLight(ask: { system: string; body: string; at_s?: bigint }): Promise<{ ok: true; comet: Json } | { ok: false; code: string; message: string }>;
  /** RW16a: a small body made by hand (kernel `make_small_body`), with the designer's pins; its answer's `takes` says
   * what an implausible design would need. Works in a system with no formation record (a designed field). */
  makeSmallBody(ask: SmallDesign & { system: string; address: string }): Promise<{ ok: true; body: Json } | { ok: false; code: string; message: string }>;
  /** RW16a: the lump of any body below the round size, from its address (kernel `small_shape`), with `round`. */
  smallShape(ask: { system: string; address: string; diameter_km?: number; mass_kg?: number; ice?: number; spin_hours?: number; a_au?: number }): Promise<{ ok: true; body: Json } | { ok: false; code: string; message: string }>;
  /** VP-R3: one ring, whole (kernel `ring_structure`): its zones, the marks its moons leave, optical depth across it
   * and its grains' colour. Give `ask` (sse-small RingAsk), or `system` and `cloud` for a ring formation made. Read only. */
  ringStructure(ask: { ask?: Json; system?: string; cloud?: string; variant?: number; samples?: number; window?: [number, number]; branch?: string }): Promise<{ ok: true; ring: Json } | { ok: false; code: string; message: string }>;
  /** XO18: the Hazard map's reading (kernel `hazard_map`): a measured Solar System body by `fixture` and `body`, or
   * handed `asks`; along `line` ("equator" or "poles"); with `ship`, or the stated stock ship. Read only. */
  hazardMap(ask: { fixture?: string; body?: string; asks?: Json[]; ship?: Json; line?: "equator" | "poles" }): Promise<{ ok: true; maps: Json[] } | { ok: false; code: string; message: string }>;
  /** XO2 to XO4: light near a mass (kernel `read_light_paths`): per body the bender, sizes, feed and the disc as its viewer sees it; `table` adds the bend table (fetch it once, keyed by its hash). */
  readLightPaths(ask: { fixture?: string; bodies?: Json[]; table?: boolean }): Promise<{ ok: true; paths: Json[]; bend_table?: Json } | { ok: false; code: string; message: string }>;
  /** GP5: the flows between the stars of pairs as they are now (kernel `pair_now`), from their facts alone: each star's
   * lobe fill and shape, the stream and the disc it feeds. Read only. */
  pairNow(pairs: Json[]): Promise<{ ok: true; flows: Json[] } | { ok: false; code: string; message: string }>;
  /** Each body's light (O2, read_light): its spectrum and power in every sheet band, from conditions, never a kind. */
  readLight(ask: { fixture?: string; bodies?: Json[] }): Promise<{ ok: true; bodies: Json[] } | { ok: false; code: string; message: string }>;
  /** SV2: who knows a thing, or one fact on it (kernel `known_to`): per audience its landmark, rung and exceptions. GM only. */
  knownTo(address: string, field?: string, at_s?: bigint): Promise<{ ok: true; value: import("./known.ts").KnownTo } | { ok: false; code: string; message: string }>;
  /** TG10: every tag on everything in the campaign, why, and who knows it (kernel `tags_in`). GM only. */
  tagsIn?(scope?: string, at_s?: bigint): Promise<{ ok: true; tags: import("./tags.ts").TagsRead } | { ok: false; message: string }>;
  /** RF1: what each world of a system (or one of them) holds that could be taken (kernel `read_inventory`); with a ship, whether it could fill its tanks there instead. GM only. */
  inventory?(system: string, body?: string, ship?: import("./route.ts").NavShip | string): Promise<{ ok: true; worlds: import("./resources.ts").WorldResources[] } | { ok: false; message: string }>;
  /** TG10: the words for every tag this seat's packs and its copy of the campaign name, by tag id: what a player reads. */
  tagWords?(): Promise<Record<string, string>>;
  /** TG16: what this screen knows its tags wear, by tag: a colour, and the name of a picture. */
  tagLooks?(): Promise<Record<string, { colour?: string; image?: string; mute?: string; off?: true }>>;
  /** TG16: the colour a tag group gives its tags, and what else they carry; an empty text takes one away. GM only. */
  editTagGroup(g: { id: string; colour?: string; carries?: Record<string, string> }): Promise<{ ok: true } | { ok: false; message: string }>;
  /** TG10: name, colour, group or take off the list one of the campaign's own tags (kernel `edit_tag`); what is left out stays. */
  editTag(t: { id: string; label?: string; about?: string; colour?: string; carries?: Record<string, string>; group?: string; group_label?: string; gone?: boolean }): Promise<{ ok: true } | { ok: false; message: string }>;
  /** NM6: every name a thing has, by layer (kernel `read_names`); a player seat sees only the layers its view discloses. */
  readNames(address: string): Promise<{ ok: true; value: import("./names.ts").NamesRead } | { ok: false; code: string; message: string }>;
  /** GZM1: every name given to a galaxy, by its address (`read_names` with `kinds`). Empty for a player's seat. */
  galaxyNames(): Promise<import("./galaxy-names.ts").GalaxyNames>;
  /** NM6: a sample of names from one scheme on the stack (kernel `name_sample`), the same on every device. Read only. */
  nameSample(ask: import("./names.ts").SampleAsk): Promise<{ ok: true; value: import("./names.ts").NameSample } | { ok: false; code: string; message: string }>;
  /** MP10: the master data sheet as the stack has it (kernel `read_matter`): the listing, a table's ids, or one row with sources and readers. Read only. */
  readMatter(ask: { table?: string; id?: string }): Promise<{ ok: true; value: Json } | { ok: false; code: string; message: string }>;
  /** MP17: the phase of a substance at a pressure and temperature (kernel `phase_at`), with why. Read only. */
  phaseAt(ask: { substance: string; p_pa: number; t_k: number }): Promise<{ ok: true; phase: string; why: string } | { ok: false; code: string; message: string }>;
  /** ER11a: a table baked from the physics in force (kernel `bake`, format `sse.table/1`), sized by the quality tier. Read only. */
  bake(ask: { table: string; subject?: Json; tier?: string }): Promise<{ ok: true; table: import("./table.ts").Table; kept: boolean } | { ok: false; code: string; message: string }>;
  /**
   * Which kernel this is, for "must match" checks (the room, postcards, status): its build id, the SHA-256 of the
   * wasm bytes (launch review 3.1), else the crate version where no host stamped one.
   */
  kernelVersion(): Promise<string>;
  /** The kernel's identity: crate version, build id and generator epoch (which universe a seed makes). */
  kernelIdentity(): Promise<KernelIdentity>;
  /** Derived values of a flow (read only; no event). `held`: the kinds its start holds back for this thing, with why. */
  derive(ref: DeriveRef): Promise<{ ok: true; values: Record<string, Derived>; held?: Record<string, string> } | { ok: false; message: string }>;
  /** What starts each flow, and when it last ran for a thing (kernel `flow_starts`). Read only. */
  flowStarts?(ask: Omit<Ask<"flow_starts">, "op">): Promise<{ ok: true; result: FlowStartsRead } | { ok: false; message: string }>;
  /** FG1: the numbers a person can tweak, by plain words, by family or by id (kernel `figures`); with nothing asked, the families. Read only. */
  figures?(ask: Omit<Ask<"figures">, "op">): Promise<{ ok: true; result: FiguresRead } | { ok: false; message: string }>;
  /** CT2: run the campaign's own chains that start at a point (kernel `own_chains`): what each gave, or why it did not start. */
  ownChains?(ask: Omit<Ask<"own_chains">, "op">): Promise<{ ok: true; rows: import("../../contracts/src/generated/OwnRow.ts").OwnRow[] } | { ok: false; message: string }>;
  /** CT3b: which stars and worlds a chain would start for with other starts (kernel `starts_preview`). Read only. */
  startsPreview?(ask: Omit<Ask<"starts_preview">, "op">): Promise<{ ok: true; says: string; rows: import("../../contracts/src/generated/StartsForRow.ts").StartsForRow[] } | { ok: false; message: string }>;
  /**
   * CT4: work a star or world out from the start again (kernel `redo_world`): what the kernel and this session keep of
   * it is dropped, so whoever shows it reads it anew. Changes no fact. The GM only.
   */
  redoWorld?(world: string): Promise<{ ok: true } | { ok: false; message: string }>;
  /** Why one derived quantity has its value. */
  explain(ref: DeriveRef, kind: string): Promise<{ ok: true; explanation: Explanation } | { ok: false; message: string }>;
  /** Flows the loaded pack stack offers. */
  flows(): readonly string[];
  /** The atoms the kernel knows (kernel `atoms`): inputs, outputs and parameters with their ranges, cost, references. Read only. */
  atoms?(ids?: readonly string[]): Promise<{ ok: true; atoms: AtomInfo[] } | { ok: false; message: string }>;
  device(): DeviceEdge | undefined;
  /** Intents waiting for the GM (V5 carries them; here they wait locally). */
  pending(): readonly Intent[];
  /** The packs in force, bottom to top, and the hash the kernel gave the stack. */
  stack(): StackInfo;
  /** The flow document the stack uses for `flow` and the pack that provides it. */
  /** A flow in force, the pack it comes from, and the SI units of each kind of value it takes and publishes. */
  flowDoc(flow: string): { doc: FlowDoc; pack: string; dims: Record<string, string> } | undefined;
  /** A shipped block as a form a person can change (kernel `form_of_block`). Read only. */
  formOfBlock?(ask: Omit<Ask<"form_of_block">, "op">): Promise<{ ok: true; result: BlockFormAnswer } | { ok: false; message: string }>;
  /** Draft one block from a form (or check a box) against the stack in force (kernel `check_block`). Read only. */
  checkBlock?(ask: Omit<Ask<"check_block">, "op">): Promise<{ ok: true; result: BlockChecked } | { ok: false; message: string }>;
  /** Add, remove and rewire a flow's nodes as a draft (kernel `edit_flow`). Read only. */
  editFlow?(ask: Omit<Ask<"edit_flow">, "op">): Promise<{ ok: true; result: FlowEdited } | { ok: false; message: string }>;
  /** Check a whole change to the physics (sse.changes/1 sets) and get the campaign pack adopting would load (kernel `try_changes`). Read only. */
  tryChanges?(ask: Omit<Ask<"try_changes">, "op">): Promise<{ ok: true; result: ChangesTried } | { ok: false; message: string }>;
  /**
   * Try a candidate stack without adopting it: the kernel validates the stack
   * it would make, `probe` derives under it, then the stack in force is
   * restored. Read only; nothing is chronicled. Whatever the candidate leaves
   * out stays as it is in force.
   */
  trial<T>(candidate: StackCandidate, probe: (s: Probe) => Promise<T>): Promise<TrialResult<T>>;
  /**
   * What an audience is shown of everything under `scope` (K9 scene). A GM
   * seat may ask for any audience and may look through any data view; any
   * other seat gets only its own audience.
   */
  scene(scope: string, opts?: SceneOptions): Promise<{ ok: true; scene: PlayerScene; hash: string } | { ok: false; message: string }>;
}

export interface SceneOptions {
  /** Whose knowledge; defaults to the seat's own ("gm" for the GM seat). */
  audience?: string;
  /** Show every subject through this data view, whatever the grants say (a lens or a preview). */
  data_view?: string;
  /** A draft data-view setup (`provides.other.observe`) to build with instead of the stack's. Records nothing. */
  observe?: unknown;
  at_yr?: number;
}

export interface StackInfo {
  /** Everything under the campaign pack, bottom to top: the packs the session opened with, then `added`. */
  base: readonly PackDoc[];
  /** Packs the GM stacked on top of the opening packs (Packs screen). */
  added: readonly PackDoc[];
  /** The campaign's own physics pack over the base, if one is adopted. */
  campaign: PackDoc | null;
  hash: string;
}

export interface ClassifyAsk {
  scheme: string;
  /** The stack to classify under; whatever it leaves out stays as it is in force. */
  candidate?: StackCandidate;
  scope?: string;
  at_s?: number;
}

/** One class's sample world (kernel `class_sample`): mid-band for its class, on the answer's what-if branch. */
export interface ClassSample {
  class: string;
  scheme: string;
  /** The atlas example it was made from. */
  example: string;
  system: string;
  body: string;
  radius_m: number | null;
  tilt_rad: number | null;
  day_s: number | null;
  rings?: unknown;
  /** The class's fit on the sample as the campaign reads it, 0 to 1. */
  fit: number;
  example_fit?: number;
  /** Null at a full fit: the axis that holds it back and why. */
  limiting?: { axis: string; why: string } | null;
  /** False when the world has no ground to draw yet. */
  surface: boolean;
}

/** One cell of a giant lab row, as asked (kernel `lab_giants`). */
export interface LabCellAsk {
  label: string;
  /** The mix by volume, by the sheet's gas ids (`h2`, `ch4`); made to sum to one. */
  gases: Record<string, number>;
  /** Its temperature at `at_bar` (default 1 bar), K. */
  t_k?: number;
  at_bar?: number;
  /** Its age, Myr: the base's own heat scaled by the cooling law. */
  age_myr?: number;
  /** Its own heat, W/m², in place of the base's. */
  own_heat_w_m2?: number;
  /** Its star's metals, [Fe/H] in dex: its air is grown from them for the base's mass (TC1), replacing `gases`. */
  star_feh?: number;
  /** Hand-set colourant factors (`atmosphere.colourant.<id>`), by colourant id. */
  colourants?: Record<string, number>;
}

/** One lab giant made (kernel `lab_giants`). */
export interface LabGiant {
  label: string;
  /** The weather conditions to ask `weather` with. */
  conditions: Json;
  /** Its temperature at 1 bar and its emission temperature, K. */
  t_k: number;
  teff_k: number;
  /** The star's temperature it is lit by, K (null when the stack has no data sheet). */
  star_t_k: number | null;
  decks: { condensate: string; gases: string[]; base_bar: number; top_bar: number; optical_depth: number; from_mix: boolean; why: string }[];
  /** What colours it beyond its gases and clouds (TC1), and why the rest do not form. */
  colourants?: { id: string; name: string; optical_depth: number; at_nm: number; natural: number; set_by_hand: number | null; why: string }[];
  colour_why_not?: { id: string; name: string; why: string }[];
  said: string[];
}

export interface LabGiants {
  base: string;
  cells: LabGiant[];
  refused: { n: number; label: string; why: string }[];
}

export interface ClassSampled {
  branch: string;
  atlas_hash: string;
  samples: ClassSample[];
  refused: { class: string; why: string }[];
}

export interface ClassifyPreview {
  scheme: string;
  atlas_hash: string;
  at_s?: number;
  bodies: { address: string; base: string | null; fit: number; modifiers: string[] }[];
  /** How many bodies in scope took no base class. */
  unclassified: number;
  failing_examples: string[];
}

export interface StackCandidate {
  added?: readonly PackDoc[];
  campaign?: PackDoc | null;
}

/** What a trial's probe may do: derive, see the candidate stack, and read the packs' own reports (ND6). */
export type Probe = Pick<ViewSession, "derive" | "stack" | "nameSample"> & {
  /** Sources, fudges and reproduction checks of one pack of the candidate stack (or every pack), worked out when it loaded. */
  packReports(pack?: string): Promise<{ ok: true; reports: unknown[] } | { ok: false; message: string }>;
};

export type TrialResult<T> = { ok: true; stack_hash: string; result: T } | { ok: false; report: string; issues: string[] };

type Raw = { type: string; [k: string]: unknown };

/** The kernel's answer to `check_block`: the drafted box, whether it passes, and why not, in words. */
export type BlockFormAnswer = Extract<Answer<"form_of_block">, { type: "block_form" }>;
export type BlockChecked = Extract<Answer<"check_block">, { type: "block_checked" }>;
/** The kernel's answer to `edit_flow`: the edited flow, its problems in words, each change said, the nodes' ports. */
export type FlowEdited = Extract<Answer<"edit_flow">, { type: "flow_edited" }>;
/** The kernel's answer to `try_changes`: each set in words, whether it applies, the pack it builds, values before and after. */
export type ChangesTried = Extract<Answer<"try_changes">, { type: "changes_tried" }>;

/**
 * Peer-to-peer hooks (V4), for p2p.ts only: not exported from the package
 * index, so views and shells cannot reach them. APPLIED watches every intent
 * the session applies (the GM's chronicle as it happens); REPLAY applies an
 * intent the GM already applied, whatever this seat may send (a player's
 * replica follows the single writer); GRANT_VIEWS names the data views the GM
 * lets this seat's screens look through.
 */
export const APPLIED = Symbol("sse.session.applied");
export const REPLAY = Symbol("sse.session.replay");
export const GRANT_VIEWS = Symbol("sse.session.grant-views");
/**
 * MAKE_COPY asks the GM's kernel for one audience's copy of the campaign, or for what changed in it since the copy a
 * screen holds; TAKE_COPY puts one on a player's kernel, in place of what it had (SV8, kernel copy.rs).
 */
export const MAKE_COPY = Symbol("sse.session.make-copy");
export const TAKE_COPY = Symbol("sse.session.take-copy");
/** Whose copy: an audience, the lens on its screen, and the worlds whose ground it is shown. */
export interface Whose {
  audience: string;
  lens?: string;
  grounds?: string[];
}
/** REOPENED watches the session's universe being replaced by a kept campaign (import_chronicle): the GM host starts players afresh. */
export const REOPENED = Symbol("sse.session.reopened");
export type AppliedListener = (intent: Intent, result: Extract<IntentResult, { status: "applied" }>) => void;

/** A world's level-0 ground as the kernel answers it (`surfaceTiles`). */
export type SurfaceAnswer = { ok: true; tiles: SurfaceTile[]; refused: Json[]; regime?: string; record?: Json; kind?: string } | { ok: false; code: string; message: string };
/**
 * How many worlds' level-0 ground the session keeps (WP1): enough for the panel, Sizes and Land to find the worlds the
 * system view read last. About 14 MB a world as plain arrays, so about 110 MB at most: a starting figure until WP0
 * measures it and WP2 sets a byte budget by device. The shell raises it to the background pictures' count for the
 * device (`keepGround`, views/body warm-worlds.ts): the card's kept pictures share these tiles' arrays, so a world
 * warmed is held once, not twice. Fewer where the page's pictures are over their budget (MEM1, picture-memory.ts
 * `trimGround`), but never fewer than GROUND_LEAST: a world's readers follow one another.
 */
export const GROUND_KEEP = 8;
const GROUND_LEAST = 2;
/**
 * How many plain system reads (`resolvedSystem`) the session keeps (KR1, speed plan). A read is about 7 MB of text for
 * the Solar System; on 2 Dec 2026 Play asked for the same one five times a second and a five-minute visit asked 67 times.
 */
export const SYSTEMS_KEEP = 6;

/**
 * How long the kernel waits, between the asks of an urgent run, for its next one before taking other work (`urgently`).
 * An answer reaches the run's next line within a few tasks; this only bounds a run that pauses for something else.
 */
const URGENT_HOLD_MS = 50;
/**
 * How long the backdrop lane waits after any other ask has finished before it starts a long read. A world's picture is
 * several asks in a row, each asked once the last answer is in; without the wait a backdrop read (seconds) started in
 * every gap, and a world with no surface waited 18 s for its few one-line answers (9 Dec 2026, system3d e2e).
 */
const BACKDROP_GAP_MS = 150;
/**
 * How long everything, the sky too, must have been quiet before a search of a whole world starts (`#search`), and how
 * long one waits for that before it takes the next gap. Once begun it holds its kernel for seconds: a world's caves,
 * asked for as Land opened, kept the stars from a landing for 22 s on a slow machine (2 Jan 2027).
 */
const SEARCH_GAP_MS = 1500;
const SEARCH_LOOKS = 3;
const SEARCH_PATIENCE_MS = 240_000;

/** An ask waiting in a lane, run on the kernel it is given; done once its answer is in. */
type Turn = (kernel: KernelClient) => Promise<void>;

export class Session implements ViewSession {
  readonly #client: KernelClient;
  /** A second kernel with no universe open, for trials: loading a candidate stack there chronicles nothing. */
  readonly #scratch: (() => KernelClient) | undefined;
  #scratchClient: KernelClient | undefined;
  /**
   * The picture kernel (WP5, desktop only): a second kernel holding the same universe, which answers what the picture
   * and backdrop lanes ask, so a click or an edit never waits for a world being drawn. Every write runs on both, in the
   * one order the first ran them (`#writeBoth`), and a read there waits for every write asked before it, so it sees what it
   * would have seen on one kernel. Undefined: one kernel answers everything.
   */
  #pictures: KernelClient | undefined;
  /** Rejects if the picture kernel stops in the middle of an ask, which then never has an answer of its own. */
  #lost: Promise<never> | undefined;
  /** Writes begun on the first kernel, waiting their turn on the picture kernel, and those asked but not yet begun. */
  readonly #follows: Array<() => Promise<unknown>> = [];
  #owed = 0;
  #following = false;
  /** Reads on the picture kernel now: one, or as many as it has workers (`KernelClient.workers`). */
  #drawing = 0;
  readonly #pending: Intent[] = [];
  readonly #listeners: AppliedListener[] = [];
  #grantedViews: readonly string[] = [];
  /** The kernel's answer to the last adopt, for `adopt()` to hand back. */
  #adopted: Adopted | null = null;
  #flows: string[] = [];
  #opening: PackDoc[] = [];
  #added: PackDoc[] = [];
  #campaign: PackDoc | null = null;
  #stackHash = "";
  /** What `stack` last answered, and the stack it was copied from. */
  #stackTold: { of: readonly unknown[]; info: StackInfo } | null = null;
  /**
   * Requests run one after another, so a trial's temporary stack is never seen by another call. Four lanes, taken in
   * order whenever the kernel is free: asks a person is waiting on (`urgently`), every other ask in its turn, world
   * picture reads (`#picture`), then the sky behind them (`#backdrop`: a world zoomed to waited behind whole sky reads,
   * one of them 16 s, on the trailer checks of 9 Dec). Each lane keeps its own order.
   */
  readonly #lanes: [Turn[], Turn[], Turn[], Turn[]] = [[], [], [], []];
  /** The sky's brightest stars (`behind: "first"`): ahead of the picture reads, behind everything a person waits on. */
  readonly #firstSky: Turn[] = [];
  /** Searches of a whole world, behind even the sky, each with when it was asked. */
  readonly #searches: { turn: Turn; at: number }[] = [];
  /** When any ask at all last finished; and, for a search waiting, the quiet since: after which ask, from when, and how often looked at. */
  #anyDone = 0;
  #quietOf = -1;
  #quietFrom = 0;
  #looks = 0;
  /** Worlds whose caves have been searched for: the kernel keeps what it found, so asking again is quick. */
  readonly #searched = new Set<string>();
  /** When the last ask that is no picture or backdrop finished. */
  #asksDone = -Infinity;
  #running = false;
  /** Open `urgently` calls: while any is open, other lanes wait a moment between its asks. */
  #urgent = 0;
  /**
   * Above zero while an urgent run's own call is on the stack (its function's first steps, or a method called through
   * the session it was handed): an ask queued now is the run's, so it goes in the urgent lane. Any other ask, from any
   * caller, keeps its own lane even while a run is open (the lanes were seen at [15, 12] with the normal one starved).
   */
  #urgentCall = 0;
  #hold: ReturnType<typeof setTimeout> | undefined;
  /** When an ask in a lane above the backdrop last finished, and the timer that starts the backdrop after the gap. */
  #aboveDone = -Infinity;
  #gap: ReturnType<typeof setTimeout> | undefined;
  /** The moment is up: the other lanes go on until the urgent run asks again. */
  #held = false;
  /**
   * World pictures, step one (WP1, world-pictures design): each world's level-0 ground as the kernel last answered it,
   * keyed by branch, system and world and filed under the state it was read from (the kernel's state hash and the pack
   * stack's), so the system view, the panel globe, Sizes and Land share one read of a world instead of each asking
   * again. Concurrent asks share the read in flight. A changed universe (any edit, a new date, a new stack) gives a
   * new hash, so an old answer is never handed out. The most recently asked GROUND_KEEP worlds are kept.
   */
  readonly #ground = new Map<string, { state: string; answer: Promise<SurfaceAnswer>; tiles?: readonly SurfaceTile[] }>();
  /**
   * Plain system reads (KR1, speed plan): the kernel's answer to `resolved_system` without tiles, filed under the state
   * it was read from (the stack hash, the state hash and `#era`) and kept for the SYSTEMS_KEEP most recently asked.
   * Callers share one answer, so they treat it as read-only.
   */
  readonly #systems = new Map<string, { era: string; hash: Promise<string>; answer: Promise<{ ok: true; result: SystemResolved } | { ok: false; code: string; message: string }> }>();
  /**
   * Bumped by every request that may write (any op the op table does not mark `reads`, every intent): the campaign's now and the
   * record can change what a system read says without moving the state hash, so a kept read never outlives a write.
   */
  #era = 0;
  /** The era last told to watchers: they hear once per finished write, never for a read. */
  #told = 0;
  /** Each scope's own era (KR2c): moved only by a write that touches it (the op table's `touches`). */
  readonly #scopeEras = new Map<Scope, number>();
  /** Scopes touched since watchers were last told. */
  readonly #touched = new Set<Scope>();
  readonly #watchers: { listener: (stamp: string, touched: readonly Scope[]) => void; scopes?: readonly Scope[] }[] = [];
  #asking = 0;
  #behind = 0;
  // Every foreground ask is numbered; those not yet answered are open (`drained`).
  #asked = 0;
  readonly #open = new Set<number>();
  #drainers: { upTo: number; res: () => void }[] = [];
  readonly #askWatchers: ((asking: number) => void)[] = [];
  /** CT4: how many times each world was worked out anew on request: part of its picture's key. */
  readonly #redone = new Map<string, number>();
  /** Reads of a world's ground under way, by system and world, and how far each has got (`groundStage`). */
  readonly #groundStages = new Map<string, "waiting" | "half">();
  /** What the levels from the web down to a galaxy draw from, kept once (UR3, node-store.ts), and the loader of what they want next. */
  readonly #nodes = new NodeStore();
  readonly #loader = new WantLoader();
  /** How many worlds' ground is kept (`keepGround`). */
  #groundKeep = GROUND_KEEP;
  readonly seat: Readonly<Seat>;
  readonly universe: Readonly<{ id: string; seed: string; root: string }>;

  private constructor(client: KernelClient, seat: Seat, universe: { id: string; seed: string; root: string }, scratch?: () => KernelClient) {
    this.#client = client;
    this.#scratch = scratch;
    // Held weakly: a visit's session (a postcard's) goes when the visit does.
    const me = new WeakRef(this);
    groundHeldBy({
      tiles: () => {
        const s = me.deref();
        return s ? s.#groundTiles() : [];
      },
      give: () => {
        const s = me.deref();
        return !!s && s.#giveGround();
      },
      spare: true,
    });
    this.seat = Object.freeze({ ...seat });
    this.universe = Object.freeze(universe);
  }

  /**
   * Open a universe on a kernel and hand back a session for one seat.
   * `scratch` makes a second kernel (started on first use) where trials load
   * candidate stacks, since a stack loaded into the open universe is chronicled.
   * `pictures` makes the picture kernel (`#pictures`), started once the universe is open.
   */
  static async open(client: KernelClient, seat: Seat, universe: { id: string; seed: string }, packs: unknown[] = [], scratch?: () => KernelClient, pictures?: () => KernelClient): Promise<Session> {
    let flows: string[] = [];
    let hash = "";
    const opening: { request: Json; answer: Raw }[] = [];
    const ask = async (request: Json) => {
      const answer = await call(client, request);
      opening.push({ request, answer });
      return answer;
    };
    if (packs.length) {
      const st = await ask({ op: "load_stack", packs } as Json);
      if (st.type !== "stack_loaded") throw new Error(`kernel rejected the pack stack: ${String(st.report ?? st.message ?? JSON.stringify(st))}`);
      flows = st.flows as string[];
      hash = String(st.stack_hash);
    }
    const r = await ask({ op: "open_universe", id: universe.id, seed: universe.seed });
    if (r.type !== "universe_opened") throw new Error(`kernel would not open the universe: ${JSON.stringify(r)}`);
    // Who asks from here on (the one permission check, access.ts): the kernel answers every ask as this seat (a
    // player's own audience, the GM's ops refused), and judges the seat's intents by its rules (the one intent system).
    // A player's seat lowers its kernel once, after opening; it never goes back up.
    const c = await ask({
      op: "set_caller",
      caller: { seat: seat.id, authority: seat.authority, audience: audienceOf(seat), ...(seat.roles?.length ? { roles: seat.roles } : {}) },
      rules: { may_send: [...seat.may_send], auto_approve: structuredClone(seat.auto_approve ?? []) as unknown as Json },
    } as Json);
    if (c.type !== "caller_set") throw new Error(`kernel would not take the seat ${seat.id}: ${JSON.stringify(c)}`);
    const s = new Session(client, seat, { ...universe, root: String(r.root) }, scratch);
    s.#flows = flows;
    s.#opening = structuredClone(packs) as PackDoc[];
    s.#stackHash = hash;
    s.#pictures = pictures?.();
    s.#lost = s.#pictures && new Promise<never>((_, reject) => (s.#pictures!.onCrash = (why) => reject(new Error(why))));
    s.#lost?.catch(() => {});
    if (s.#pictures) for (const o of opening) s.#follow(o.request, Promise.resolve(o.answer));
    return s;
  }

  stamp(scope?: Scope): string {
    return scope ? `${this.#stackHash}|${scope}:${this.#scopeEras.get(scope) ?? 0}` : `${this.#stackHash}|${this.#era}`;
  }

  watch(listener: (stamp: string, touched: readonly Scope[]) => void, scopes?: readonly Scope[]): () => void {
    const w = { listener, ...(scopes ? { scopes } : {}) };
    this.#watchers.push(w);
    return () => void this.#watchers.splice(this.#watchers.indexOf(w) >>> 0, 1);
  }

  /** A request that may write is on its way: move the eras of the scopes it touches (every scope for an op unknown here). */
  #touch(op: unknown, only?: readonly Scope[]): void {
    this.#era++;
    const t: readonly Scope[] = only ?? (op === "redo_world" ? ["system"] : typeof op === "string" ? touchesOf(op) : ALL_SCOPES);
    for (const sc of t.length || only ? t : ALL_SCOPES) {
      this.#scopeEras.set(sc, (this.#scopeEras.get(sc) ?? 0) + 1);
      this.#touched.add(sc);
    }
  }

  get asking(): number {
    return this.#asking;
  }

  get behind(): number {
    return this.#behind;
  }

  drained(): Promise<void> {
    const upTo = this.#asked;
    if (!this.#openUpTo(upTo)) return Promise.resolve();
    return new Promise((res) => this.#drainers.push({ upTo, res }));
  }

  /** Whether any ask numbered up to `upTo` is still open (the set holds them oldest first). */
  #openUpTo(upTo: number): boolean {
    for (const id of this.#open) return id <= upTo;
    return false;
  }

  #drain(): void {
    if (!this.#drainers.length) return;
    const keep: { upTo: number; res: () => void }[] = [];
    for (const d of this.#drainers) (this.#openUpTo(d.upTo) ? keep.push(d) : d.res());
    this.#drainers = keep;
  }

  watchHash(listener: (stateHash: string) => void): () => void {
    return this[APPLIED]((_, r) => listener(r.state_hash));
  }

  watchAsking(listener: (asking: number) => void): () => void {
    this.#askWatchers.push(listener);
    return () => void this.#askWatchers.splice(this.#askWatchers.indexOf(listener) >>> 0, 1);
  }

  /** Tell watchers the stamp moved, once a request that may write has finished (its answer is in, so a re-read sees it). */
  #moved(): void {
    if (this.#told === this.#era) return;
    this.#told = this.#era;
    const s = this.stamp();
    const touched = [...this.#touched];
    this.#touched.clear();
    for (const w of [...this.#watchers]) if (!w.scopes || w.scopes.some((x) => touched.includes(x))) w.listener(s, touched);
  }

  /**
   * Count an ask from when it is queued until its answer is in (`asking`). Background reads (`behind`: world pictures
   * drawn ahead of need, the sky behind everything) are counted apart (`behind`): they run on long after the view in
   * front is done, and a view that waits on its own pictures says so through its port (DR3c).
   */
  #track<T>(p: () => Promise<T>, behind = false): Promise<T> {
    if (behind) {
      this.#behind++;
      const r = p();
      const out = () => void this.#behind--;
      r.then(out, out);
      return r;
    }
    const id = ++this.#asked;
    this.#open.add(id);
    this.#asking++;
    for (const l of [...this.#askWatchers]) l(this.#asking);
    const done = () => {
      this.#open.delete(id);
      this.#asking--;
      for (const l of [...this.#askWatchers]) l(this.#asking);
      this.#drain();
    };
    const r = p();
    r.then(done, done);
    return r;
  }

  /** Run `f` after every request already queued in its lane, and before any queued after it. */
  #serial<T>(f: () => Promise<T>): Promise<T> {
    return this.#enqueue(this.#urgentCall > 0 ? 0 : 1, f);
  }

  /** Run `f` before every request queued in the ordinary lane; what a person is waiting on (`urgently`) still goes first. */
  #ahead<T>(f: () => Promise<T>): Promise<T> {
    return this.#enqueue(1, f, true);
  }

  /**
   * Run a picture read (a world's ground tiles) behind every other request: it waits until nothing else is queued,
   * then takes its turn; a request made while it runs waits for that one read only. Picture reads keep their own order.
   * Clicks, edits and the system reads that show them so never queue behind a world's pictures (world-pictures design,
   * "the kernel queue": one queue for all picture asks, behind clicks and edits, never in front).
   */
  #picture<T>(f: (kernel: KernelClient) => Promise<T>, next = false): Promise<T> {
    return this.#enqueue(this.#urgentCall > 0 ? 0 : 2, f, next);
  }

  /** The sky behind everything (stars, glow, galaxies): after every world picture read. */
  #backdrop<T>(f: (kernel: KernelClient) => Promise<T>, first = false): Promise<T> {
    return this.#enqueue(this.#urgentCall > 0 ? 0 : 3, f, false, first);
  }

  /** A search of a whole world, which takes seconds: once the page, its pictures and the sky have all been quiet a while. */
  #search<T>(f: (kernel: KernelClient) => Promise<T>): Promise<T> {
    return this.#enqueue(this.#urgentCall > 0 ? 0 : 3, f, false, false, true);
  }

  /** Run a write in its turn, and on the picture kernel after it. */
  #writeBoth(request: unknown, lane = false): Promise<Raw> {
    this.#owed++;
    return this.#serial(() => {
      this.#owed--;
      const answer = call(this.#client, request, lane);
      this.#follow(request, answer);
      return answer;
    });
  }

  /** Give the picture kernel a write the first has begun. Should the two ever answer it differently, it answers nothing more. */
  #follow(request: unknown, answer: Promise<Raw>): void {
    const kernel = this.#pictures;
    if (!kernel) return;
    this.#follows.push(async () => {
      const said = (r: Raw) => JSON.stringify([r.type, r.code, r.event_id, r.branch, r.state_hash, r.stack_hash, r.head]);
      const [a, b] = await Promise.allSettled([answer, Promise.race([call(kernel, request), this.#lost!])]);
      if (a.status === b.status && (a.status === "rejected" || said(a.value) === said((b as typeof a).value))) return;
      this.#oneKernel(b.status === "rejected" ? `stopped (${String(b.reason)})` : `answered ${String((request as { op?: unknown }).op)} differently`);
    });
    this.#pump();
  }

  /** Give up the picture kernel, saying why, and give its memory back: the first answers everything from here on, as it would alone. */
  #oneKernel(why: string): void {
    if (!this.#pictures) return;
    console.error(`the picture kernel ${why}: one kernel answers from here on`);
    this.#pictures.stop?.();
    this.#pictures = undefined;
    this.#follows.length = 0;
  }

  /** A read on the picture kernel; if that stops in the middle of it, the first kernel is asked instead, next among its pictures. */
  #orFirst<T>(kernel: KernelClient, lane: 0 | 1 | 2 | 3, f: (kernel: KernelClient) => Promise<T>): Promise<T> {
    if (kernel === this.#client) return f(kernel);
    return Promise.race([f(kernel).then((v) => [v] as const), this.#lost!.catch((e) => String(e))]).then((r) => {
      if (typeof r !== "string") return r[0];
      this.#oneKernel(`stopped (${r})`);
      return this.#enqueue(lane, f, true);
    });
  }

  #enqueue<T>(lane: 0 | 1 | 2 | 3, f: (kernel: KernelClient) => Promise<T>, front = false, firstSky = false, search = false): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const turn: Turn = (kernel) =>
        Promise.resolve(kernel)
          .then((k) => {
            const r = this.#orFirst(k, lane, f);
            r.then(resolve, reject);
            return (k === this.#client ? r : Promise.race([r, this.#lost!])).then(
              () => {},
              () => {},
            );
          })
          .finally(() => {
            if (lane < 3) this.#aboveDone = performance.now();
            if (lane < 2) this.#asksDone = performance.now();
            this.#anyDone = performance.now();
          });
      if (search && lane === 3) this.#searches.push({ turn, at: performance.now() });
      else (firstSky && lane === 3 ? this.#firstSky : this.#lanes[lane])[front ? "unshift" : "push"](turn);
      this.#pump();
    });
  }

  /** Start the next ask on each kernel that is free. */
  #pump(): void {
    const workers = this.#pictures?.workers ?? 0;
    // A read being worked out by others doesn't hold a write up: it is answered for the world as changed.
    if (this.#pictures && !this.#following && (workers || !this.#drawing)) {
      const follow = this.#follows.shift();
      if (follow) {
        this.#following = true;
        void follow().finally(() => {
          this.#following = false;
          this.#pump();
        });
      }
    }
    while (this.#pictures && !this.#following && !this.#owed && this.#drawing < Math.max(1, workers)) {
      // One place is kept for a world: the sky never fills them all.
      const next = this.#nextPicture(!this.#drawing || this.#drawing + 1 < workers);
      if (!next) break;
      this.#drawing++;
      void next(this.#pictures).finally(() => {
        this.#drawing--;
        this.#pump();
      });
    }
    if (this.#running) return;
    const next = this.#nextAsk();
    if (!next) return;
    if (this.#hold !== undefined) {
      clearTimeout(this.#hold);
      this.#hold = undefined;
    }
    this.#running = true;
    void next(this.#client).finally(() => {
      this.#running = false;
      this.#pump();
    });
  }

  /** The first kernel's next ask: the first lane with one waiting. */
  #nextAsk(): Turn | undefined {
    const [urgent, normal, pictures, backdrop] = this.#lanes;
    const next = urgent.shift();
    if (next) {
      this.#held = false;
      return next;
    }
    if (this.#urgent > 0 && !this.#held) {
      // An urgent run is between asks (its next one comes once the last answer has reached it): give it a moment
      // rather than start a long read in front of it. Never more than a moment, so nothing stalls.
      if (this.#hold === undefined && (normal.length || pictures.length || backdrop.length || this.#searches.length)) {
        this.#hold = setTimeout(() => {
          this.#hold = undefined;
          this.#held = true;
          this.#pump();
        }, URGENT_HOLD_MS);
      }
      return undefined;
    }
    return normal.shift() ?? (this.#pictures ? undefined : this.#nextPicture());
  }

  /**
   * The sky's brightest stars once what the page waits on is answered, then the next world picture read, else the backdrop's
   * once every other lane is quiet. Without `room` neither read of the sky: the last place is a world's.
   */
  #nextPicture(room = true): Turn | undefined {
    const [urgent, normal, pictures, backdrop] = this.#lanes;
    const quiet = !this.#running && !urgent.length && !normal.length;
    const sky = room && this.#firstSky.length > 0 && quiet;
    // The same moment's wait as the backdrop's below, after the page's own asks; the pictures do not hold it up.
    const hold = this.#asksDone + BACKDROP_GAP_MS - performance.now();
    if (sky && hold <= 0) return this.#firstSky.shift();
    const next = pictures.shift();
    if (sky && !next) this.#again(hold);
    if (next || !room || this.#running || urgent.length || normal.length) return next;
    if (!backdrop.length) return this.#nextSearch();
    // The backdrop waits a moment after another ask, so a chain of asks (a world's picture) keeps its place.
    const wait = this.#aboveDone + BACKDROP_GAP_MS - performance.now();
    if (wait <= 0) return backdrop.shift();
    this.#again(wait);
    return undefined;
  }

  /** The next search of a whole world, once nothing has been asked for a while, or it has waited long enough. */
  #nextSearch(): Turn | undefined {
    const first = this.#searches[0];
    if (!first || this.#firstSky.length) return undefined;
    // Quiet is counted in looks, not read off the clock: a page busy drawing for seconds has had no chance to ask.
    const now = performance.now();
    if (this.#quietOf !== this.#anyDone) ((this.#quietOf = this.#anyDone), (this.#quietFrom = now), (this.#looks = 0));
    else if (this.#gap === undefined && now - this.#quietFrom >= (this.#looks + 1) * (SEARCH_GAP_MS / SEARCH_LOOKS)) this.#looks++;
    const late = now >= first.at + SEARCH_PATIENCE_MS && now >= this.#aboveDone + BACKDROP_GAP_MS;
    if (this.#looks >= SEARCH_LOOKS || late) return this.#searches.shift()!.turn;
    this.#again(SEARCH_GAP_MS / SEARCH_LOOKS);
    return undefined;
  }

  /** Look for the next ask again in `wait` ms. */
  #again(wait: number): void {
    this.#gap ??= setTimeout(() => {
      this.#gap = undefined;
      this.#pump();
    }, wait);
  }

  async urgently<T>(f: (session: ViewSession) => Promise<T>): Promise<T> {
    this.#urgent++;
    try {
      return await this.#asUrgent(() => f(this.#urgentView()));
    } finally {
      this.#urgent--;
      if (this.#urgent === 0) this.#held = false;
      this.#pump();
    }
  }

  /** Run `f`'s synchronous part as an urgent run's own call: the asks it queues now go in the urgent lane. */
  #asUrgent<T>(f: () => T): T {
    this.#urgentCall++;
    try {
      return f();
    } finally {
      this.#urgentCall--;
    }
  }

  /** The session as an urgent run sees it: every method called through it queues its first asks as the run's own. */
  #urgentView(): ViewSession {
    return new Proxy(this, {
      get: (t, p) => {
        const v = Reflect.get(t, p, t) as unknown;
        return typeof v === "function" ? (...a: unknown[]) => this.#asUrgent(() => (v as (...x: unknown[]) => unknown).apply(t, a)) : v;
      },
    }) as unknown as ViewSession;
  }

  /**
   * Every kernel request but the opening goes through here. A write to the shared universe is refused unless it comes
   * through the intent path (`door`), so it is always applied, logged and replayed on players' screens (writes.ts). `how.lane` asks on the binary lane (OT2); `how.replay` applies a change the GM's machine already decided.
   */
  #call(request: unknown, door = false, how: { replay?: boolean; lane?: boolean } = {}): Promise<Raw> {
    const { replay = false, lane = false } = how;
    const op = (request as { op?: unknown } | null)?.op;
    // The one permission check: what the op table says the op needs, against this session's seat. A change the GM's
    // machine already decided and logged is replayed as the GM's (`replay`), never re-judged here.
    if (replay) {
      // The replayed change moves this screen's stamps as its own op says (KR2c), or the player's screens never redraw.
      this.#touch(op);
      const r = this.#writeBoth({ op: "replay", request });
      const tell = () => this.#moved();
      r.then(tell, tell);
      return r;
    }
    const no = typeof op === "string" ? mayNot(this.#caller, op, needsOf(op)) : null;
    if (no) return Promise.resolve({ type: "error", code: "not_permitted", message: no });
    const way = doorFor(request);
    if (way === "shared" && !door) return Promise.resolve({ type: "error", code: "not_logged", message: `${String(op)} writes the shared universe: it goes through the session's write intent, never straight to the kernel` });
    const writes = typeof op !== "string" || way !== "read" || !readsOnly(op);
    if (writes) this.#touch(op);
    // A stepped job is this kernel's alone. A world worked out anew is dropped from what both kernels keep.
    const both = op === "redo_world" || (way !== "read" && touchesOf(String(op)).some((scope) => scope !== "jobs"));
    const r = this.#track(() => (both ? this.#writeBoth(request, lane) : this.#serial(() => call(this.#client, request, lane))));
    if (writes) {
      const tell = () => this.#moved();
      r.then(tell, tell);
    }
    return r;
  }

  /**
   * A read of one node of the picture (UR3): out of the one node store when it is kept under the state it rests on, else
   * from the kernel, once. `on` names the scopes of state the answer can change with (none: only the pack stack).
   * `behind` reads it ahead of need, in the picture lane. An urgent run's ask may be answered before a write already
   * queued, so it is not filed. `lane`: packed channels come as typed arrays.
   */
  #node<T extends { ok: boolean }>(kind: string, ask: object, on: readonly Scope[] | string, take: (r: Raw) => T, behind = false, lane = false): Promise<T> {
    const request = { op: kind, ...ask } as Json;
    const once = () => this.#call(request, false, { lane }).then(take);
    const key = nodeKey(kind, ask);
    const stamp = typeof on === "string" ? `${this.#stackHash}|${on}` : [this.stamp("stack"), ...on.map((s) => this.stamp(s))].join("|");
    if (this.#urgentCall > 0) return Promise.resolve(this.#nodes.kept<T>(key, stamp) ?? once());
    if (!behind) return this.#nodes.read(key, stamp, once);
    let kernel = this.#client;
    const queue = (turn: () => Promise<T>) => this.#track(() => this.#picture((k) => ((kernel = k), turn())), true);
    return this.#nodes.ahead(key, stamp, () => call(kernel, request, lane).then(take), queue);
  }

  want<T>(id: string, priority: number, read: () => Promise<T>): { answer: Promise<T | null>; drop: () => void } {
    return this.#loader.want(id, priority, read);
  }

  /** A sky read: behind every click, edit and world picture when it only feeds the backdrop (`#backdrop`), else in its turn. */
  #read(request: Json, behind: boolean | "first", lane = false): Promise<Raw> {
    return behind ? this.#track(() => this.#backdrop((k) => call(k, request, lane), behind === "first"), true) : this.#call(request, false, { lane });
  }

  flows(): readonly string[] {
    return [...this.#flows];
  }

  /** The full stack in force, bottom to top. */
  #packs(added: readonly PackDoc[] = this.#added, campaign: PackDoc | null = this.#campaign): PackDoc[] {
    return [...this.#opening, ...added, ...(campaign ? [campaign] : [])];
  }

  stack(): StackInfo {
    const of = [this.#opening, this.#added, this.#campaign, this.#stackHash] as const;
    // Copied once for each stack in force, so nobody can reach the session's own, and shared until the stack changes: it
    // is asked for all over the app at every change, and copying tens of megabytes of packs each time held a page for 12
    // of its 65 busy seconds (29 Dec 2026). Read it, never write in it.
    if (!this.#stackTold || this.#stackTold.of.some((v, i) => v !== of[i])) {
      const [opening, added, campaign] = structuredClone([this.#opening, this.#added, this.#campaign] as const);
      this.#stackTold = { of, info: { base: [...opening, ...added], added, campaign, hash: this.#stackHash } };
    }
    return this.#stackTold.info;
  }

  flowDoc(flow: string) {
    const packs = this.#packs();
    const p = providerOf(packs, flow);
    return p ? { doc: structuredClone(p.doc), pack: p.pack.id, dims: kindDims(packs, p.doc) } : undefined;
  }

  trial<T>(candidate: StackCandidate, probe: (s: Probe) => Promise<T>): Promise<TrialResult<T>> {
    if (!this.#scratch) return Promise.reject(new Error("this session has no scratch kernel for trials"));
    const client = (this.#scratchClient ??= this.#scratch());
    const added = candidate.added ?? this.#added;
    const campaign = candidate.campaign === undefined ? this.#campaign : candidate.campaign;
    const packs = this.#packs(added, campaign);
    // Serial too, so trials never interleave on the scratch kernel.
    return this.#serial(async () => {
      const st = await call(client, { op: "load_stack", packs });
      if (st.type !== "stack_loaded") {
        return { ok: false as const, report: String(st.report ?? st.message ?? ""), issues: (st.issues as string[] | undefined) ?? [] };
      }
      const info: StackInfo = { base: structuredClone([...this.#opening, ...added]), added: structuredClone([...added]), campaign: structuredClone(campaign), hash: String(st.stack_hash) };
      const p: Probe = {
        stack: () => info,
        async derive(ref) {
          const r = await call(client, deriveAsk(ref));
          return r.type === "derived" ? { ok: true as const, values: r.values as Record<string, Derived> } : { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
        },
        async nameSample(ask) {
          const r = await call(client, { op: "name_sample", ...ask } as never);
          return r.type === "names" ? { ok: true as const, value: (r as unknown as { value: import("./names.ts").NameSample }).value } : { ok: false as const, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
        },
        async packReports(pack) {
          const r = await call(client, { op: "pack_reports", ...(pack ? { pack } : {}) });
          return r.type === "pack_reports" && Array.isArray(r.reports) ? { ok: true as const, reports: r.reports as unknown[] } : { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
        },
      };
      return { ok: true as const, stack_hash: String(st.stack_hash), result: await probe(p) };
    });
  }

  async scene(scope: string, opts: SceneOptions = {}) {
    const own = audienceOf(this.seat);
    const audience = opts.audience ?? own;
    const viewOk = opts.data_view === undefined || this.#grantedViews.includes(opts.data_view);
    if (this.seat.authority !== "gm" && (audience !== own || !viewOk || opts.observe !== undefined)) {
      return { ok: false as const, message: `seat ${this.seat.label} sees only its own audience` };
    }
    const at_s = opts.at_yr === undefined ? 9_223_372_036_854_775_807n : yearsToSeconds(opts.at_yr);
    const r = await this.#call({ op: "scene", audience, scope, ...(opts.data_view ? { data_view: opts.data_view } : {}), ...(opts.observe ? { observe: opts.observe } : {}), at_s });
    if (r.type === "scene") return { ok: true as const, scene: r.scene as PlayerScene, hash: String(r.scene_hash) };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async derive(ref: DeriveRef) {
    const r = await this.#call(deriveAsk(ref));
    if (r.type === "derived") return { ok: true as const, values: r.values as Record<string, Derived>, ...(r.held ? { held: r.held as Record<string, string> } : {}) };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async flowStarts(ask: Omit<Ask<"flow_starts">, "op">) {
    const r = await this.#call({ op: "flow_starts", ...ask });
    if (r.type === "flow_starts") return { ok: true as const, result: r as unknown as FlowStartsRead };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async figures(ask: Omit<Ask<"figures">, "op">) {
    const r = await this.#call({ op: "figures", ...ask });
    if (r.type === "figures") return { ok: true as const, result: r as unknown as FiguresRead };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async ownChains(ask: Omit<Ask<"own_chains">, "op">) {
    const r = await this.#call({ op: "own_chains", ...ask });
    if (r.type === "own_chains") return { ok: true as const, rows: r.rows as import("../../contracts/src/generated/OwnRow.ts").OwnRow[] };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async startsPreview(ask: Omit<Ask<"starts_preview">, "op">) {
    const r = await this.#call({ op: "starts_preview", ...ask });
    if (r.type === "starts_previewed") return { ok: true as const, says: String(r.says), rows: r.rows as import("../../contracts/src/generated/StartsForRow.ts").StartsForRow[] };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async redoWorld(world: string) {
    const r = await this.#call({ op: "redo_world", world });
    if (r.type !== "world_redone") return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
    this.#redone.set(world, (this.#redone.get(world) ?? 0) + 1);
    // Every read of a system goes to the kernel again; the world's picture key is a new one from here on, so nothing
    // drawn from the old reads stands.
    this.#systems.clear();
    this.#touch("redo_world");
    this.#moved();
    return { ok: true as const };
  }

  async formOfBlock(ask: Omit<Ask<"form_of_block">, "op">) {
    const r = await this.#call({ op: "form_of_block", ...ask });
    if (r.type === "block_form") return { ok: true as const, result: r as unknown as BlockFormAnswer };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async checkBlock(ask: Omit<Ask<"check_block">, "op">) {
    const r = await this.#call({ op: "check_block", ...ask });
    if (r.type === "block_checked") return { ok: true as const, result: r as unknown as BlockChecked };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async editFlow(ask: Omit<Ask<"edit_flow">, "op">) {
    const r = await this.#call({ op: "edit_flow", ...ask });
    if (r.type === "flow_edited") return { ok: true as const, result: r as unknown as FlowEdited };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async tryChanges(ask: Omit<Ask<"try_changes">, "op">) {
    const r = await this.#call({ op: "try_changes", ...ask });
    if (r.type === "changes_tried") return { ok: true as const, result: r as unknown as ChangesTried };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async atoms(ids?: readonly string[]) {
    const r = await this.#call({ op: "atoms", ...(ids ? { ids: [...ids] } : {}) });
    if (r.type === "atoms") return { ok: true as const, atoms: r.atoms as AtomInfo[] };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  async explain(ref: DeriveRef, kind: string) {
    const r = await this.#call({ op: "explain", flow: ref.flow, inputs: ref.inputs, ...(ref.world ? { world: ref.world } : {}), ...(ref.at_s === undefined ? {} : { at_s: ref.at_s }), kind });
    if (r.type === "explanation") return { ok: true as const, explanation: { ...(r.explanation as Explanation), fictional: Boolean(r.fictional) } };
    return { ok: false as const, message: String(r.message ?? JSON.stringify(r)) };
  }

  [APPLIED](listener: AppliedListener): () => void {
    this.#listeners.push(listener);
    return () => {
      const i = this.#listeners.indexOf(listener);
      if (i >= 0) this.#listeners.splice(i, 1);
    };
  }

  readonly #reopened: ((opening_export: Json) => void)[] = [];
  /** Watch the universe being replaced by a kept campaign (p2p.ts only). */
  [REOPENED](listener: (opening_export: Json) => void): () => void {
    this.#reopened.push(listener);
    return () => void this.#reopened.splice(this.#reopened.indexOf(listener) >>> 0, 1);
  }

  async [MAKE_COPY](whose: Whose, since?: string): Promise<{ head: string; copy: Json; images: string[] }> {
    // Counted with the background's reads: no view of the GM's waits on it, and a press goes ahead of it. It goes ahead
    // of the GM's own queued sums: what a screen is told waits for its copy, and in its turn behind a voyage's sums the
    // players' header said the ship had arrived over 15 s late (31 Dec 2026).
    const r = await this.#track(() => this.#ahead(() => call(this.#client, { op: "audience_copy", ...whose, ...(since ? { since } : {}) } as Json)), true);
    if (r.type !== "copy_made") throw new Error(String(r.message ?? JSON.stringify(r)));
    return { head: String(r.head), copy: r.copy as Json, images: (r.images as string[] | undefined) ?? [] };
  }

  async [TAKE_COPY](copy: Json, stack?: { added: unknown[]; campaign: unknown }): Promise<{ ok: true; head: string } | { ok: false; message: string }> {
    const over = stack ? JSON.stringify([stack.added, stack.campaign]) : "";
    if (stack && over !== JSON.stringify([this.#added, this.#campaign])) {
      const [added, campaign] = JSON.parse(over) as [PackDoc[], PackDoc | null];
      const st = await this.#call({ op: "load_stack", packs: this.#packs(added, campaign) }, true);
      if (st.type !== "stack_loaded") return { ok: false, message: String(st.report ?? st.message ?? JSON.stringify(st)) };
      this.#added = added;
      this.#campaign = campaign;
      this.#flows = st.flows as string[];
      this.#stackHash = String(st.stack_hash);
    }
    const r = await this.#track(() => this.#writeBoth({ op: "take_copy", copy }));
    if (r.type !== "copy_taken") return { ok: false, message: String(r.message ?? JSON.stringify(r)) };
    this.#copyFaces = r.faces as string[];
    // Only what this change can have moved is read again: a ship's log does not redraw a world.
    this.#touch("take_copy", r.touched as Scope[]);
    this.#moved();
    return { ok: true, head: String(r.head) };
  }

  [GRANT_VIEWS](views: readonly string[]): void {
    this.#grantedViews = [...views];
  }

  /** Apply an intent the GM already applied: no seat check; the kernel runs it as the GM's (its `replay` op). */
  [REPLAY](intent: Intent): Promise<IntentResult> {
    const bad = checkIntent(intent);
    if (bad) return Promise.resolve({ status: "refused", reason: bad });
    // Replayed as the GM's (the kernel's `replay`), whoever this screen is: the GM's machine already judged it, and a
    // second GM screen replaying the host's log must not judge it again by its own role's list.
    return this.#apply(intent, true);
  }

  /** This session's seat as the one permission check sees it. */
  get #caller() {
    return { seat: this.seat.id, authority: this.seat.authority, audience: audienceOf(this.seat), roles: this.seat.roles ?? [] };
  }

  /**
   * The one intent rule (the kernel's `send_intent`, `check_only`): what `seat` sending `intent` meets. Without a
   * seat, this session's own. The GM's machine judges a player's request by naming the seat it bound that screen to;
   * nothing is written.
   */
  async judge(intent: Intent, seat?: Seat): Promise<Decision> {
    const bad = checkIntent(intent);
    if (bad) return { action: "refuse", reason: bad };
    const who = seat ?? this.seat;
    const ask = { op: "send_intent", seat: who.id, intent, at_s: intentSeconds(intent), check_only: true, ...(seat ? { for_seat: seat } : {}) };
    const r = await this.#serial(() => call(this.#client, ask as unknown as Json));
    if (r.type === "intent_sent") return r.decision as unknown as Decision;
    return { action: "refuse", reason: String(r.message ?? JSON.stringify(r)) };
  }

  async send(intent: Intent): Promise<IntentResult> {
    // A GM-authority seat never waits on the GM: the kernel judges as it carries the intent out (one call, in turn).
    if (this.seat.authority === "gm") {
      const bad = checkIntent(intent);
      return bad ? { status: "refused", reason: bad } : this.#apply(intent);
    }
    const d = await this.judge(intent);
    if (d.action === "refuse") return { status: "refused", reason: d.reason };
    if (d.action === "ask_gm") {
      this.#pending.push(intent);
      return { status: "pending", intent };
    }
    return this.#apply(intent);
  }

  // Intents apply one at a time, in the order they were sent: each one's state hash is the state after it, so two
  // sent together (a flight log entry and a tank level) must not interleave, or the players' copy replays them in a
  // different order from the one the hashes were taken in and falls out of step.
  #applying: Promise<unknown> = Promise.resolve();
  #apply(asked: Intent, replay = false): Promise<IntentResult> {
    // A chart-room card row (`a_au`, `mass_earth`) is kept as the SI fact it shows (FR1): the kernel refuses names
    // the fact table lacks.
    const intent: Intent = asked.kind === "set_value" ? { ...asked, ...factOfSceneField(asked.field, asked.value) } : asked;
    const run = this.#applying.then(async () => {
      // A change is something a person is waiting on (an edit let go, an Undo): it goes ahead of queued background reads
      // (`urgently`), or it waited behind a sweep's or the pictures' reads for tens of seconds and the screen showed the
      // old world meanwhile.
      const r = await this.urgently(() => this.#applyRaw(intent, replay));
      this.#moved();
      if (r.status === "applied") for (const l of [...this.#listeners]) l(intent, r);
      return r;
    });
    this.#applying = run.catch(() => undefined);
    return run;
  }

  /**
   * The galaxies nearby are filed by the whole state (`nearby`), yet a galaxy's name changes no sky: the state the sky
   * was read at (`on`, what it is filed by), the state that is the same sky now (`hash`) and the write count then. So
   * naming a galaxy never spends the seconds of reading the sky again.
   */
  #sky: { hash: string; on: string; era: number } | null = null;

  async #applyRaw(intent: Intent, replay = false): Promise<IntentResult> {
    const sky = this.#sky?.era === this.#era ? this.#sky : null;
    const going = this.#applyIntent(intent, replay);
    const era = this.#era;
    const r = await going;
    // Another write in between: which state is whose is not known, so the sky is read again when it is next asked for.
    const named = (intent.kind === "rename" || (intent.kind === "set_value" && intent.field === COMMON_NAME)) && isGalaxy(intent.address);
    if (sky && named && r.status === "applied" && this.#era === era) this.#sky = { on: sky.on, hash: r.state_hash, era };
    return r;
  }

  async #applyIntent(intent: Intent, replay: boolean): Promise<IntentResult> {
    this.#era++;
    // The one intent system: the kernel judges the intent and carries it out (`send_intent`). A change the GM's machine
    // already decided and logged is replayed as the GM's, never re-judged here. The stamps move as the op it carries says.
    this.#touch(carriedOp(intent));
    const sent = await this.#call({ op: "send_intent", seat: replay ? "gm" : this.seat.id, intent, at_s: intentSeconds(intent) } as unknown as Json, true, { replay });
    if (sent.type !== "intent_sent") return sent.type === "error" ? { status: "error", code: String(sent.code), message: String(sent.message) } : { status: "error", code: "unexpected", message: JSON.stringify(sent) };
    const d = sent.decision as unknown as Decision;
    if (d.action === "refuse") return { status: "refused", reason: d.reason };
    if (d.action !== "apply") return { status: "error", code: "unexpected", message: `the kernel queued ${intent.kind} for the game master` };
    // The pack stack lives in the session: a stack intent the kernel approved is loaded here.
    const r: Raw = sent.applied_by === "session" ? await this.#call(stackFor(intent, { opening: this.#opening, added: this.#added, campaign: this.#campaign }), true) : ((sent.applied ?? {}) as Raw);
    if (intent.kind === "adopt_physics" || intent.kind === "stack_packs") {
      if (r.type !== "stack_loaded") return { status: "refused", reason: String(r.report ?? r.message ?? JSON.stringify(r)) };
      if (intent.kind === "adopt_physics") this.#campaign = intent.pack === null ? null : (structuredClone(intent.pack) as unknown as PackDoc);
      else this.#added = structuredClone(intent.packs) as unknown as PackDoc[];
      this.#flows = r.flows as string[];
      this.#stackHash = String(r.stack_hash);
      const adopted = r.adopted as { event_id: string; state_hash: string } | undefined;
      if (adopted) return { status: "applied", event_id: adopted.event_id, state_hash: adopted.state_hash, affected: [this.universe.root] };
      return { status: "applied", event_id: `stack:${this.#stackHash}`, state_hash: await this.#asUrgent(() => this.stateHash()), affected: [] };
    }
    if (intent.kind === "scan_toggle" && r.type === "scan_toggled")
      return { status: "applied", event_id: String(r.event_id), state_hash: String(r.state_hash), affected: [intent.address], view: (r.view as string | null) ?? null };
    if (intent.kind === "grant" && r.type === "granted")
      return { status: "applied", event_id: String(r.event_id), state_hash: String(r.state_hash), affected: [intent.address], view: (r.view as string | null) ?? null };
    if (intent.kind === "adopt" && r.type === "adopted") {
      const a = r as unknown as Adopted;
      this.#adopted = a;
      return { status: "applied", event_id: a.events[0] ?? `adopt:${a.state_hash}`, state_hash: a.state_hash, affected: a.systems };
    }
    if (r.type === "authored")
      return { status: "applied", event_id: String(r.event_id), state_hash: String(r.state_hash), affected: r.affected as string[] };
    if (intent.kind === "write" && r.type !== "error") {
      const ask = intent.ask as { construct?: string; address?: string; system?: string; body?: string };
      const address = String(ask.construct ?? ask.address ?? ask.system ?? ask.body ?? "");
      const state_hash = String(r.state_hash ?? (await this.#asUrgent(() => this.stateHash())));
      return { status: "applied", event_id: String(r.event_id ?? r.change_id ?? r.branch ?? `${intent.op}:${state_hash}`), state_hash, affected: address ? [address] : [], reply: r as Record<string, Json> };
    }
    if ((intent.kind === "set_known" || intent.kind === "undo_known") && (r.type === "known_set" || r.type === "known_undone"))
      return { status: "applied", event_id: String(r.undo ?? r.event_id ?? ""), state_hash: String(r.state_hash ?? (await this.#asUrgent(() => this.stateHash()))), affected: intent.kind === "set_known" ? [intent.address] : [] };
    if (r.type === "error") return { status: "error", code: String(r.code), message: String(r.message) };
    return { status: "error", code: "unexpected", message: JSON.stringify(r) };
  }

  async history(address: string, opts: { changes?: boolean } = {}): Promise<HistoryEvent[]> {
    const r = await this.#call({ op: "history", address, ...(opts.changes ? { changes: true } : {}) });
    if (r.type !== "history") return [];
    return (r.events as { id: string; kind: string; occurred_at_s: number; evidence: string; subject: string[]; changes?: HistoryEvent["changes"] }[]).map((e) => ({
      id: e.id,
      kind: e.kind,
      at_yr: secondsToYears(e.occurred_at_s),
      evidence: e.evidence,
      subject: e.subject,
      ...(e.changes ? { changes: e.changes } : {}),
    }));
  }

  async stateHash(at_yr?: number): Promise<string> {
    const at_s = at_yr === undefined ? 9_223_372_036_854_775_807n : yearsToSeconds(at_yr);
    const r = await this.#call({ op: "state_hash", at_s });
    return r.type === "state_hash" ? String(r.hash) : "";
  }

  async openBranch(label: string): Promise<{ ok: true; branch: string } | { ok: false; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, message: "only the game master opens a what-if branch" };
    const r = await this.#call({ op: "branch", label });
    return r.type === "branch_opened" ? { ok: true, branch: String(r.branch) } : { ok: false, message: String(r.message ?? JSON.stringify(r)) };
  }

  async branchSend(branch: string, intent: Intent): Promise<IntentResult> {
    if (this.seat.authority !== "gm") return { status: "refused", reason: "only the game master edits a what-if branch" };
    if (intent.kind !== "set_value") return { status: "refused", reason: "a what-if branch takes value edits only" };
    const bad = checkIntent(intent);
    if (bad) return { status: "refused", reason: bad };
    const kept = factOfSceneField(intent.field, intent.value);
    const edit = { address: intent.address, field: kept.field, value: kept.value, occurred_at_s: yearsToSeconds(intent.at_yr), impossible: intent.impossible ?? false };
    const r = await this.#call({ op: "branch_set", branch, edit } as unknown as Json);
    if (r.type === "authored") return { status: "applied", event_id: String(r.event_id), state_hash: String(r.state_hash), affected: r.affected as string[] };
    return { status: "error", code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async branchStateHash(branch: string, at_yr?: number): Promise<string> {
    const at_s = at_yr === undefined ? 9_223_372_036_854_775_807n : yearsToSeconds(at_yr);
    const r = await this.#call({ op: "branch_state_hash", branch, at_s });
    return r.type === "state_hash" ? String(r.hash) : "";
  }

  async bodyResult(system: string, body: string, key: string, branch?: string): Promise<number | null> {
    if (this.seat.authority !== "gm") return null;
    const r = await this.#call({ op: "body_result", system, body, key, ...(branch ? { branch } : {}) });
    if (r.type !== "body_result") return null;
    return typeof r.value === "number" ? r.value : typeof r.value === "boolean" ? (r.value ? 1 : 0) : null;
  }

  async discardBranch(branch: string): Promise<boolean> {
    const r = await this.#call({ op: "discard", branch });
    return r.type === "discarded";
  }

  /**
   * Read a V3 save (the text of a starmap.json or system.json) into facts and a difference report.
   * Pure: nothing is written to the open universe. `reconstruct` (1 to 64) also solves candidate histories.
   */
  async importV3(save: string, opts: { universe_id?: string; reconstruct?: number } = {}): Promise<{ ok: true; result: V3Imported } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master imports saves" };
    const r = await this.#call({ op: "import_v3", save, ...(opts.universe_id ? { universe_id: opts.universe_id } : {}), ...(opts.reconstruct ? { reconstruct: opts.reconstruct } : {}) });
    return r.type === "v3_imported" ? { ok: true, result: r as unknown as V3Imported } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** One system through the formation pipeline. Pure: nothing is written to the open universe. */
  async runFormation(req: FormationRequest): Promise<{ ok: true; result: FormationRan } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master generates systems" };
    const r = await this.#readOrWrite({ op: "run_formation", ...req });
    return r.type === "formation_ran" ? { ok: true, result: r as unknown as FormationRan } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /**
   * Age a system forward on a branch of its own (T2). The main line does not move until the branch is committed.
   * `also_s`: dates to have a step at besides the run's own, seconds after the star's birth (a film's pictures).
   */
  async lookAhead(system: SystemSpec, target_myr: number, also_s?: readonly number[]): Promise<{ ok: true; result: LookedAhead } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master looks ahead" };
    // A write (it opens a branch of the chronicle): logged, so a player's kernel opens the same look-ahead at the same
    // point and keeping it replays to the same state.
    const w = await this.#write("look_ahead", { system: JSON.parse(JSON.stringify(system)) as Json, target_myr, ...(also_s?.length ? { settings: { ...((await this.settings(["time"])).time as Record<string, Json>), also_s: [...also_s] } } : {}) });
    if (!w.ok) return w;
    if (w.reply.type !== "looked_ahead") return { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
    const result = w.reply as unknown as LookedAhead;
    return { ok: true, result: { ...result, shed: await this.#shedIn(result, system.star_address) } };
  }

  /** What the star throws off as it dies, at each snapshot from then until the kernel says it has faded away. */
  async #shedIn(r: LookedAhead, star: string): Promise<Record<number, ShedShell>> {
    const out: Record<number, ShedShell> = {};
    let early_s: number | null = null;
    for (const { i, at_s, from_m, planetary } of shedAsks(r, star)) {
      const read = async (at: number) => {
        const n = await this.#call({ op: "read_nebulae", at_s: at, planetary } as Json);
        const d = n.type === "nebulae_read" ? (n as unknown as { nebulae: Parameters<typeof shedShell>[2][] }).nebulae[0] : undefined;
        return d ? shedShell(star, at_s, d) : null;
      };
      // How long the gas took from the middle to the star's surface, at the speed the kernel gives it.
      if (early_s === null) {
        const speed = (await read(at_s))?.speed_m_s ?? 0;
        early_s = speed > 0 ? from_m / speed : 0;
      }
      const shell = await read(at_s + early_s);
      if (!shell) break;
      out[i] = shell;
    }
    return out;
  }

  /**
   * Keep a look-ahead as history; with `move_now_myr`, the campaign's now moves on to the date the star is that old.
   * The star's birth stays: every screen's clock moves to the same date, and a birth moved back too aged it twice.
   * `write_back` also writes the aged star and surviving orbits as one `time.aged` event.
   */
  async commitLookAhead(branch: string, move_now_myr?: number, write_back?: boolean): Promise<{ ok: true; event_id: string; state_hash: string; aged_event?: string; aged_at_myr?: number } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master keeps a look-ahead" };
    const w = await this.#write("commit_look_ahead", { branch, ...(move_now_myr !== undefined ? { accept: "campaign_now", move_now_myr } : {}), ...(write_back ? { write_back: true } : {}) });
    if (!w.ok) return w;
    const r = w.reply;
    if (r.type !== "committed") return { ok: false, code: "unexpected", message: JSON.stringify(r) };
    return { ok: true, event_id: String(r.event_id), state_hash: String(r.state_hash), ...(r.aged_event ? { aged_event: String(r.aged_event), aged_at_myr: Number(r.aged_at_myr) } : {}) };
  }

  async adopt(source: { import_v3: string } | { formation: FormationRequest }, occurred_at_s?: number): Promise<{ ok: true; result: Adopted } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master adds systems to the universe" };
    // Through the intent path, so players' screens replay it (and a kept log holds it).
    // Plain data: a caller's reactive object would not survive the copy every applied intent makes for the log.
    const plain = JSON.parse(JSON.stringify(source)) as { import_v3: string } | { formation: Json };
    const res = await this.#apply({ kind: "adopt", source: plain, ...(occurred_at_s !== undefined ? { occurred_at_s } : {}) });
    const got = this.#adopted;
    this.#adopted = null;
    if (res.status === "applied" && got) return { ok: true, result: got };
    return { ok: false, code: res.status === "error" ? res.code : res.status, message: res.status === "error" ? res.message : res.status === "refused" ? res.reason : "not applied" };
  }

  async readWorldStack(by: { body?: string; stack?: unknown; branch?: string }): Promise<{ ok: true; result: WorldStackRead } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_world_stack", ...(by.body ? { body: by.body } : {}), ...(by.stack ? { stack: by.stack as Json } : {}), ...(by.branch ? { branch: by.branch } : {}) });
    return r.type === "world_stack_read" ? { ok: true, result: r as unknown as WorldStackRead } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  // The one world a player seat may read the ground of, while the table watches its landing.
  #landing: { system: string; body: string } | null = null;
  grantLanding(g: { system: string; body: string } | null): void {
    this.#landing = g ? { system: g.system, body: g.body } : null;
  }
  // The upper levels a players' seat may read while it plays a travelogue the GM sent (TL5): Alex, 14 Dec 2026, "Yes,
  // for the sent journey only". Nothing else of the universe's galaxies opens to a seat.
  #journey = false;
  grantJourney(on: boolean): void {
    this.#journey = on;
  }
  #mayChart(): boolean {
    return this.seat.authority === "gm" || this.#journey;
  }
  // The worlds whose faces this seat's own audience knows: the GM's machine says so with its copy.
  #copyFaces: readonly string[] = [];
  async openFaces(system: string): Promise<string[]> {
    return this.#copyFaces.filter((a) => a === system || a.startsWith(`${system}/`));
  }
  /** The face of a world: its landing's, or one its audience knows. Going down to its ground needs the landing. */
  #maySeeFace(system: string, body: string): boolean {
    return this.#mayLand(system, body) || (body.startsWith(`${system}/`) && this.#copyFaces.includes(body));
  }
  #mayLand(system: string, body: string): boolean {
    return this.seat.authority === "gm" || (this.#landing !== null && this.#landing.system === system && this.#landing.body === body);
  }

  async pictureKey(system: string, body: string, branch?: string): Promise<string | undefined> {
    if (this.seat.authority !== "gm") return undefined;
    const rs = await this.resolvedSystem(system, undefined, branch);
    if (!rs.ok) return undefined;
    const k = (rs.result.surfaces as { address?: string; kept?: { picture?: unknown } }[]).find((x) => x.address === body)?.kept?.picture;
    const again = this.#redone.get(body);
    return typeof k === "string" ? (again ? `${k}|redone ${again}` : k) : undefined;
  }

  /**
   * A world's level-0 ground, kept under what its picture is drawn from (KR2c): the kernel's picture key for the world
   * and the season it is drawn for (`season`, the caller's season key, ground-season.ts; without one, the campaign's now),
   * so an edit elsewhere in the universe keeps it. A what-if's world goes by its own key on that line (ED17); a seat
   * that cannot read the system keeps its world under the state hash as before.
   */
  async surfaceTiles(system: string, body: string, branch?: string, season?: string): Promise<SurfaceAnswer> {
    if (branch !== undefined ? this.seat.authority !== "gm" : !this.#maySeeFace(system, body)) return { ok: false, code: "not_gm", message: "only the game master reads surface tiles" };
    const picture = await this.pictureKey(system, body, branch);
    const when = picture === undefined ? "" : (season ?? (await this.campaignNow().then((n) => (n.ok ? String(n.at_s ?? "present") : ""))));
    const state = picture !== undefined ? `picture|${picture}|${when}` : `${this.#stackHash}|${branch !== undefined ? await this.branchStateHash(branch) : await this.stateHash()}`;
    const key = `${branch ?? ""}|${system}|${body}`;
    const hit = this.#ground.get(key);
    if (hit && hit.state === state) {
      // Most recently asked last, so the oldest asked goes first.
      this.#ground.delete(key);
      this.#ground.set(key, hit);
      return hit.answer;
    }
    const answer = this.#readGround(system, body, branch);
    this.#ground.delete(key);
    const entry: { state: string; answer: Promise<SurfaceAnswer>; tiles?: readonly SurfaceTile[] } = { state, answer };
    this.#ground.set(key, entry);
    while (this.#ground.size > this.#groundKeep) this.#ground.delete(this.#ground.keys().next().value!);
    // A refusal is not kept: the next ask tries again.
    void answer.then((r) => {
      if (!r.ok) return void (this.#ground.get(key)?.answer === answer && this.#ground.delete(key));
      entry.tiles = r.tiles;
      trimGround();
    });
    return answer;
  }

  *#groundTiles(): Iterable<SurfaceTile> {
    for (const e of this.#ground.values()) if (e.tiles) yield* e.tiles;
  }

  /** Let the world asked for longest ago go, unless only the last few are left. */
  #giveGround(): boolean {
    if (this.#ground.size <= GROUND_LEAST) return false;
    return this.#ground.delete(this.#ground.keys().next().value!);
  }

  /**
   * A world's level-0 ground, coarse (`samples` a side, 32 by default): a quick first picture of the same ground the
   * full read gives, drawn while that read runs (Mars's first picture about 1.2 s natively instead of 2.7 s, half a MB
   * instead of 12). One ask, tiles alone, in the world picture lane; the world's surface record from the system read
   * the session already holds. Not kept: the full read follows it.
   */
  async coarseGround(system: string, body: string, samples = 32, branch?: string): Promise<SurfaceAnswer> {
    if (!this.#maySeeFace(system, body)) return { ok: false, code: "not_gm", message: "only the game master reads surface tiles" };
    const face = (f: number) => ({ body, face: f, level: 0, x: 0, y: 0, samples });
    const r = await this.#track(() => this.#picture((k) => call(k, { op: "resolved_system", system, tiles_only: true, tiles: [0, 1, 2, 3, 4, 5].map(face), packed: true, ...(branch ? { branch } : {}) }, true)), true);
    if (r.type !== "system_resolved") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const x = r as unknown as { tiles?: SurfaceTile[]; refused?: Json[] };
    // No ground to show (a giant's decks are read whole; a world with no atlas): no record read either.
    if (!x.tiles?.length) return { ok: true, tiles: [], refused: x.refused ?? [] };
    const rs = this.seat.authority === "gm" ? await this.resolvedSystem(system, undefined, branch) : null;
    const record = rs?.ok ? (rs.result.surfaces as { address?: string; regime_label?: string; kind?: string }[]).find((s2) => s2.address === body) : undefined;
    const tiles = (x.tiles ?? []).map((t) => unpackTile(t as unknown as Record<string, unknown>));
    return { ok: true, tiles, refused: x.refused ?? [], regime: record?.regime_label, ...(record ? { record: record as unknown as Json } : {}), ...(record?.kind ? { kind: record.kind } : {}) };
  }

  /** How many worlds' level-0 ground the session holds now (tests and the performance readout). */
  get groundKept(): number {
    return this.#ground.size;
  }

  keepGround(worlds: number): void {
    this.#groundKeep = Math.max(GROUND_KEEP, Math.floor(worlds));
  }

  groundStage(system: string, body: string): "waiting" | "half" | undefined {
    return this.#groundStages.get(`${system}|${body}`);
  }

  async #readGround(system: string, body: string, branch?: string): Promise<SurfaceAnswer> {
    if (branch !== undefined) return this.#readGroundHalves(system, body, branch);
    const at = `${system}|${body}`;
    this.#groundStages.set(at, "waiting");
    try {
      return await this.#readGroundHalves(system, body, undefined, () => this.#groundStages.set(at, "half"));
    } finally {
      this.#groundStages.delete(at);
    }
  }

  async #readGroundHalves(system: string, body: string, branch?: string, halfway?: () => void): Promise<SurfaceAnswer> {
    const on = branch !== undefined ? { branch } : {};
    // A picture read, in two halves behind every other read (`#picture`): a world whose ground must be built afresh
    // (after an edit, about 0.75 s a face natively) holds up a system read for half a world at most, never the whole.
    // The first half comes with the system answer, for the world's surface record; the second is tiles alone (the
    // full answer's tiles byte for byte, kernel test `tiles_alone_are_the_full_answers_tiles`). Halves, not single
    // faces: each ask carries a system resolve of its own (about 0.1 s natively).
    const face = (f: number) => ({ body, face: f, level: 0, x: 0, y: 0 });
    const first = await this.#track(() => this.#picture((k) => call(k, { op: "resolved_system", system, tiles: [0, 1, 2].map(face), packed: true, ...on }, true)), true);
    if (first.type !== "system_resolved") return { ok: false, code: String(first.code ?? "unexpected"), message: String(first.message ?? JSON.stringify(first)) };
    const x = first as unknown as { tiles?: SurfaceTile[]; refused?: Json[]; surfaces?: { address: string; regime_label?: string; kind?: string }[] };
    // Tiles come packed (KR5, about a quarter less text and kernel time), their channels as raw bytes on the binary lane
    // (OT2), and are unpacked to typed arrays of the same numbers here.
    const tiles = (x.tiles ?? []).map((t) => unpackTile(t as unknown as Record<string, unknown>));
    const refused = [...(x.refused ?? [])];
    halfway?.();
    const r = await this.#track(() => this.#picture((k) => call(k, { op: "resolved_system", system, tiles_only: true, tiles: [3, 4, 5].map(face), packed: true, ...on }, true)), true);
    if (r.type !== "system_resolved") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const y = r as unknown as { tiles?: SurfaceTile[]; refused?: Json[] };
    tiles.push(...(y.tiles ?? []).map((t) => unpackTile(t as unknown as Record<string, unknown>)));
    refused.push(...(y.refused ?? []));
    const record = x.surfaces?.find((s2) => s2.address === body);
    // The world's whole surface record rides along. Its `kind` is the outermost
    // layer (solid, ice-shell, ocean, lava, cloud-deck, small-body): a cloud deck has no ground to draw.
    return { ok: true, tiles, refused, regime: record?.regime_label, ...(record ? { record: record as unknown as Json } : {}), ...(record?.kind ? { kind: record.kind } : {}) };
  }

  async referenceTiles(body: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: Json[]; regime?: string } | { ok: false; code: string; message: string }> {
    const tiles = [0, 1, 2, 3, 4, 5].map((face) => ({ face, level: 0, x: 0, y: 0 }));
    const r = await this.#call({ op: "reference_tiles", body, tiles });
    if (r.type !== "reference_tiles") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const x = r as unknown as { tiles?: SurfaceTile[]; refused?: Json[]; regime_label?: string };
    return { ok: true, tiles: x.tiles ?? [], refused: x.refused ?? [], regime: x.regime_label };
  }

  async surfaceTilesAt(system: string, body: string, keys: readonly { face: number; level: number; x: number; y: number }[], branch?: string): Promise<{ ok: true; tiles: SurfaceTile[]; refused: { face: number; level: number; x: number; y: number; why: string }[] } | { ok: false; code: string; message: string }> {
    if (!this.#maySeeFace(system, body)) return { ok: false, code: "not_gm", message: "only the game master reads surface tiles" };
    // Tiles alone (PQ0): the full answer rebuilt every world's surface record and sent about 7 MB with each batch.
    const r = await this.#track(() => this.#picture((kernel) => call(kernel, { op: "resolved_system", system, tiles_only: true, tiles: keys.map((k) => ({ body, face: k.face, level: k.level, x: k.x, y: k.y })), packed: true, ...(branch ? { branch } : {}) }, true)), true);
    if (r.type !== "system_resolved") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const x = r as unknown as { tiles?: SurfaceTile[]; refused?: { face: number; level: number; x: number; y: number; why: string }[] };
    return { ok: true, tiles: (x.tiles ?? []).map((t) => unpackTile(t as unknown as Record<string, unknown>)), refused: x.refused ?? [] };
  }

  async surfaceLandmarks(system: string, body: string, limit = 60, branch?: string): Promise<{ ok: true; landmarks: import("./landing.ts").Landmark[]; total: number } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master surveys a world" };
    const r = await this.#call({ op: "survey_surface", system, body, quick: true, limit, ...(branch ? { branch } : {}) });
    if (r.type !== "surface_surveyed") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const reg = (r as unknown as { survey?: { register?: { features?: import("./landing.ts").Landmark[]; features_total?: number } } }).survey?.register;
    return { ok: true, landmarks: reg?.features ?? [], total: reg?.features_total ?? 0 };
  }

  async surveyCaves(ask: { system: string; body: string; lat_deg: number; lon_deg: number; radius_km?: number; branch?: string }): Promise<{ ok: true; caves: Json } | { ok: false; code: string; message: string }> {
    if (!this.#mayLand(ask.system, ask.body)) return { ok: false, code: "not_gm", message: "only the game master surveys a world's caves" };
    const r = await this.#call({ op: "survey_caves", system: ask.system, body: ask.body, quick: true, lat_deg: ask.lat_deg, lon_deg: ask.lon_deg, ...(ask.radius_km ? { radius_km: ask.radius_km } : {}), ...(ask.branch ? { branch: ask.branch } : {}) });
    return r.type === "caves_surveyed" ? { ok: true, caves: ((r as unknown as { caves: { caves?: Json } }).caves.caves ?? null) as Json } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async recordCaves(ask: { system: string; body: string; lat_deg?: number; lon_deg?: number; branch?: string }): Promise<{ ok: true; caves: import("./record-caves.ts").RecordCave[] } | { ok: false; code: string; message: string }> {
    const gm = this.seat.authority === "gm";
    if (!this.#mayLand(ask.system, ask.body) || (!gm && ask.lat_deg === undefined)) return { ok: false, code: "not_gm", message: "only the game master reads which caves a world is known for" };
    const site = ask.lat_deg === undefined || ask.lon_deg === undefined ? {} : { lat_deg: ask.lat_deg, lon_deg: ask.lon_deg };
    // The search takes seconds the first time, so it goes behind everything else, the sky too, whoever asks. Once it is
    // made, the ground at a site asks with the ground's own pictures: its rock is one of them.
    const world = `${ask.branch ?? ""}|${ask.system}|${ask.body}`;
    const read = (k: KernelClient) => call(k, { op: "record_caves", system: ask.system, body: ask.body, quick: true, ...site, ...(ask.branch ? { branch: ask.branch } : {}) }, true);
    const r = await this.#track(() => (this.#searched.has(world) ? this.#picture(read) : this.#search(read)), true);
    if (r.type !== "record_caves_found") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    this.#searched.add(world);
    const caves = (r as unknown as { found: { caves?: import("./record-caves.ts").RecordCave[] } }).found.caves ?? [];
    if (gm) return { ok: true, caves };
    return { ok: true, caves: cavesForPlayers(caves) };
  }

  async groundCharacter(ask: GroundCharacterAsk): Promise<{ ok: true; ground: GroundCharacterRead } | { ok: false; code: string; message: string }> {
    if (!this.#mayLand(ask.system, ask.body)) return { ok: false, code: "not_gm", message: "only the game master reads a world's ground" };
    const r = await this.#call({ op: "read_ground_character", system: ask.system, body: ask.body, quick: true, packed: true, tiles: ask.tiles as unknown as Json, ...(ask.site ? { site: ask.site as unknown as Json } : {}), ...(ask.branch ? { branch: ask.branch } : {}) }, false, { lane: true });
    return r.type === "ground_read" ? { ok: true, ground: (r as unknown as { ground: GroundCharacterRead }).ground } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async livingCover(ask: import("./living.ts").LivingCoverAsk): Promise<{ ok: true; living: import("./living.ts").LivingRead } | { ok: false; code: string; message: string }> {
    if (!this.#mayLand(ask.system, ask.body)) return { ok: false, code: "not_gm", message: "only the game master reads what grows on a world" };
    // A picture's read, as the ground tiles it is laid on are.
    const r = await this.#track(() => this.#picture((k) => call(k, { op: "read_living_cover", system: ask.system, body: ask.body, packed: true, tiles: ask.tiles as unknown as Json, ...ask.under, ...(ask.branch ? { branch: ask.branch } : {}) }, true)), true);
    return r.type === "living_read" ? { ok: true, living: unpackLiving((r as unknown as { living: Record<string, unknown> }).living) } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async planAscent(ask: import("./launching.ts").AscentAsk): Promise<{ ok: true; plan: import("./launching.ts").AscentPlan } | { ok: false; code: string; message: string }> {
    if (!this.#mayLand(ask.system, ask.body)) return { ok: false, code: "not_gm", message: "only the game master plans a climb against a world's full record" };
    const r = await this.#call({ op: "plan_ascent", quick: true, ...(ask as unknown as Record<string, Json>) });
    return r.type === "ascent_planned" ? { ok: true, plan: (r as unknown as { ascent: import("./launching.ts").AscentPlan }).ascent } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async floatCraft(ask: import("./floating.ts").FloatAsk): Promise<{ ok: true; plan: import("./floating.ts").FloatPlan } | { ok: false; code: string; message: string }> {
    if (!this.#mayLand(ask.system, ask.body)) return { ok: false, code: "not_gm", message: "only the game master floats a craft against a world's full record" };
    const r = await this.#call({ op: "float_craft", quick: true, ...(ask as unknown as Record<string, Json>) });
    return r.type === "craft_floated" ? { ok: true, plan: (r as unknown as { float: import("./floating.ts").FloatPlan }).float } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async planDescent(ask: { system: string; body: string; lat_deg: number; lon_deg: number; lander: string | Record<string, unknown>; deck?: import("./landing.ts").LandingDeck; rough?: import("./landing.ts").RoughAir[]; blast?: import("./landing.ts").LandingBlast; branch?: string }): Promise<{ ok: true; plan: import("./landing.ts").DescentPlan } | { ok: false; code: string; message: string }> {
    if (!this.#mayLand(ask.system, ask.body)) return { ok: false, code: "not_gm", message: "only the game master plans a descent against a world's full record" };
    const r = await this.#call({ op: "plan_descent", system: ask.system, body: ask.body, quick: true, lander: ask.lander as Json, lat_deg: ask.lat_deg, lon_deg: ask.lon_deg, ...(ask.deck ? { deck: ask.deck as unknown as Json } : {}), ...(ask.rough ? { rough: ask.rough as unknown as Json } : {}), ...(ask.blast ? { blast: ask.blast as unknown as Json } : {}), ...(ask.branch ? { branch: ask.branch } : {}) });
    return r.type === "descent_planned" ? { ok: true, plan: (r as unknown as { descent: import("./landing.ts").DescentPlan }).descent } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async fuelLoads(trip: FuelTrip, loads: Parameters<typeof fuelRequest>[1]): Promise<FuelAnswer> {
    if (!this.#mayLand(trip.system, trip.body)) return { ok: false, code: "not_gm", message: "only the game master weighs fuel loads against a world's full record" };
    const r = await this.#call(fuelRequest(trip, loads));
    const got = (r.type === "ascent_planned" ? r.ascent : r.type === "descent_planned" ? r.descent : null) as { fuelling?: FuelLoads } | null;
    return got?.fuelling ? { ok: true, loads: got.fuelling } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async planHop(ask: import("./hop.ts").HopAsk): Promise<{ ok: true; plan: import("./hop.ts").HopPlan } | { ok: false; code: string; message: string }> {
    // The ground between two places is the whole record's: what a player has not been shown could be told from it.
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master plans a hop against a world's full record" };
    const { to, craft, ...rest } = ask;
    const r = await this.#call({ op: "plan_hop", ...rest, quick: true, craft: craft as Json, ...(to ? { to_lat_deg: to.lat_deg, to_lon_deg: to.lon_deg } : {}) });
    return r.type === "hop_planned" ? { ok: true, plan: (r as unknown as { hop: import("./hop.ts").HopPlan }).hop } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A whole visit to a place on a world, down with its cargo and back up again (LA10, kernel `plan_visit`); GM only. */
  async planVisit(ask: import("./hop.ts").VisitAsk): Promise<{ ok: true; visit: import("./hop.ts").VisitPlan } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master plans a visit against a world's full record" };
    const r = await this.#call({ op: "plan_visit", quick: true, ...(ask as unknown as Record<string, Json>) });
    return r.type === "visit_planned" ? { ok: true, visit: (r as unknown as { visit: import("./hop.ts").VisitPlan }).visit } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async surveyClimate(system: string, body: string, opts?: { places?: number; under?: import("./living.ts").DateUnder; branch?: string }): Promise<{ ok: true; climate: import("./climate.ts").ClimateSummary; places?: import("./landing.ts").Landmark[]; ores?: import("./resources.ts").OrePlace[] } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master surveys a world" };
    // quick: the Orbit level, the same world the globe shows. The register (a kept reading of the same atlas) only when
    // the planet map wants its places: the climate and heat panels read none.
    const places = Math.max(0, Math.round(opts?.places ?? 0));
    const r = await this.#call({ op: "survey_surface", system, body, quick: true, limit: Math.max(1, places), register: places > 0, ...opts?.under, ...(opts?.branch ? { branch: opts.branch } : {}) });
    if (r.type !== "surface_surveyed") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const sv = (r as unknown as { survey?: { climate?: import("./climate.ts").ClimateSummary; register?: { features?: import("./landing.ts").Landmark[]; renames?: { feature: string; name: string; restore?: boolean }[] }; holdings?: { places?: import("./resources.ts").OrePlace[] } } }).survey;
    const c = sv?.climate;
    if (!c) return { ok: false, code: "no_climate", message: "this world has no climate in its survey" };
    if (!places) return { ok: true, climate: c };
    // A typed or GM name (the register's renames, latest last) is the name shown.
    const named = new Map<string, string | null>();
    for (const x of sv?.register?.renames ?? []) named.set(x.feature, x.restore ? null : x.name);
    const list = (sv?.register?.features ?? []).map((f) => {
      const n = named.get(f.id);
      return n ? { ...f, name: n } : f;
    });
    return { ok: true, climate: c, places: list, ores: sv?.holdings?.places ?? [] };
  }

  async surveyHeat(system: string, body: string, branch?: string): Promise<{ ok: true; envelope: import("./heat-flow.ts").HeatEnvelope; sunlight: import("./heat-flow.ts").Sunlight | null } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master surveys a world" };
    // The same quick survey the climate reads (cached by the kernel): its envelope carries the core history.
    const r = await this.#call({ op: "survey_surface", system, body, quick: true, limit: 1, register: false, ...(branch ? { branch } : {}) });
    if (r.type !== "surface_surveyed") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const sv = (r as unknown as { survey?: { envelope?: import("./heat-flow.ts").HeatEnvelope; climate?: { sunlight?: import("./heat-flow.ts").Sunlight } } }).survey;
    const e = sv?.envelope;
    // The climate's sunlight books (HV2a) are the outside half; a world with no climate has none.
    return e ? { ok: true, envelope: e, sunlight: sv?.climate?.sunlight ?? null } : { ok: false, code: "no_envelope", message: "this world has no envelope in its survey" };
  }

  /** The open universe as a document to keep (kernel `export_chronicle`, `sse.chronicle-export/1`); GM only. Open branches are not in it. */
  async exportChronicle(): Promise<{ ok: true; export: Json } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master saves the campaign" };
    const r = await this.#call({ op: "export_chronicle" });
    // Packed (chronicle-pack.ts): every save, file and handover to players carries the events once, as bytes.
    return r.type === "chronicle_exported" ? { ok: true, export: packExport((r as unknown as { export: Json }).export) } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /**
   * Replace the open universe with a kept one (kernel `import_chronicle`).
   * `stack_matches` false: the packs loaded now differ from the ones it was
   * saved with; the caller warns. A player's screen uses this to start from
   * the GM's reopened campaign.
   */
  async importChronicle(doc: Json): Promise<{ ok: true; state_hash: string; events: number; stack_matches: boolean; made_build?: string; made_epoch?: number } | { ok: false; code: string; message: string }> {
    let kernelForm: Json;
    try {
      kernelForm = unpackExport(doc);
    } catch (e) {
      return { ok: false, code: "bad_export", message: (e as Error).message };
    }
    const r = await this.#call({ op: "import_chronicle", export: kernelForm });
    if (r.type !== "chronicle_imported") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const x = r as unknown as { state_hash: string; events: number | unknown[]; stack_matches: boolean; made_build?: string; made_epoch?: number };
    // A new universe in place of the old: whoever follows this one (the GM host) starts again from it.
    for (const l of [...this.#reopened]) l(doc);
    return {
      ok: true,
      state_hash: String(x.state_hash),
      events: Array.isArray(x.events) ? x.events.length : Number(x.events),
      stack_matches: x.stack_matches !== false,
      ...(typeof x.made_build === "string" ? { made_build: x.made_build } : {}),
      ...(typeof x.made_epoch === "number" ? { made_epoch: x.made_epoch } : {}),
    };
  }

  async planRoute(ask: import("./route.ts").RouteAsk): Promise<{ ok: true; plan: import("./route.ts").RoutePlan } | { ok: false; code: string; message: string }> {
    if (ask.system !== undefined && this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master plans against a system's full record; players plan from what they know" };
    const r = await this.#call({ op: "plan_route", ...ask });
    return r.type === "route_planned" ? { ok: true, plan: (r as unknown as { plan: import("./route.ts").RoutePlan }).plan } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async logFlight(ask: { construct: string; at_s: number } & ({ piece: Json } | { event: Json } | { name?: string; about?: string } | { withdraw: string })): Promise<{ ok: true; event_id: string; seeded: string[]; notes: string[] } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "flight logs are written on the game master's machine" };
    const w = await this.#write("log_flight", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    const r = w.reply;
    return r.type === "flight_logged" ? { ok: true, event_id: String(r.event_id), seeded: (r.seeded as string[]) ?? [], notes: (r.notes as string[]) ?? [] } : { ok: false, code: "unexpected", message: JSON.stringify(r) };
  }

  async attachCraft(ask: Parameters<ViewSession["attachCraft"]>[0]): ReturnType<ViewSession["attachCraft"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "craft are joined on the game master's machine" };
    // The game master's word that they are together: the record says so, however far apart their logs had them.
    const w = await this.#write("mount_construct", { ...ask, authored: true, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "construct_mounted" ? { ok: true, notes: (w.reply.notes as string[]) ?? [] } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async pointCraft(ask: Parameters<ViewSession["pointCraft"]>[0]): ReturnType<ViewSession["pointCraft"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "craft are pointed on the game master's machine" };
    const w = await this.#write("point_construct", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "construct_pointed" ? { ok: true } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async lineCraft(ask: Parameters<ViewSession["lineCraft"]>[0]): ReturnType<ViewSession["lineCraft"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "lines are let out on the game master's machine" };
    const w = await this.#write("line_construct", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "line_worked" ? { ok: true, figures: w.reply.figures as unknown as import("./ships.ts").PairFigures, notes: (w.reply.notes as string[]) ?? [] } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async movePropellant(ask: Parameters<ViewSession["movePropellant"]>[0]): ReturnType<ViewSession["movePropellant"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "propellant is moved on the game master's machine" };
    const w = await this.#write("transfer_propellant", { ...ask, authored: true, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    const left = (x: unknown) => Number((x as { t?: number } | undefined)?.t);
    return w.reply.type === "propellant_transferred" ? { ok: true, from_t: left(w.reply.from), to_t: left(w.reply.to) } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async doorsOf(ask: { address: string; visitor?: string; at_s: number }): ReturnType<NonNullable<ViewSession["doorsOf"]>> {
    const r = await this.#call({ op: "doors_of", ...ask, at_s: Math.round(ask.at_s) } as Json);
    return r.type === "doors_are" ? { ok: true, doors: r.doors as unknown as import("./ships.ts").DoorThere[] } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async askDoor(ask: { address: string; door: string; open: boolean; visitor?: string; through_s?: number; at_s: number }): ReturnType<NonNullable<ViewSession["askDoor"]>> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master opens and shuts doors" };
    const w = await this.#write("ask_door", { ...ask, ...(ask.through_s === undefined ? {} : { through_s: Math.ceil(ask.through_s) }), at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    const r = w.reply as { granted?: boolean; there_s?: number; why?: string };
    return { ok: true, granted: !!r.granted, ...(r.there_s === undefined ? {} : { there_s: Number(r.there_s) }), ...(r.why ? { why: r.why } : {}) };
  }

  async craftLimits(ask: Parameters<ViewSession["craftLimits"]>[0]): ReturnType<ViewSession["craftLimits"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a hull's real limit is the game master's to know" };
    const r = await this.#call({ op: "craft_limits", ...ask, at_s: Math.round(ask.at_s) } as Json);
    if (r.type === "error") return { ok: false, code: String(r.code), message: String(r.message) };
    return { ok: true, limits: r.limits as unknown as import("./ships.ts").CraftLimits };
  }

  async destroyCraft(ask: Parameters<ViewSession["destroyCraft"]>[0]): ReturnType<ViewSession["destroyCraft"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master destroys a craft" };
    const w = await this.#write("destroy_craft", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "craft_broken" ? { ok: true, broken: w.reply.broken as unknown as import("./ships.ts").ShipBroken, notes: (w.reply.notes as string[]) ?? [] } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async amendBreak(ask: Parameters<ViewSession["amendBreak"]>[0]): ReturnType<ViewSession["amendBreak"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master takes it back" };
    const w = await this.#write("amend_break", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "break_amended" ? { ok: true } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async detachCraft(ask: Parameters<ViewSession["detachCraft"]>[0]): ReturnType<ViewSession["detachCraft"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "craft are let go on the game master's machine" };
    const w = await this.#write("release_construct", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "construct_released" ? { ok: true, notes: (w.reply.notes as string[]) ?? [] } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async flightLog(ask: { construct: string; at_s?: number; where_at?: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; log: Json; entries: Json[]; at?: Json } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "flight logs are read on the game master's machine" };
    const r = await this.#call({ op: "flight_log", ...ask } as Json);
    return r.type === "flight_log_is" ? { ok: true, log: r.log as Json, entries: (r.entries as Json[]) ?? [], ...(r.at !== undefined ? { at: r.at as Json } : {}) } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async solveFlight(ask: { piece: Json; accel_g?: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; pieces: Json[]; marks: Json[]; notes: string[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "solve_flight", ...ask } as Json);
    return r.type === "flight_solved" ? { ok: true, pieces: (r.pieces as Json[]) ?? [], marks: (r.marks as Json[]) ?? [], notes: (r.notes as string[]) ?? [] } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** TV14: can this ship fly this itinerary (yes, at a cost, or no, with the first thing that fails in words)? Read only. */
  async canFly(ask: { ship: unknown; from: string; stops: { to: string; aim?: "hold" | "dock" | "land" | "fly_past" }[]; cargo_t?: number; depart_s?: number; fixture?: string; nav?: unknown; system?: string; at_s?: number }): Promise<{ ok: true; verdict: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "can_fly", ...ask } as Json);
    return r.type === "fly_verdict" ? { ok: true, verdict: r.verdict as Json } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** TV20: the places of one world a ship might go to (orbits, L-points, known constructs and sites, ground, a dive, a point), each with its default aim and the verdict for this ship. Read only. */
  async placesFor(ask: { ship: unknown; from: string; body: string; known?: { kind: "construct" | "site"; id: string; name: string; r_m?: number }[]; cargo_t?: number; depart_s?: number; fixture?: string; nav?: unknown; system?: string; at_s?: number; dials?: import("./route.ts").FlightDials; window_days?: number }): Promise<{ ok: true; places: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "places_for", ...ask } as unknown as Json);
    return r.type === "places_found" ? { ok: true, places: r.places as Json } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** TV10: planned legs solved and written as one flight (replacing the plan ahead). GM only: a record write. */
  async commitFlight(ask: { construct: string; legs: Json[]; accel_g?: number; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; flight: Json } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "flights are committed on the game master's machine" };
    const w = await this.#write("commit_flight", { ...ask, at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "flight_committed" ? { ok: true, flight: w.reply.flight as Json } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  /** TV10: cancel a flight (what it does and its risk), or, GM only, put it back or move the ship. `dry_run` writes nothing. */
  async changeFlight(ask: { construct: string; change: "cancel" | "put_back" | "move"; when_s: number; to?: Json; dry_run?: boolean; ship?: unknown; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; result: Json } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "flights are changed on the game master's machine; a seat with flight controls asks" };
    const w = await this.#write("change_flight", { ...ask, when_s: Math.round(ask.when_s), at_s: Math.round(ask.at_s) });
    if (!w.ok) return w;
    return w.reply.type === "flight_changed" ? { ok: true, result: w.reply.result as Json } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  /** TV2: where a construct is in its flights at a date, from its flight log alone (stage, the place it is at, next mark). */
  async flightNow(ask: { construct: string; at_s: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; now: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "flight_now", ...ask, at_s: Math.round(ask.at_s) } as Json);
    return r.type === "flight_now_is" ? { ok: true, now: r.now as Json } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** TV6: the Flight HUD's figures, from the construct's log and the ship as held (every figure with its "Why?"). */
  async flightFigures(ask: { construct: string; at_s: number; ship?: unknown; light_to?: string; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; figures: import("./flight-hud.ts").FlightFiguresRead } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "flight_figures", ...ask, at_s: Math.round(ask.at_s) } as Json);
    return r.type === "flight_figures_are" ? { ok: true, figures: r.figures as unknown as import("./flight-hud.ts").FlightFiguresRead } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async shipsAt(ask: { at_s: number; audience?: string; fixture?: string; nav?: unknown; system?: string; follow?: string }): Promise<{ ok: true; ships: import("./ships.ts").ShipsAt } | { ok: false; code: string; message: string }> {
    // A player seat reads as its own audience; only the game master sees every ship.
    const audience = this.seat.authority === "gm" ? ask.audience : this.seat.audience;
    const r = await this.#call({ op: "ships_at", ...ask, at_s: Math.round(ask.at_s), ...(audience ? { audience } : {}) } as Json);
    return r.type === "ships_are" ? { ok: true, ships: shipsFrom(r as unknown as Json) } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async flightTrack(ask: { construct: string; at_s: number; from_s?: number; to_s?: number; all?: boolean; points?: number; fixture?: string; nav?: unknown; system?: string }): Promise<{ ok: true; track: import("./ships.ts").Track } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "flight_track", ...ask, at_s: Math.round(ask.at_s) } as Json);
    return r.type === "flight_track_is" ? { ok: true, track: r.track as unknown as import("./ships.ts").Track } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async holdFlights(ask: { source: string; system?: string; logs: Json[]; public?: boolean; count_from?: "present" | "origin" }): Promise<{ ok: true; held: number; skipped: string[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "hold_flights", ...ask } as Json);
    return r.type === "flights_held" ? { ok: true, held: Number(r.held ?? 0), skipped: (r.skipped as string[]) ?? [] } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async shipAtWorld(ask: import("./ship-at-world.ts").ShipAtWorldAsk): Promise<{ ok: true; report: import("./ship-at-world.ts").ShipAtWorldReport } | { ok: false; code: string; message: string }> {
    if (ask.system !== undefined && this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master judges a ship against a system's full record" };
    const r = await this.#call({ op: "ship_at_world", ...ask });
    return r.type === "ship_at_world_read" ? { ok: true, report: (r as unknown as { report: import("./ship-at-world.ts").ShipAtWorldReport }).report } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async sift(ask: import("./story.ts").SiftAsk): Promise<{ ok: true; result: import("./story.ts").SiftResult } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the story finder reads the whole campaign, so it runs on the game master's machine" };
    const r = await this.#call({ op: "sift", ...ask });
    return r.type === "sifted" ? { ok: true, result: r as unknown as import("./story.ts").SiftResult } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async starZones(luminosity_w: number, teff_k: number, offered?: unknown): Promise<{ ok: true; zones: import("./system-strip.ts").StarZones } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "star_zones", luminosity_w, teff_k, ...(offered !== undefined ? { offered } : {}) });
    return r.type === "zones_read" ? { ok: true, zones: r.zones as import("./system-strip.ts").StarZones } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async describeStar(mass_msun: number, age_yr: number, feh?: number): Promise<{ ok: true; star: import("./star-chooser.ts").StarDescription } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "describe_star", mass_msun, age_yr, ...(feh !== undefined ? { feh } : {}) });
    return r.type === "star_described" ? { ok: true, star: r.star as import("./star-chooser.ts").StarDescription } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async labGiants(cells: readonly LabCellAsk[], o: { base?: string; base_age_myr?: number } = {}): Promise<{ ok: true; result: LabGiants } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "lab_giants", ...o, cells: cells as unknown as Json[] } as Json);
    return r.type === "lab_giants" ? { ok: true, result: r as unknown as LabGiants } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async classSample(classes: readonly string[], extra: readonly PackDoc[] = []): Promise<{ ok: true; result: ClassSampled } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a class's sample world is made on a what-if branch, on the game master's machine" };
    const stack = this.#packs();
    const packs = [...stack, ...extra.filter((p) => !stack.some((q) => q.id === p.id))];
    const r = await this.#call({ op: "class_sample", packs, classes: [...classes] });
    return r.type === "class_sampled" ? { ok: true, result: r as unknown as ClassSampled } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async classifyPreview(ask: ClassifyAsk): Promise<{ ok: true; result: ClassifyPreview } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a classification preview reads the whole campaign, so it runs on the game master's machine" };
    const added = ask.candidate?.added ?? this.#added;
    const campaign = ask.candidate?.campaign === undefined ? this.#campaign : ask.candidate.campaign;
    const r = await this.#call({ op: "classify_preview", packs: this.#packs(added, campaign), scheme: ask.scheme, ...(ask.scope ? { scope: ask.scope } : {}), ...(ask.at_s !== undefined ? { at_s: ask.at_s } : {}) });
    return r.type === "classify_previewed" ? { ok: true, result: r as unknown as ClassifyPreview } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readAirOptics(airs: Json[], wavelengths_m?: number[]): Promise<{ ok: true; airs: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_air_optics", airs, ...(wavelengths_m ? { wavelengths_m } : {}) });
    return r.type === "air_optics_read" ? { ok: true, airs: (r as unknown as { airs: Json[] }).airs } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readEclipse(items: Json[]): Promise<{ ok: true; items: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_eclipse", items });
    return r.type === "eclipse_read" ? { ok: true, items: (r as unknown as { items: Json[] }).items } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readShadowLight(items: Json[]): Promise<{ ok: true; items: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_shadow_light", items });
    return r.type === "shadow_light_read" ? { ok: true, items: (r as unknown as { items: Json[] }).items } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async lightThroughGas(passages: Json[]): Promise<{ ok: true; passages: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "light_through_gas", passages });
    return r.type === "gas_passed" ? { ok: true, passages: (r as unknown as { passages: Json[] }).passages } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async surfaceFrames(ask: { fixture?: string; system?: string; body?: string; at_s?: number; detail?: "orbit" | "survey"; frames_max?: number; branch?: string }): Promise<{ ok: true; frames: Json; label: string; source: string } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "surface_frames", ...ask } as Json);
    if (r.type !== "frames_made") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const f = (r as unknown as { frames: { label: string; source: string; frames: Json } }).frames;
    return { ok: true, frames: f.frames, label: f.label, source: f.source };
  }

  async skyFromHere(ask: SkyAsk & { behind?: boolean | "first"; cone?: { l_deg: number; b_deg: number; half_angle_deg: number }; max_stars?: number; galaxies?: boolean; stars?: boolean; satellite_paths?: boolean; galaxy_light?: boolean; min_halo_msun?: number; galaxy_reach_mpc?: number; points?: boolean }): Promise<{ ok: true; sky: Json } | { ok: false; code: string; message: string }> {
    const { behind, ...rest } = ask;
    const r = await this.#read({ op: "sky_from_here", ...rest } as Json, behind ?? false);
    return r.type === "sky" ? { ok: true, sky: (r as unknown as { sky: Json }).sky } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async skyAt(ask: { position_pc: readonly [number, number, number]; limit_mag: number; part: number }): Promise<{ ok: true; sky: Json } | { ok: false; code: string; message: string }> {
    return this.#node("sky_from_here", { ...ask, points: true, galaxies: false, band: SKY_EYE, bands: [SKY_BLUE, SKY_EYE] }, ["sky", "system"], (r) => (r.type === "sky" ? { ok: true as const, sky: (r as unknown as { sky: Json }).sky } : { ok: false as const, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async nearby(o: { light?: boolean } = {}): Promise<{ ok: true; nearby: import("./galaxies-nearby.ts").NearbyRead } | { ok: false; code: string; message: string }> {
    // Every galaxy's light and place at the campaign's date: it rests on the whole state, so it is filed by its hash.
    const lit = { stars: false, galaxies: true, limit_mag: 30, satellite_paths: true };
    // A write asked for meanwhile runs before this read: then the hash is of the state before it, and is not used alone.
    const era = this.#era;
    const hash = await this.stateHash();
    let on = this.#era === era ? hash : `${hash}|${this.#era}`;
    // Only galaxies have been named since the sky was last read: it is the same sky.
    if (this.#sky?.hash === on) on = this.#sky.on;
    else if (on === hash) this.#sky = { hash, on, era };
    if (this.#sky?.on === on) this.#sky.era = era;
    type Read = Awaited<ReturnType<ViewSession["nearby"]>>;
    const take = (r: Raw): Read => {
      if (r.type !== "sky") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
      const nearby = readNearby((r as unknown as { sky: Json }).sky);
      return nearby ? { ok: true, nearby } : { ok: false, code: "no_galaxies", message: "the sky came back with no galaxies" };
    };
    // Without their light the same galaxies come sooner; when they are kept lit there is nothing sooner.
    if (o.light === false && !this.#nodes.kept(nodeKey("sky_from_here", lit), `${this.#stackHash}|${on}`)) return this.#node("sky_from_here", { stars: false, galaxies: true, galaxy_light: false }, on, take);
    return this.#node("sky_from_here", lit, on, take);
  }

  async skyGlow(ask: Omit<SkyAsk, "observer"> & { nside?: number; behind?: boolean; strands_apart?: boolean }): Promise<{ ok: true; glow: Json } | { ok: false; code: string; message: string }> {
    const { behind, ...rest } = ask;
    // The strands' tables come as raw numbers on the binary lane (OT2).
    const r = await this.#read({ op: "sky_glow", ...rest } as Json, !!behind, !!ask.strands_apart);
    return r.type === "sky_glowed" ? { ok: true, glow: (r as unknown as { glow: Json }).glow } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async weather(ask: WeatherAsk): Promise<{ ok: true; want: string; world: string; provenance: Json; data: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "weather", ...ask } as Json);
    if (r.type !== "weather_read") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const x = r as unknown as { want: string; world: string; provenance: Json; data: Json };
    return { ok: true, want: x.want, world: x.world, provenance: x.provenance, data: x.data };
  }

  /** VE1: a world's volcanoes at a date: the plumes up, its lava floors, and how long before and after the same ones stand. */
  async readEruptions(system: string, body: string, at_s?: number): Promise<{ ok: true; read: Exclude<Answer<"read_eruptions">, { type: "error" }> } | { ok: false; code: string; message: string }> {
    // Next in the worlds' picture line, as the last of its ground: behind the whole sky, Io's plumes came a minute after Io (2 Jan 2027).
    const ask = { op: "read_eruptions", system, body, ...(at_s !== undefined ? { at_s: Math.round(at_s) } : {}) } as Json;
    const r = await this.#track(() => this.#picture((k) => call(k, ask), true), true);
    return r.type === "eruptions_read" ? { ok: true, read: r as unknown as Exclude<Answer<"read_eruptions">, { type: "error" }> } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readActivity(ask: { stars: Json[]; seed?: string; at_s?: number; window?: { from_s: number; to_s: number; min_energy_j?: number }; prominences?: { from_s: number; to_s: number } }, o?: { background?: boolean }): Promise<{ ok: true; stars: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#read({ op: "read_activity", ...ask } as Json, !!o?.background);
    return r.type === "activity_read" ? { ok: true, stars: (r as unknown as { stars: Json[] }).stars } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readLightCurve(ask: { stars: Json[]; seed?: string; at_s?: number; from_s?: number; to_s?: number; samples?: number }): Promise<{ ok: true; stars: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_light_curve", ...ask } as Json);
    return r.type === "light_curve_read" ? { ok: true, stars: (r as unknown as { stars: Json[] }).stars } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async smallBody(ask: { system: string; member?: string; cloud?: string; rank?: number; r_au?: number }): Promise<{ ok: true; body: Json | null; notables: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "small_body", ...ask } as Json);
    const o = r as unknown as { body?: Json; notables?: Json[] };
    return r.type === "small_body_is" ? { ok: true, body: o.body ?? null, notables: o.notables ?? [] } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async beltMembers(ask: { system: string; cloud: string; from?: number; count?: number }): Promise<{ ok: true; belt: Belt } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master looks through a belt's bodies" };
    const r = await this.#call({ op: "belt_members", ...ask } as Json);
    return r.type === "belt_members" ? { ok: true, belt: (r as unknown as { belt: Belt }).belt } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async cometsNear(ask: { system: string; at_s?: bigint; ahead_s?: number; most?: number }): Promise<{ ok: true; near: CometsNear } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master is told of comets nobody has named" };
    const r = await this.#call({ op: "comets_near", ...ask } as unknown as Json);
    return r.type === "comets_near" ? { ok: true, near: (r as unknown as { near: CometsNear }).near } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async cometLight(ask: { system: string; body: string; at_s?: bigint }): Promise<{ ok: true; comet: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "comet_light", ...ask } as unknown as Json);
    const o = r as { comet?: Json };
    return r.type === "comet_lit" && o.comet ? { ok: true, comet: o.comet } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async makeSmallBody(ask: SmallDesign & { system: string; address: string }): Promise<{ ok: true; body: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "make_small_body", ...ask } as Json);
    const o = r as unknown as { body?: Json };
    return r.type === "small_body_is" && o.body ? { ok: true, body: o.body } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async smallShape(ask: { system: string; address: string; diameter_km?: number; mass_kg?: number; ice?: number; spin_hours?: number; a_au?: number }): Promise<{ ok: true; body: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "small_shape", ...ask } as Json);
    const o = r as unknown as { body?: Json };
    return r.type === "small_body_is" && o.body ? { ok: true, body: o.body } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async ringStructure(ask: { ask?: Json; system?: string; cloud?: string; variant?: number; samples?: number; window?: [number, number]; branch?: string }): Promise<{ ok: true; ring: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "ring_structure", ...ask } as Json);
    return r.type === "ring_structure_is" ? { ok: true, ring: (r as unknown as { ring: Json }).ring } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readField(ask: { fixture?: string; bodies?: Json[]; system?: string; branch?: string; storms?: { world: string; speed_m_s: number; mass_kg: number; half_width_rad: number; arrived_s: number }[] }): Promise<{ ok: true; bodies: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_field", ...ask } as Json);
    return r.type === "field_read" ? { ok: true, bodies: (r as unknown as { bodies: Json[] }).bodies } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async hazardMap(ask: { fixture?: string; body?: string; asks?: Json[]; ship?: Json; line?: "equator" | "poles" }): Promise<{ ok: true; maps: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "hazard_map", ...ask } as Json);
    return r.type === "hazard_maps" ? { ok: true, maps: (r as unknown as { maps: Json[] }).maps } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async pairNow(pairs: Json[]): Promise<{ ok: true; flows: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "pair_now", pairs } as Json);
    if (r.type !== "pair_flowed") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    return { ok: true, flows: ((r as unknown as { flows: { flows: Json[] } }).flows.flows ?? []) };
  }

  async readLight(ask: { fixture?: string; bodies?: Json[] }): Promise<{ ok: true; bodies: Json[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_light", ...ask } as Json);
    if (r.type !== "light_read") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    return { ok: true, bodies: (r as unknown as { bodies: Json[] }).bodies };
  }

  async readLightPaths(ask: { fixture?: string; bodies?: Json[]; table?: boolean }): Promise<{ ok: true; paths: Json[]; bend_table?: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_light_paths", ...ask } as Json);
    if (r.type !== "light_paths_read") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const got = r as unknown as { paths: Json[]; bend_table?: Json };
    return { ok: true, paths: got.paths, ...(got.bend_table ? { bend_table: got.bend_table } : {}) };
  }

  /** The audiences of the roles on the Switchboard: each has a row of its own in "Known to". */
  setRoles(plan: Pick<import("./seats.ts").SeatPlan, "audiences">): void {
    this.#roles = plan.audiences.filter((a) => a.id !== "everyone").map((a) => ({ audience: a.id, label: a.label }));
  }
  #roles: { audience: string; label: string }[] = [];

  async knownTo(address: string, field?: string, at_s?: bigint): Promise<{ ok: true; value: import("./known.ts").KnownTo } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master sees who knows what" };
    const r = await this.#call({ op: "known_to", address, ...(field ? { field } : {}), ...(this.#roles.length ? { roles: this.#roles } : {}), ...(at_s !== undefined ? { at_s } : {}) } as unknown as Json);
    return r.type === "known_to" ? { ok: true, value: (r as unknown as { value: import("./known.ts").KnownTo }).value } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async tagsIn(scope?: string, at_s?: bigint): Promise<{ ok: true; tags: import("./tags.ts").TagsRead } | { ok: false; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, message: "only the game master reads every tag" };
    const r = await this.#call({ op: "tags_in", ...(scope ? { scope } : {}), ...(at_s !== undefined ? { at_s } : {}) } as unknown as Json);
    return r.type === "tags_read" ? { ok: true, tags: (r as unknown as { tags: import("./tags.ts").TagsRead }).tags } : { ok: false, message: String(r.message ?? JSON.stringify(r)) };
  }

  async inventory(system: string, body?: string, ship?: import("./route.ts").NavShip | string): Promise<{ ok: true; worlds: import("./resources.ts").WorldResources[] } | { ok: false; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, message: "only the game master reads what every world holds" };
    const r = await this.#call({ op: "read_inventory", system, ...(body ? { body } : {}), ...(ship ? { ship, kinds: ["h2o"] } : {}) } as Json);
    return r.type === "inventory_read" ? { ok: true, worlds: (r as unknown as { bodies: import("./resources.ts").WorldResources[] }).bodies } : { ok: false, message: String(r.message ?? JSON.stringify(r)) };
  }

  async tagWords(): Promise<Record<string, string>> {
    const r = await this.#call({ op: "campaign_tags" });
    const of = (x: unknown) => ((x as { tags?: { id: string; label: string }[] } | undefined)?.tags ?? []).map((t) => [t.id, t.label] as const);
    const packs = this.stack().base.flatMap((p) => of((p.provides as { other?: { tags?: unknown } } | undefined)?.other?.tags));
    return Object.fromEntries([...packs, ...(r.type === "campaign_tags_listed" ? of((r.pack as { tags?: unknown } | undefined)?.tags) : [])]);
  }

  async tagLooks(): Promise<Record<string, { colour?: string; image?: string; mute?: string; off?: true }>> {
    type Look = { colour?: string; carries?: Record<string, string> };
    type Block = { groups?: (Look & { id: string })[]; tags?: (Look & { id: string; group?: string })[] };
    const r = await this.#call({ op: "campaign_tags" });
    const own = r.type === "campaign_tags_listed" ? (r.pack as { tags?: Block; worn?: Record<string, Look> } | undefined) : undefined;
    const blocks = [...this.stack().base.flatMap((p) => (p.provides as { other?: { tags?: Block } } | undefined)?.other?.tags ?? []), ...(own?.tags ? [own.tags] : [])];
    const groups = new Map(blocks.flatMap((b) => b.groups ?? []).map((g) => [g.id, g]));
    const out: Record<string, { colour?: string; image?: string; mute?: string; off?: true }> = {};
    const put = (id: string, t: Look, g?: Look) => {
      const [colour, image, mute] = [t.colour ?? g?.colour, t.carries?.image ?? g?.carries?.image, t.carries?.mute ?? g?.carries?.mute];
      const off = (t.carries?.off ?? g?.carries?.off) === "yes";
      if (colour || image || mute || off) out[id] = { ...(off ? { off: true as const } : {}), ...(colour ? { colour } : {}), ...(image ? { image } : {}), ...(mute ? { mute } : {}) };
    };
    for (const t of blocks.flatMap((b) => b.tags ?? [])) put(t.id, t, groups.get(t.group ?? t.id.split(".")[0]!));
    for (const [id, l] of Object.entries(own?.worn ?? {})) put(id, l);
    return out;
  }

  async editTagGroup(g: { id: string; colour?: string; carries?: Record<string, string> }): Promise<{ ok: true } | { ok: false; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, message: "the game master keeps the tags" };
    const w = await this.#write("edit_tag_group", g as unknown as Record<string, Json>);
    return !w.ok ? { ok: false, message: w.message } : w.reply.type === "tag_group_edited" ? { ok: true } : { ok: false, message: JSON.stringify(w.reply) };
  }

  async editTag(t: { id: string; label?: string; about?: string; colour?: string; carries?: Record<string, string>; group?: string; group_label?: string; gone?: boolean }): Promise<{ ok: true } | { ok: false; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, message: "the game master keeps the tags" };
    const w = await this.#write("edit_tag", t as unknown as Record<string, Json>);
    return !w.ok ? { ok: false, message: w.message } : w.reply.type === "tag_edited" ? { ok: true } : { ok: false, message: JSON.stringify(w.reply) };
  }

  async readNames(address: string): Promise<{ ok: true; value: import("./names.ts").NamesRead } | { ok: false; code: string; message: string }> {
    const own = audienceOf(this.seat);
    const r = await this.#call({ op: "read_names", address, ...(this.seat.authority === "gm" ? {} : { audience: own }) } as Json);
    return r.type === "names" ? { ok: true, value: (r as unknown as { value: import("./names.ts").NamesRead }).value } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async galaxyNames(): Promise<import("./galaxy-names.ts").GalaxyNames> {
    if (this.seat.authority !== "gm") return {};
    const r = await this.#call({ op: "read_names", address: this.universe.root, kinds: [...GALAXY_KINDS] } as Json);
    const typed = r.type === "names" ? ((r as unknown as { value: { typed?: { address: string; text: string }[] } }).value.typed ?? []) : [];
    return Object.fromEntries(typed.map((x) => [x.address, x.text]));
  }

  async nameSample(ask: import("./names.ts").SampleAsk): Promise<{ ok: true; value: import("./names.ts").NameSample } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "name_sample", ...ask } as Json);
    return r.type === "names" ? { ok: true, value: (r as unknown as { value: import("./names.ts").NameSample }).value } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readMatter(ask: { table?: string; id?: string }): Promise<{ ok: true; value: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "read_matter", ...ask } as Json);
    return r.type === "matter" ? { ok: true, value: (r as unknown as { value: Json }).value } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async phaseAt(ask: { substance: string; p_pa: number; t_k: number }): Promise<{ ok: true; phase: string; why: string } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "phase_at", ...ask } as Json);
    const v = (r as unknown as { value?: { phase?: string; why?: string } }).value;
    return r.type === "matter" && typeof v?.phase === "string" ? { ok: true, phase: v.phase, why: String(v.why ?? "") } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async bake(ask: { table: string; subject?: Json; tier?: string }): Promise<{ ok: true; table: import("./table.ts").Table; kept: boolean } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "bake", ...ask } as Json);
    if (r.type !== "baked") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const got = r as unknown as { table: import("./table.ts").Table; kept: boolean };
    return { ok: true, table: got.table, kept: got.kept };
  }

  async windowView(ask: import("./window.ts").WindowAsk): Promise<{ ok: true; view: import("./window.ts").WindowView } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "window_view", ...ask });
    return r.type === "window_viewed" ? { ok: true, view: (r as unknown as { view: import("./window.ts").WindowView }).view } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async galaxyChart(ask: import("./galaxy.ts").GalaxyAsk, o: { light?: boolean; background?: boolean } = {}): Promise<{ ok: true; chart: import("./galaxy.ts").GalaxyChart } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the galaxy's history is the game master's chart; players see it through data views" };
    const r = await this.#node("galaxy_chart", ask, ["sky", "system"], (r) => (r.type === "galaxy_charted" ? { ok: true as const, chart: (r as unknown as { chart: import("./galaxy.ts").GalaxyChart }).chart } : { ok: false as const, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }), !!o.background);
    if (!r.ok) return r;
    // UR2: its light for True, unless the caller draws only the chart for now (it asks `galaxyLight` when True shows).
    // The kept chart is shared, so the light goes on a copy.
    return { ok: true, chart: { ...r.chart, light: o.light === false ? null : await this.#lightOf(r.chart, ask.edits, !!o.background) } };
  }

  async galaxyMotion(chart: import("./galaxy.ts").GalaxyChart, over_msun: number, edits?: import("./galaxy.ts").GalaxyAsk["edits"]): Promise<import("./galaxy.ts").GalaxyMotion | null> {
    if (!this.#mayChart()) return null;
    const r = await this.#node("galaxy_motion", { address: chart.halo, over_msun, ...(edits ? { edits } : {}) }, ["sky", "system"], (r) => ({ ok: r.type === "galaxy_motion_read", motion: (r as unknown as { motion?: import("./galaxy.ts").GalaxyMotion }).motion ?? null }), true);
    return r.motion;
  }

  async galaxyTails(chart: import("./galaxy.ts").GalaxyChart, over_msun: number, edits?: import("./galaxy.ts").GalaxyAsk["edits"]): Promise<import("./galaxy.ts").GalaxyTails | null> {
    if (!this.#mayChart()) return null;
    const r = await this.#node("galaxy_tails", { address: chart.halo, over_msun, ...(edits ? { edits } : {}) }, ["sky", "system"], (r) => ({ ok: r.type === "galaxy_tails_read", tails: (r as unknown as { tails?: import("./galaxy.ts").GalaxyTails }).tails ?? null }), true);
    return r.tails;
  }

  async galaxySpin(chart: import("./galaxy.ts").GalaxyChart, edits?: import("./galaxy.ts").GalaxyAsk["edits"]): Promise<import("./galaxy.ts").GalaxySpin | null> {
    if (!this.#mayChart()) return null;
    const r = await this.#node("galaxy_spin", { address: chart.halo, ...(edits ? { edits } : {}) }, ["sky", "system"], (r) => ({ ok: r.type === "galaxy_spin_read", spin: (r as unknown as { spin?: import("./galaxy.ts").GalaxySpin }).spin ?? null }), true);
    return r.spin;
  }

  async galaxyLight(chart: import("./galaxy.ts").GalaxyChart, edits?: import("./galaxy.ts").GalaxyAsk["edits"], background = false): Promise<import("./galaxy.ts").GalaxyLight | null> {
    return this.#lightOf(chart, edits, background);
  }

  /**
   * A galaxy's node of light. With its chart it is read in its turn, or in the picture lane when nobody is waiting on it:
   * read ahead in the normal lane, the neighbours' faces (a chart and its light each, about a second apiece on the
   * software GPU machines) queued in front of the Grand Zoom opened again, and the galaxies nearby were not back within
   * a minute (red on main from 19 Dec 2026).
   */
  async #lightOf(chart: import("./galaxy.ts").GalaxyChart, edits: import("./galaxy.ts").GalaxyAsk["edits"] | undefined, background: boolean): Promise<import("./galaxy.ts").GalaxyLight | null> {
    if (!this.#mayChart()) return null;
    // The node takes its date in whole seconds on the one time axis; the chart's now is the present itself.
    const at_s = chart.at_gyr < chart.now_gyr ? { at_s: Math.round(Number(PRESENT_S) * (chart.at_gyr / chart.now_gyr)) } : {};
    const l = await this.#node("scene_node", { address: chart.halo, detail: 1, ...at_s, ...(edits ? { edits } : {}) }, ["sky", "system"], (r) => ({ ok: r.type === "scene_noded", node: (r as unknown as { node?: import("./galaxy.ts").GalaxyLight }).node ?? null }), background);
    return l.ok ? l.node : null;
  }

  async homeGalaxy(route = false): Promise<{ ok: true; home: import("./galaxy.ts").HomeGalaxy } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the universe's galaxies are charted on the game master's machine" };
    return this.#node("home_galaxy", route ? { route } : {}, ["sky", "system"], (r) => (r.type === "home_galaxy" ? { ok: true, home: (r as unknown as { home: import("./galaxy.ts").HomeGalaxy }).home } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async setHome(halo: string | null, entry?: [number, number, number]): Promise<{ ok: true; home: import("./galaxy.ts").HomeGalaxy } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master chooses the universe's home" };
    const w = await this.#write("set_home", { ...(halo ? { halo } : {}), ...(entry ? { entry } : {}) });
    if (!w.ok) return w;
    const r = w.reply;
    return r.type === "home_set" ? { ok: true, home: (r as unknown as { home: import("./galaxy.ts").HomeGalaxy }).home } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async promoteStar(address: string): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a star is catalogued on the game master's machine" };
    const w = await this.#write("promote_star", { address });
    if (!w.ok) return w;
    const r = w.reply;
    return r.type === "star_promoted" ? { ok: true } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async starSlot(system: string): Promise<{ ok: true; slot: import("./galaxy.ts").StarSlot } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a system's place in the galaxy is worked out on the game master's machine" };
    const r = await this.#call({ op: "star_slot", system });
    return r.type === "star_slot" ? { ok: true, slot: (r as unknown as { slot: import("./galaxy.ts").StarSlot }).slot } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async setStarSlot(system: string, star: string | null): Promise<{ ok: true; slot: import("./galaxy.ts").StarSlot } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master moves a system" };
    const w = await this.#write("set_star_slot", star ? { system, star } : { system });
    if (!w.ok) return w;
    // It sees another sky from there.
    skyStore.clear();
    const r = w.reply;
    return r.type === "star_slot_set" ? { ok: true, slot: (r as unknown as { slot: import("./galaxy.ts").StarSlot }).slot } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async siteHistory(system: string, window?: { from_myr?: number; to_myr?: number }): Promise<{ ok: true; history: import("./galaxy.ts").SiteHistory } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a system's history is worked out on the game master's machine" };
    const r = await this.#call({ op: "site_history", system, ...(window ?? {}) });
    return r.type === "site_history" ? { ok: true, history: (r as unknown as { history: import("./galaxy.ts").SiteHistory }).history } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async placeChain(address: string, at?: { at_s?: number; lat_deg?: number; lon_deg?: number }): Promise<{ ok: true; chain: import("./galaxy.ts").PlaceChain } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the chain of places is worked out on the game master's machine" };
    return this.#node("place_chain", { address, ...(at ?? {}) }, ["sky", "system", "clock"], (r) => (r.type === "place_chain" ? { ok: true, chain: (r as unknown as { chain: import("./galaxy.ts").PlaceChain }).chain } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async haloCell(ask: import("./galaxy.ts").HaloCellAsk): Promise<{ ok: true; cell: import("./galaxy.ts").HaloCell } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the universe's galaxies are charted on the game master's machine" };
    return this.#node("halo_cell", { ...ask }, ["sky"], (r) => (r.type === "halo_celled" ? { ok: true, cell: (r as unknown as { cell: import("./galaxy.ts").HaloCell }).cell } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async starCell(ask: { cell?: [number, number, number]; t_myr?: number; own?: boolean }): Promise<{ ok: true; cell: import("./voyage.ts").StarCell } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the galaxy's stars are drawn on the game master's machine" };
    return this.#node("star_cell", { ...ask }, ["sky", "system"], (r) => (r.type === "star_celled" ? { ok: true, cell: (r as unknown as { cell: import("./voyage.ts").StarCell }).cell } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  /** Effect at range (RK12, kernel `effect_at_range`): what arrives, the reading, the odds, and the rings. */
  async effectAtRange(asks: import("./range-rings.ts").RangeAsk[]): Promise<{ ok: true; effects: import("./range-rings.ts").RangeEffect[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "effect_at_range", asks } as unknown as Json);
    return r.type === "effects_at_range" ? { ok: true, effects: (r as unknown as { effects: import("./range-rings.ts").RangeEffect[] }).effects } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A ship's figures from the kernel's ship blocks (SS1 `ship_sums`): what it needs, carries and can do, for a ship
   * record or id, or a build recipe summed from the loaded parts. Every screen's ship numbers come from here. */
  async shipSums(ask: import("./ship-sums.ts").ShipSumsAsk): Promise<{ ok: true; sums: import("./ship-sums.ts").ShipSums } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "ship_sums", ...ask } as unknown as Json);
    return r.type === "ship_sums_are" ? { ok: true, sums: (r as unknown as { sums: import("./ship-sums.ts").ShipSums }).sums } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** How each system's stars were last seen from afar, as built_forms said it. */
  readonly #afar = new Map<string, string>();

  /** The audience a read is for, where this screen is not the game master's. */
  #asTold(): { audience?: string } {
    return this.seat.authority === "gm" ? {} : { audience: audienceOf(this.seat) };
  }

  async builtForms(system: string, tried?: { at: string; form: import("./built-forms.ts").FormAsk; instead_of?: string } | null, at_s?: bigint): ReturnType<ViewSession["builtForms"]> {
    const r = await this.#call({ op: "built_forms", system, ...this.#asTold(), ...(tried ? { try_at: tried.at, try_form: tried.form, ...(tried.instead_of ? { instead_of: tried.instead_of } : {}) } : {}), ...(at_s !== undefined ? { at_s } : {}) } as unknown as Json);
    if (r.type !== "built_forms_are") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const a = r as unknown as { forms: import("./built-forms.ts").FormHere[]; tried?: import("./built-forms.ts").BuiltForm; afar?: import("./built-forms.ts").StarAfar[] };
    // A star seen another way from other systems is in every kept sky as it was.
    const looks = JSON.stringify(a.afar ?? null);
    if (!tried && looks !== (this.#afar.get(system) ?? "null")) {
      this.#afar.set(system, looks);
      skyStore.clear();
    }
    return { ok: true, forms: a.forms, ...(a.tried ? { tried: a.tried } : {}), ...(a.afar ? { afar: a.afar } : {}) };
  }

  async builtGround(system: string, of: { address: string } | { at: string; form: import("./built-forms.ts").FormAsk }, at_s?: bigint): ReturnType<ViewSession["builtGround"]> {
    const r = await this.#call({ op: "built_ground", system, ...this.#asTold(), ...("form" in of ? { try_at: of.at, try_form: of.form } : of), ...(at_s !== undefined ? { at_s } : {}) } as unknown as Json);
    if (r.type !== "built_ground_is") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    const a = r as unknown as { ground?: import("./built-forms.ts").BuiltGround; map?: string };
    return { ok: true, ...(a.ground && a.map ? { of: { ground: a.ground, map: a.map } } : {}) };
  }

  async warmTo(ask: { world: string; t_k: number; instead_of?: string; form?: import("./built-forms.ts").FormAsk }): ReturnType<ViewSession["warmTo"]> {
    const r = await this.#call({ op: "warm_to", ...ask } as unknown as Json);
    return r.type === "warmed_to" ? { ok: true, warmed: r as unknown as import("./built-forms.ts").WarmedTo } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A fleet filled in orbit (MS2, kernel `fleet_plan`): each ship's fuel, the tankers and stores, what boils away. */
  async fleetPlan(ask: ReturnType<typeof import("./scenario.ts").fleetAsk>): Promise<{ ok: true; plan: import("./scenario.ts").FleetPlan } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "fleet_plan", ...ask } as unknown as Json);
    return r.type === "fleet_planned" ? { ok: true, plan: (r as unknown as { plan: import("./scenario.ts").FleetPlan }).plan } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A station's figures from the kernel's station blocks (SS2 `station_sums`). */
  async stationSums(ask: import("./station-sums.ts").StationSumsAsk): Promise<{ ok: true; sums: import("./station-sums.ts").StationSums } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "station_sums", ...ask } as unknown as Json);
    return r.type === "station_sums_are" ? { ok: true, sums: (r as unknown as { sums: import("./station-sums.ts").StationSums }).sums } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A craft held over a world with a line let down into its air (HL1 `hang_line`). */
  async hangLine(ask: import("./hang-line.ts").HangLineAsk): Promise<{ ok: true; hang: import("./hang-line.ts").LineHangs } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "hang_line", ...ask } as unknown as Json);
    return r.type === "line_hangs" ? { ok: true, hang: (r as unknown as { hang: import("./hang-line.ts").LineHangs }).hang } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A dive into a world's air and back (DV1 `plan_dive`). */
  async planDive(ask: import("./dive.ts").DiveAsk): Promise<{ ok: true; dive: import("./dive.ts").DivePlan } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "plan_dive", ...ask } as unknown as Json);
    return r.type === "dive_planned" ? { ok: true, dive: (r as unknown as { dive: import("./dive.ts").DivePlan }).dive } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** One craft towing another on a line in empty space (HL1 `tow_line`). */
  async towLine(ask: import("./tow-line.ts").TowLineAsk): Promise<{ ok: true; tow: import("./tow-line.ts").LineTows } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "tow_line", ...ask } as unknown as Json);
    return r.type === "line_tows" ? { ok: true, tow: (r as unknown as { tow: import("./tow-line.ts").LineTows }).tow } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async settingsOfEach(keys: readonly string[]): Promise<Record<string, unknown[]>> {
    const r = await this.#call({ op: "settings_in_force", keys: [...keys], every: true } as unknown as Json);
    return r.type === "settings_are" ? (r.settings as Record<string, unknown[]>) : {};
  }

  /** Settings blocks as the packs in force have them (`settings_in_force`). */
  async settings(keys: readonly string[]): Promise<Record<string, unknown>> {
    const r = await this.#call({ op: "settings_in_force", keys: [...keys] } as unknown as Json);
    return r.type === "settings_are" ? (r.settings as Record<string, unknown>) : {};
  }

  /** BM1: a base's figures from the kernel's base blocks (`base_sums`). */
  async baseSums(ask: import("./base-sums.ts").BaseSumsAsk): Promise<{ ok: true; sums: import("./base-sums.ts").BaseSums } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "base_sums", ...ask } as unknown as Json);
    return r.type === "base_sums_are" ? { ok: true, sums: (r as unknown as { sums: import("./base-sums.ts").BaseSums }).sums } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** SD1: keep a ship design in the campaign (shared, logged); a later keep of the same id replaces it. */
  async keepDesign(design: import("./ship-design.ts").ShipDesign, opts: { reason?: string; source?: string } = {}): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master keeps the campaign's designs; seats ask" };
    const w = await this.#write("keep_design", { design: JSON.parse(JSON.stringify(design)) as Json, ...opts, at_s: 0 });
    return w.ok ? { ok: true } : w;
  }

  async checkPart(part: Json, year?: number): Promise<{ ok: true; check: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "check_part", part, ...(year === undefined ? {} : { year }) } as unknown as Json);
    return r.type === "part_checked" ? { ok: true, check: (r as unknown as { check: Json }).check } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async checkSet(pack: Json): Promise<{ ok: true; check: Json } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "check_set", pack } as unknown as Json);
    return r.type === "set_checked" ? { ok: true, check: (r as unknown as { check: Json }).check } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async withdrawDesign(id: string): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master keeps the campaign's designs; seats ask" };
    const w = await this.#write("keep_design", { id, withdraw: true, at_s: 0 });
    return w.ok ? { ok: true } : w;
  }

  async designs(): Promise<{ ok: true; designs: import("./ship-design.ts").KeptDesign[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "designs" });
    return r.type === "designs_listed" ? { ok: true, designs: (r as unknown as { designs: import("./ship-design.ts").KeptDesign[] }).designs } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /**
   * Plan a push to the store (kernel `plan_push`, PS2): from a pick, what goes, comes along, is named as a need, is
   * used from the app, or stays, and with `make` the one pack that would go. Sends nothing anywhere; a read.
   */
  async planPush(ask: import("./push.ts").PushAsk): Promise<{ ok: true; planned: import("./push.ts").PushPlanned } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "plan_push", ...ask } as unknown as Json);
    return r.type === "push_planned" ? { ok: true, planned: r as unknown as import("./push.ts").PushPlanned } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A ship's power books (RK9 kernel `ship_power`): what it makes, what takes it, where it ends up. A ship is an id or a record; `flux_w_m2` is the starlight where it is. */
  async shipPower(ask: { ship: string | Json; flux_w_m2?: number; at_s?: bigint; radiator?: import("./power.ts").RadiatorRule }): Promise<{ ok: true; power: import("./power.ts").PowerBooks } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "ship_power", ...ask } as unknown as Json);
    return r.type === "ship_power_is" ? { ok: true, power: (r as unknown as { power: import("./power.ts").PowerBooks }).power } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async planVoyage(ask: import("./voyage.ts").VoyageAsk): Promise<{ ok: true; plan: import("./voyage.ts").VoyagePlan | import("./voyage.ts").SystemVoyagePlan } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "voyages between stars are planned on the game master's machine for now" };
    const r = await this.#call({ op: "plan_voyage", ...ask });
    return r.type === "voyage_planned" ? { ok: true, plan: (r as unknown as { voyage: import("./voyage.ts").VoyagePlan }).voyage } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async templates(): Promise<{ ok: true; templates: import("./constructs.ts").ConstructTemplate[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "templates" });
    return r.type === "templates_listed" ? { ok: true, templates: (r as unknown as { templates: import("./constructs.ts").ConstructTemplate[] }).templates } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  /** A write to the shared universe as a `write` intent (logged; it travels to players' screens): the kernel's reply, or why not. */
  async #write(op: WriteOp, ask: Record<string, unknown>): Promise<{ ok: true; reply: Record<string, Json> } | { ok: false; code: string; message: string }> {
    const plain = Object.fromEntries(Object.entries(ask).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v])) as Json;
    const res = await this.send({ kind: "write", op, ask: plain });
    if (res.status === "applied") return { ok: true, reply: res.reply ?? {} };
    return { ok: false, code: res.status === "error" ? res.code : res.status, message: res.status === "error" ? res.message : res.status === "refused" ? res.reason : "waiting for the game master" };
  }

  /** A request that writes only when asked (its op's `writesWhen` field, writes.ts): a preview reads, a write goes through the write intent. The kernel's reply either way. */
  async #readOrWrite(request: { op: WriteOp } & Record<string, unknown>): Promise<Raw> {
    if (doorFor(request) === "read") return this.#call(request);
    const { op, ...ask } = request;
    const w = await this.#write(op, ask);
    return w.ok ? (w.reply as Raw) : { type: "error", code: w.code, message: w.message };
  }

  async createFrom(ask: import("./by-hand.ts").MadeFrom & { under: string; key?: string; name?: string; known?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./constructs.ts").Created } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "ships and stations are made on the game master's machine" };
    const w = await this.#write("create", { ...("design" in ask ? { design: ask.design } : { template: ask.template }), under: ask.under, ...(ask.key ? { key: ask.key } : {}), ...(ask.name ? { name: ask.name } : {}), ...(ask.known ? { known: ask.known } : {}), at_s: typeof ask.at_s === "bigint" ? secondsNotAfter(ask.at_s) : (ask.at_s ?? 0) });
    return !w.ok ? w : w.reply.type === "created" ? { ok: true, result: w.reply as unknown as import("./constructs.ts").Created } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async dressing(scope: string): Promise<{ ok: true; candidates: import("./by-hand.ts").DressingCandidate[] } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master sees what a world's codes call for" };
    const r = await this.#call({ op: "dressing", scope });
    return r.type === "dressed" ? { ok: true, candidates: (r as unknown as { candidates: import("./by-hand.ts").DressingCandidate[] }).candidates } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async adoptDressing(candidate: string, name?: string, at_s?: number | bigint, known?: string): Promise<{ ok: true; result: import("./constructs.ts").Created } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "ports and bases are made on the game master's machine" };
    const w = await this.#write("adopt_dressing", { candidate, ...(name ? { name } : {}), ...(known ? { known } : {}), at_s: typeof at_s === "bigint" ? secondsNotAfter(at_s) : (at_s ?? 0) });
    return !w.ok ? w : w.reply.type === "created" ? { ok: true, result: w.reply as unknown as import("./constructs.ts").Created } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async retire(address: string, reason?: string, at_s?: number | bigint): Promise<{ ok: true; event_id: string } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master takes things out of play" };
    const w = await this.#write("retire", { address, ...(reason ? { reason } : {}), at_s: at_s ?? 0 });
    return !w.ok ? w : w.reply.type === "retired" ? { ok: true, event_id: String(w.reply.event_id) } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async addNote(n: { address: string; text: string; audience: "everyone" | "gm" | string[]; tags?: string[]; narrative?: boolean; supersedes?: string; at_s?: number | bigint }): Promise<{ ok: true; note_id: string } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master writes the record; seats ask" };
    const w = await this.#write("add_note", { address: n.address, text: n.text, audience: n.audience, ...(n.tags?.length ? { tags: n.tags } : {}), ...(n.narrative ? { narrative: true } : {}), ...(n.supersedes ? { supersedes: n.supersedes } : {}), at_s: n.at_s ?? 0 });
    return !w.ok ? w : w.reply.type === "note_added" ? { ok: true, note_id: String(w.reply.note_id) } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async addActor(a: { id: string; name: string; kind: string; parent?: string; at_s?: number | bigint }): Promise<{ ok: true; address: string } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master writes the record; seats ask" };
    const w = await this.#write("add_actor", { id: a.id, name: a.name, kind: a.kind, ...(a.parent ? { parent: a.parent } : {}), at_s: a.at_s ?? 0 });
    return !w.ok ? w : w.reply.type === "actor_added" ? { ok: true, address: String(w.reply.address) } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async setKept(k: { address: string; kind: string; value: Json | null; reason?: string; at_s?: number | bigint }): Promise<{ ok: true; change_id: string } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master writes the record; seats ask" };
    const w = await this.#write("set_kept", { address: k.address, kind: k.kind, value: k.value, ...(k.reason ? { reason: k.reason } : {}), at_s: k.at_s ?? 0 });
    if (!w.ok) return w;
    return w.reply.type === "kept_set" ? { ok: true, change_id: String(w.reply.change_id) } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async #flying(ship: string, at_s: bigint): Promise<boolean> {
    const r = await this.#call({ op: "programs", at_s });
    return ((r.running as { address: string }[] | undefined) ?? []).some((x) => x.address === ship);
  }

  async shipOrders(ship: string, at_s: bigint): Promise<{ ok: true; orders: import("./orders.ts").ShipOrders } | { ok: false; code: string; message: string }> {
    const r = await this.record(ship, at_s);
    return r.ok ? { ok: true, orders: ordersOf(r.record, await this.#flying(ship, at_s)) } : r;
  }

  async orderShip(o: { ship: string; stops: import("./orders.ts").OrderStop[] | null; loop?: boolean; from?: string; at_s: bigint }): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master gives a ship its orders" };
    const at_s = o.at_s.toString();
    if (await this.#flying(o.ship, o.at_s)) {
      const w = await this.#write("detach_program", { address: o.ship, at_s });
      if (!w.ok) return w;
    }
    const set: Record<string, Json | null> = o.stops
      ? { "orders.stops": o.stops as unknown as Json, "orders.repeat": o.loop ? "loop" : "once", "orders.home": o.from ?? null, "orders.stops_made": 0, "orders.ship_role": ROUTE, "orders.stuck": null }
      : { "orders.stuck": null };
    for (const [kind, value] of Object.entries(set)) {
      // Digits, not a number: a universe second is past what a number holds exactly.
      const w = await this.#write("set_kept", { address: o.ship, kind, value, at_s });
      if (!w.ok) return w;
    }
    if (!o.stops) return { ok: true };
    const w = await this.#write("attach_program", { address: o.ship, program: ROUTE, at_s });
    if (!w.ok) return w;
    // Due at once: telling the kernel the date it already has runs it.
    const r = await this.setCampaignNow(o.at_s);
    return r.ok ? { ok: true } : r;
  }

  async record(address: string, at_s?: number | bigint): Promise<{ ok: true; record: import("./constructs.ts").RecordRead } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the record is read on the game master's machine; seats get what is disclosed to them" };
    const r = await this.#call({ op: "record", address, ...(at_s !== undefined ? { at_s } : {}) });
    return r.type === "record_read" ? { ok: true, record: r as unknown as import("./constructs.ts").RecordRead } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async codes(ask: { scope: string; sheet?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").CodesRead } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "codes are read on the game master's machine" };
    const r = await this.#call({ op: "codes", scope: ask.scope, ...(ask.sheet ? { sheet: ask.sheet } : {}), at_s: ask.at_s ?? 0 });
    return r.type === "codes" ? { ok: true, result: r as unknown as import("./sector.ts").CodesRead } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async sectorMap(ask: { scope: string; sheet?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").SectorMap } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the sector map is read on the game master's machine" };
    const r = await this.#call({ op: "sector_map", scope: ask.scope, ...(ask.sheet ? { sheet: ask.sheet } : {}), at_s: ask.at_s ?? 0 });
    return r.type === "sector_mapped" ? { ok: true, result: r as unknown as import("./sector.ts").SectorMap } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async importSector(ask: import("./sector.ts").SectorImportAsk): Promise<{ ok: true; result: import("./sector.ts").SectorImported } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "sectors are imported on the game master's machine" };
    // Applied, it writes the universe (logged, so players' screens get the systems too); a preview is a read.
    const req = { op: "import_sector" as const, text: ask.text, ...(ask.format ? { format: ask.format } : {}), ...(ask.sheet ? { sheet: ask.sheet } : {}), apply: !!ask.apply, grow: !!ask.grow, ...(ask.metadata ? { metadata: ask.metadata } : {}), ...(ask.route_audience ? { route_audience: ask.route_audience } : {}), ...(ask.route_tier ? { route_tier: ask.route_tier } : {}), at_s: ask.at_s ?? 0 };
    const r = await this.#readOrWrite(req);
    return r.type === "sector_import" ? { ok: true, result: r as unknown as import("./sector.ts").SectorImported } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async rollProfile(ask: { program: string; body: string; reroll?: boolean; apply?: boolean; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").ProfileRolled } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "profiles are rolled on the game master's machine" };
    const r = await this.#readOrWrite({ op: "roll_profile", program: ask.program, body: ask.body, reroll: !!ask.reroll, apply: !!ask.apply, at_s: ask.at_s ?? 0 });
    return r.type === "profile_rolled" ? { ok: true, result: r as unknown as import("./sector.ts").ProfileRolled } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async exportSector(ask: { scope: string; format: import("./sector.ts").SectorFormat; sheet?: string; at_s?: number | bigint }): Promise<{ ok: true; result: import("./sector.ts").SectorExported } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "sectors are written on the game master's machine" };
    const r = await this.#call({ op: "export_sector", scope: ask.scope, format: ask.format, ...(ask.sheet ? { sheet: ask.sheet } : {}), at_s: ask.at_s ?? 0 });
    return r.type === "sector_export" ? { ok: true, result: r as unknown as import("./sector.ts").SectorExported } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async webSlice(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebSlice } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the cosmic web is read on the game master's machine" };
    return this.#node("web_slice", { ...ask }, [], (r) => (r.type === "web_sliced" ? { ok: true, web: (r as unknown as { web: import("./galaxy.ts").WebSlice }).web } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async webCube(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebCube } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the cosmic web is read on the game master's machine" };
    return this.#node("web_slice", { cube: true, ...ask }, [], (r) => (r.type === "web_sliced" ? { ok: true, web: (r as unknown as { web: import("./galaxy.ts").WebCube }).web } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async webGalaxies(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebGalaxies } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the cosmic web is read on the game master's machine" };
    return this.#node("web_slice", { cube: true, haloes: true, ...ask }, [], (r) => (r.type === "web_sliced" ? { ok: true, web: (r as unknown as { web: import("./galaxy.ts").WebGalaxies }).web } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }));
  }

  async webStrands(ask: import("./galaxy.ts").SliceAsk): Promise<{ ok: true; web: import("./galaxy.ts").WebStrands } | { ok: false; code: string; message: string }> {
    if (!this.#mayChart()) return { ok: false, code: "not_gm", message: "the cosmic web is read on the game master's machine" };
    return this.#node("web_slice", { cube: true, strands: true, ...ask }, [], (r) => (r.type === "web_sliced" ? { ok: true, web: (r as unknown as { web: import("./galaxy.ts").WebStrands }).web } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) }), false, true);
  }

  async lifeView(by: { body?: string; fixture?: string; dials?: Record<string, number>; branch?: string }): Promise<{ ok: true; source: string; view: LifeView; held?: string[] } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master reads a world's whole biosphere; players see it through data views" };
    const r = await this.#call({ op: "life_view", ...(by.body !== undefined ? { body: by.body } : {}), ...(by.fixture !== undefined ? { fixture: by.fixture } : {}), ...(by.dials !== undefined ? { dials: by.dials } : {}), ...(by.branch ? { branch: by.branch } : {}) });
    return r.type === "life_viewed" ? { ok: true, source: String(r.source), view: (r as unknown as { view: LifeView }).view, ...((r as unknown as { held?: string[] }).held ? { held: (r as unknown as { held: string[] }).held } : {}) } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async orbitsAt(system: string, at_s: readonly bigint[], bodies?: { address: string; facts: Record<string, number | string | bigint> }[], also?: { address: string; facts: Record<string, number | string | bigint> }[]): Promise<{ ok: true; bodies: OrbitPlaced[] } | { ok: false; code: string; message: string }> {
    // A player seat is told only of the orbits its own audience knows.
    const audience = this.seat.authority === "gm" ? undefined : this.seat.audience;
    const r = await this.#call({ op: "orbits_at", system, at_s: [...at_s], ...(bodies ? { bodies } : {}), ...(also?.length ? { also } : {}), ...(audience ? { audience } : {}) });
    return r.type === "orbits_placed" ? { ok: true, bodies: (r as unknown as { bodies: OrbitPlaced[] }).bodies } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async expects(system: string, address: string, fields: string[], at_s?: bigint): Promise<{ ok: true; fields: { field: string; set: Json | null; expects: Json | null; from?: string; why?: string }[] } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master asks what the science expects" };
    const r = await this.#call({ op: "expects", system, address, fields, ...(at_s !== undefined ? { at_s } : {}) });
    return r.type === "expected"
      ? { ok: true, fields: (r as unknown as { fields: { field: string; set: Json | null; expects: Json | null; from?: string; why?: string }[] }).fields }
      : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async sweep(ask: import("./sweep.ts").SweepAsk, onprogress?: (done: number, total: number) => void): Promise<{ ok: true; result: import("./sweep.ts").Swept } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master sweeps a world's inputs" };
    const no = (r: Raw) => ({ ok: false as const, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) });
    const { at_s, ...rest } = ask;
    const started = await this.#call({ op: "start_job", job: { kind: "sweep", ...JSON.parse(JSON.stringify(rest)), ...(at_s !== undefined ? { at_s } : {}) } });
    if (started.type !== "job_started") return no(started);
    const job = Number(started.job);
    // A few resolves a step, so other asks (a strip's pause, a scene) get in between.
    for (let i = 0; i < 400; i++) {
      const r = await this.#call({ op: "step_job", job, budget: 2 });
      if (r.type === "job_done") return { ok: true, result: r.result as unknown as import("./sweep.ts").Swept };
      if (r.type !== "job_progress") return no(r);
      onprogress?.(Number(r.done_units), Number(r.total_units));
    }
    await this.#call({ op: "cancel_job", job });
    return { ok: false, code: "too_long", message: "the sweep ran past its steps and was stopped" };
  }

  async orbitStability(system: string, opts: { bodies?: { address: string; facts: Record<string, number | string> }[]; at_s?: bigint } = {}): Promise<{ ok: true; verdict: string; checks: StabilityCheck[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "orbit_stability", system, ...(opts.bodies ? { bodies: opts.bodies } : {}), ...(opts.at_s !== undefined ? { at_s: opts.at_s } : {}) });
    return r.type === "orbit_stability_is"
      ? { ok: true, verdict: String(r.verdict), checks: (r as unknown as { checks: StabilityCheck[] }).checks }
      : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async campaignNow(): Promise<{ ok: true; at_s: bigint; set: boolean } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "campaign_now" });
    if (r.type !== "campaign_now_is") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    // A universe second, read exact (the reply is decoded with its long integers whole).
    const x = r as unknown as { at_s: number | bigint | string; set?: boolean };
    return { ok: true, at_s: BigInt(x.at_s), set: x.set === true };
  }

  async setCampaignNow(at_s: bigint): Promise<{ ok: true; state_hash: string } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master moves the campaign's now" };
    // A write intent, so players replaying the game master's log move their now too.
    const w = await this.#write("set_campaign_now", { at_s: at_s.toString() });
    return w.ok ? { ok: true, state_hash: String(w.reply.state_hash ?? (await this.stateHash())) } : w;
  }

  async enterSheet(ask: Parameters<ViewSession["enterSheet"]>[0]): ReturnType<ViewSession["enterSheet"]> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master enters a star system" };
    const r = await this.#readOrWrite({ op: "enter_sheet", ...ask });
    if (r.type !== "sheet_entered") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    return { ok: true, entered: r as unknown as import("./sol.ts").SheetEntered };
  }

  async calendar(): Promise<CalendarRead | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "calendar" });
    if (r.type !== "calendar_is") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    return calendarRead(r);
  }

  async setCalendars(calendars: PackCalendar[], shown?: string): Promise<CalendarRead | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master sets the campaign's calendars" };
    // A write intent, so players replaying the game master's log read the same calendar.
    const w = await this.#write("set_calendars", { calendars: calendars as unknown as Json, ...(shown !== undefined ? { shown } : {}) });
    if (!w.ok) return w;
    return w.reply.type === "calendar_is" ? calendarRead(w.reply) : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async linksIn(ask: { bounds?: string; audience?: string } = {}): Promise<{ ok: true; links: import("./your-systems.ts").RecordLink[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "links_in", ...ask });
    return r.type === "links_listed" ? { ok: true, links: (r as unknown as { links: import("./your-systems.ts").RecordLink[] }).links } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async lightsIn(ask: { bounds?: string; audience?: string } = {}): Promise<{ ok: true; lights: import("./placed-lights.ts").PlacedLight[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "lights_in", ...ask });
    return r.type === "lights_listed" ? { ok: true, lights: (r as unknown as { lights: import("./placed-lights.ts").PlacedLight[] }).lights } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async groundworksOn(ask: { world: string; at_s?: number; audience?: string }): Promise<{ ok: true; works: import("./groundworks.ts").Groundwork[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "groundworks_on", ...ask });
    return r.type === "groundworks_listed" ? { ok: true, works: (r as unknown as { groundworks: import("./groundworks.ts").Groundwork[] }).groundworks } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async readDams(ask: { system: string; body: string; at_s?: number; wall?: [number, number][]; crest_m?: number; through?: [number, number]; height_m?: number; freeboard_m?: number; most?: number; near?: [number, number][]; within_m?: number; storm?: import("./groundworks.ts").DamStorm }): Promise<{ ok: true; read: import("./groundworks.ts").DamsRead } | { ok: false; code: string; message: string }> {
    // quick: the ground that is drawn, landed on and judged is the quick survey's; the full one has its rivers elsewhere.
    const r = await this.#call({ op: "read_dams", quick: true, ...ask });
    return r.type === "dams_read" ? { ok: true, read: (r as unknown as { dams: import("./groundworks.ts").DamsRead }).dams } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async setLight(d: import("./placed-lights.ts").LightDraft): Promise<{ ok: true; light: string } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master writes the record; seats ask" };
    const w = await this.#write("set_light", { ...d });
    return !w.ok ? w : w.reply.type === "light_set" ? { ok: true, light: String(w.reply.light) } : { ok: false, code: "unexpected", message: JSON.stringify(w.reply) };
  }

  async setLink(ask: { id: string; a: string; b: string; name?: string; kind?: string; one_way?: boolean; withdraw?: boolean }): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the game master writes the record; seats ask" };
    const w = await this.#write("set_link", { ...ask, at_s: 0 });
    return w.ok ? { ok: true } : w;
  }

  async localStars(ask: { centre?: string; radius_pc?: number; t_myr?: number; systems?: string[]; limit?: number }): Promise<{ ok: true; local: Json } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "the galaxy's stars are drawn on the game master's machine" };
    const r = await this.#call({ op: "local_stars", ...ask } as unknown as Json);
    return r.type === "local_stars_read" ? { ok: true, local: (r as unknown as { local: Json }).local } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async starEngines(ask: { system: string; span_s?: number; points?: number; try_form?: Json }): Promise<{ ok: true; read: import("./star-engines.ts").StarEnginesRead } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "a star's engines are worked out on the game master's machine" };
    const r = await this.#call({ op: "star_engines", ...ask } as unknown as Json);
    const read = r.type === "star_engines_read" ? readStarEngines((r as unknown as { engines: Json }).engines) : null;
    return read ? { ok: true, read } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async holdingsIn(ask: { bounds: string; layer: string; audience?: string }): Promise<{ ok: true; holdings: import("./overlay.ts").Holding[] } | { ok: false; code: string; message: string }> {
    const { bounds, ...rest } = ask;
    const r = await this.#call({ op: "holdings", inside: true, place: bounds, ...rest });
    return r.type === "holdings_listed" ? { ok: true, holdings: (r as unknown as { holdings: import("./overlay.ts").Holding[] }).holdings } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async listSystems(): Promise<{ ok: true; systems: ListedSystem[] } | { ok: false; code: string; message: string }> {
    const r = await this.#call({ op: "systems" });
    return r.type === "systems_listed" ? { ok: true, systems: (r as unknown as { systems: ListedSystem[] }).systems } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async formationRecord(system: string): Promise<{ ok: true; result: import("./formation-record.ts").FormationRecordRead } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") return { ok: false, code: "not_gm", message: "only the game master reads how a system was made" };
    const r = await this.#call({ op: "formation_record", system } as never);
    return r.type === "formation_record" ? { ok: true, result: r as unknown as import("./formation-record.ts").FormationRecordRead } : { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
  }

  async resolvedSystem(system: string, at_s?: bigint, branch?: string): Promise<{ ok: true; result: SystemResolved } | { ok: false; code: string; message: string }> {
    if (this.seat.authority !== "gm") {
      // A player's seat gets the system as its own audience knows it: the facts its scene shows, and nothing worked out from the rest.
      if (branch !== undefined) return { ok: false, code: "not_gm", message: "only the game master reads resolved systems" };
      const r = await this.scene(system);
      return r.ok ? { ok: true, result: systemKnown(r.scene) } : { ok: false, code: "unexpected", message: r.message };
    }
    const era = `${this.#era}|${this.#stackHash}`;
    const key = `${branch ?? ""}|${system}|${at_s ?? ""}`;
    const hashNow = () => (branch !== undefined ? this.branchStateHash(branch) : this.stateHash());
    const hit = this.#systems.get(key);
    if (hit && hit.era === era) {
      // Kept from this era: confirm with the kernel's own state hash (a cheap ask) before handing it back.
      const [now, then] = await Promise.all([hashNow(), hit.hash]);
      if (now === then && now !== "" && era === `${this.#era}|${this.#stackHash}`) {
        this.#systems.delete(key);
        this.#systems.set(key, hit);
        return hit.answer;
      }
    }
    // Not kept: the hash and the read are queued back to back, so nothing comes between them and the read keeps its
    // place ahead of any picture read (picture-queue.test.ts).
    const entry = { era: `${this.#era}|${this.#stackHash}`, hash: hashNow(), answer: this.#readSystem(system, at_s, branch) };
    const answer = entry.answer;
    this.#systems.delete(key);
    this.#systems.set(key, entry);
    while (this.#systems.size > SYSTEMS_KEEP) this.#systems.delete(this.#systems.keys().next().value!);
    void answer.then((r) => {
      if (!r.ok && this.#systems.get(key)?.answer === answer) this.#systems.delete(key);
    });
    return answer;
  }

  /** How many plain system reads the session holds now (tests and the performance readout). */
  get systemsKept(): number {
    return this.#systems.size;
  }

  async #readSystem(system: string, at_s?: bigint, branch?: string): Promise<{ ok: true; result: SystemResolved } | { ok: false; code: string; message: string }> {
    const text = await this.#serial(() => this.#client.callRaw(encodeRequest({ op: "resolved_system", system, picture_keys: true, ...(at_s !== undefined ? { at_s } : {}), ...(branch ? { branch } : {}) })));
    const r = JSON.parse(text) as Raw;
    if (r.type !== "system_resolved") return { ok: false, code: String(r.code ?? "unexpected"), message: String(r.message ?? JSON.stringify(r)) };
    // A birth second is past 2^53: read from the reply's own digits, not through a double (it would be 32 s coarse).
    const birth = birthDigits(text);
    const got = r as unknown as SystemResolved;
    // The spec carries the same birth second; it goes back to the kernel (a look-ahead) as digits, exact.
    const spec = got.spec && birth !== undefined ? { ...got.spec, birth_s: String(birth) } : got.spec;
    return { ok: true, result: { ...got, ...(birth !== undefined ? { birth_s: String(birth) } : {}), ...(spec ? { spec } : {}) } };
  }

  async kernelVersion(): Promise<string> {
    return (await this.kernelIdentity()).build;
  }

  async kernelIdentity(): Promise<KernelIdentity> {
    const h = (await this.#client.info()) as { kernel_version: string; build?: string; generator_epoch?: number };
    return { version: h.kernel_version, build: h.build ?? h.kernel_version, epoch: typeof h.generator_epoch === "number" ? h.generator_epoch : null };
  }

  device(): DeviceEdge | undefined {
    const c = this.#client.capability;
    return c ? { tier: c.tier, unitsPerSecond: c.unitsPerSecond } : undefined;
  }

  pending(): readonly Intent[] {
    return [...this.#pending];
  }
}

/** The top-level `birth_s` of a `system_resolved` reply, exact, from its digits (the kernel writes it after `spec`). */
export function birthDigits(text: string): bigint | undefined {
  const m = /"birth_s":(-?\d+)[,}]/.exec(text);
  return m ? BigInt(m[1]!) : undefined;
}

/** Ops whose reply carries a universe second the caller reads whole (decoded exact, as bigints). */
const EXACT_REPLY_OPS: ReadonlySet<string> = new Set(["campaign_now"]);

async function call(client: KernelClient, request: unknown, lane = false): Promise<Raw> {
  // Times are bigints in the protocol types and are written as exact digits. Flight ops cross the flight door
  // (present.ts): their dates leave as universe seconds and come back, exact, as seconds from the present.
  if (!lane) {
    if (EXACT_REPLY_OPS.has((request as { op?: string }).op ?? "")) return decodeExact(await client.callRaw(encodeRequest(request))) as Raw;
    if (crossesFlightDoor(request)) return flightReplyIn(decodeExact(await client.callRaw(encodeRequest(flightRequestOut(request))))) as Raw;
    const carried = flightIntentOut(request);
    if (carried) return flightReplyIn(decodeExact(await client.callRaw(encodeRequest(carried)))) as Raw;
    return JSON.parse(await client.callRaw(encodeRequest(request))) as Raw;
  }
  // OT2: on the binary lane, packed channels arrive as raw bytes beside the text and come back as typed arrays.
  const lanes: ArrayBuffer[] = [];
  const text = await client.callRaw(encodeRequest(request), lanes);
  return parseLane(text, lanes) as Raw;
}

function calendarRead(r: Raw | Record<string, Json>): CalendarRead {
  const c = r as unknown as { calendar?: PackCalendar; source?: string; calendars?: PackCalendar[]; shown?: string };
  return { ok: true, ...(c.calendar ? { calendar: c.calendar } : {}), ...(c.source === "campaign" ? { source: "campaign" as const, calendars: c.calendars ?? [], ...(c.shown ? { shown: c.shown } : {}) } : {}) };
}
