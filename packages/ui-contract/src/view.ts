// The view contract (H8.1) and the hanging-configuration parameter schema
// (H8.9). A view is a plug-in: it receives a scene, draws it with theme
// tokens and marks from the symbology, and may send intents. It never reads
// kernel state and never computes physics.
import type { Cost } from "../../contracts/src/index.ts";
import type { IntentSchema } from "./intent.ts";
import type { Mark } from "./mark.ts";
import type { SceneSubject, SystemScene } from "./scene.ts";
import type { DeriveRef, PackCalendar, ViewSession } from "./session.ts";
import type { ChangeRequest } from "./physics.ts";
import type { Json } from "./json.ts";
import type { Lens } from "./lens.ts";
import type { PlayerScene } from "./player-scene.ts";

/** Drawing tiers, richest first after `still`. `gpu-ultra` (VP4): passes that hammer the GPU, reached only when the speed probe places the device there (renderer probe.ts). */
export type Tier = "still" | "gpu-ultra" | "gpu-high" | "gpu-basic" | "canvas" | "text";

export interface TopicQuery {
  addresses?: string[];
  quantity_kinds?: string[];
  event_kinds?: string[];
  /** Subject kinds, as the scene's `kind` fact gives them (player scenes). */
  kinds?: string[];
}

/** One setting, described for Orac first: name, type, range, default, unit, meaning, cost. */
export interface ParamSpec {
  name: string;
  type: "number" | "integer" | "boolean" | "enum" | "string" | "list";
  default: Json;
  meaning: string;
  range?: [number, number];
  options?: string[];
  unit?: string;
  /** Shown as a plain control to people; everything else is for Orac or the raw document. */
  promoted?: boolean;
  /**
   * What the setting costs the device when it is engaged (H8.9): a boolean
   * when true, a number when above its default, text or a list when not the
   * default. Enums give a cost per option in `cost_options` instead.
   */
  cost?: Cost;
  cost_options?: Record<string, Cost>;
  /** Where the setting sits in the full list Orac and the raw document see: what is shown, how it looks, how it behaves. */
  group?: "content" | "look" | "behaviour";
}

/** One applied change, kept so it can be undone by a further, opposite intent. */
export interface AppliedEdit {
  address: string;
  field: string;
  before: { value: Json; display: string };
  after: { value: Json; display: string };
  event_id: string;
  /** Made in one deed with the entry before it: Undo and Redo take the two together. */
  joined?: true;
  /** When it was dated, where that is not the time in view: taking it back is dated no earlier, or it would still stand. */
  at_yr?: number;
}

/** Shared, reactive state of one workspace: what is selected, what time it is, what mode. */
/** A what-if branch in the workspace: its kernel id, its name, and the edits made on it in order. */
export interface WhatIf {
  id: string;
  label: string;
  /** Opened at this ruler time. */
  from_yr: number;
  edits: AppliedEdit[];
  /** The values the branch sets, keyed "address#field", laid over the main line's. */
  applied: Record<string, { value: Json; display: string; event_id: string }>;
}

export interface Workspace {
  selection: string | null;
  /** The party's ship (party.ts): Voyages starts where it is, Land lands it. Kept with the campaign. */
  party?: import("./party.ts").PartyShip | null;
  setParty?(p: import("./party.ts").PartyShip | null): void;
  /** "Could be…" suggestions the GM asked to stop, as "address#record" (ED10); kept with the campaign. */
  could_quiet?: string[];
  /** Things being made or changed by hand, not saved yet (making.ts); kept with the campaign, never sent. */
  drafts?: import("./making.ts").Draft[];
  /** The draft in front, by its key, and the part open in it. */
  making?: { draft: string; part: string | null } | null;
  /** The readings chosen by pressing a unit (figures.ts `withChoice`), per kind and scale class; kept with the campaign. */
  unit_choices?: import("./figures.ts").UnitChoices;
  /** Keep a reading for a kind and what it is about (null puts the scheme's back). */
  setUnitChoice?(kind: string, about: import("./figures.ts").About | undefined, reading: string | null): void;
  /** Where the GM put each pack overlay (overlay.ts), by overlay id; kept with the campaign. */
  overlay_anchors?: Record<string, import("./overlay.ts").OverlayAnchor>;
  /** Place an overlay (null takes it off the map). */
  setOverlayAnchor?(id: string, a: import("./overlay.ts").OverlayAnchor | null): void;
  /** The viewer's view style and "seen from" (rule 12), kept on the device; a view draws `viewOptions(spec, view).shown`. */
  view?: import("./view-controls.ts").ViewChoice;
  /** A view says the viewer turned it by hand: the choice becomes Free. */
  turned?(): void;
  /** A view sets the viewer's choice for them, as a press of its own asks (the size comparison's Gallery opens in True). */
  pickView?(c: import("./view-controls.ts").ViewChoice): void;
  /**
   * The session clock, `sse.clock/2` (clock.ts, TP3): the campaign's now, the time in view and the calendar's start in
   * whole seconds, with the rate and pace. The shell's is always set; the years below are read from it. Optional so
   * plain test workspaces need not build one.
   */
  time?: import("./clock.ts").SessionClock;
  /** Put the whole clock (a save reopened, a campaign moved to another system's present, a kept look-ahead). */
  setClock?(c: import("./clock.ts").SessionClock): void;
  /** Move the campaign's now by a span in whole seconds and look at it there (the Play desk's clock). */
  stepCampaign?(span_s: bigint): void;
  /** The time being viewed (the ruler's stroke), in years for display: the clock's `view_s`. Views derive and draw at it. */
  readonly now_yr: number;
  /**
   * The campaign's own now (U11): the date in the story, which players'
   * screens follow. Viewing another time never moves it; setCampaignNow does.
   * Optional so views built before it keep working.
   */
  readonly campaign_now_yr?: number;
  /** Where the campaign's calendar starts (day 1 of year 1) on this system's time: its present when the campaign opened. */
  readonly campaign_epoch_yr?: number;
  /**
   * The picture's clock (CLK1, picture-clock.ts): what every moving thing on screen reads its time from, and how fast
   * time is passing (0 while stopped). Follows the time in view; the ruler's play and the Play desk's clock set its rate.
   */
  clock?: import("./picture-clock.ts").PictureClock;
  /** Bring the picture's clock to the time in view (a step, a bookmark, a save opened, a moved epoch): reactive on that time. */
  followClock?(): void;
  /** Set how fast time passes on screen, clock seconds per real second (0 stops it). */
  setRate?(rate: number): void;
  /** The top pack's calendar, when a pack gives one (kernel `calendar`), or a real-sky system's own; dates count in it. */
  pack_calendar?: PackCalendar | null;
  /**
   * The universe second the viewed system was born (kernel `resolved_system`'s `birth_s`): the screen's years count
   * from it, so the second drawn is the birth second plus the screen's age (`drawnSecond`). Absent or null for the campaign's own scene.
   */
  birth_s?: bigint | null;
  mode: "edit" | "view";
  /** The GM's desk (Explore, Edit, Play): the "Known to" eyes show on Edit and Play only (SV2). */
  desk?: "explore" | "build" | "run";
  /** Players' screens connected now (the share's count): while any are, a reveal is held two seconds (SV2). */
  players_online?: number;
  /** What the time ruler opens on for this desk at this level (TM6, top-level 12.1); `key` changes on a desk or level switch. */
  ruler_opens?: { key: string; span: number | string | null };
  /** The GM chose a ruler span: a length of time, or null for the whole history; the shell keeps it for this desk and level. */
  setRulerSpan?(span: number | null): void;
  /** True once the campaign has been shared with players: secrecy has become relevant (SV2). */
  shared?: boolean;
  /**
   * The Land screen's live landing (renderer's `LandingShow`), a few times a second at most. The shell keeps the
   * latest; "Send this view" from the Land screen sends it to the table, and while the table watches it each update
   * goes on to them. Nothing reaches the table until the GM sends.
   */
  sendLanding?: (show: Json) => void;
  /** Bookmarks (PB2b): where the GM was and how they looked, kept with the campaign, in the order the GM put them. */
  bookmarks?: import("./bookmark.ts").Card[];
  /** A card of where the GM is now, without adding it to the list (Keep on Live, Update from live). Set by the shell. */
  markHere?: () => import("./bookmark.ts").Card;
  /** The one way a view becomes a postcard: `markHere` with its date fixed to now, and with the weather drawn on it
   * (`weatherOn`). The camera bar's shutter and a world's "Take a postcard" both use it. Set by the shell. */
  postcardHere?: () => import("./bookmark.ts").Card & { at_yr: number };
  /** The day's weather drawn on the view in front, by its date; kept current by a view that draws one. Null or absent:
   * none is drawn. */
  weatherOn?: import("./view-controls.ts").ShownWeather | null;
  /** The camera of the view in front (PC1), kept current by a view that has one (the globe, a True view); the shell
   * puts it on a bookmark made here. Null or absent: the view has no camera of its own to keep. */
  camera?: import("./pose.ts").Pose | null;
  /** What the True view in front's camera meter last read (camera.ts), kept current by that view, so the camera's dials
   * on the view controls show the shutter auto is using. Null or absent: no meter here. */
  metered?: import("./camera.ts").CameraMetered | null;
  /** The camera bar's lens dial (CB1): the focal length the view in front draws at, mm, kept current by a view with a
   * zoom (System 3D, True and Wireframe). Null or absent: the view has no zoom, so the bar shows no lens dial. */
  zoom?: { mm: number } | null;
  /** The camera bar asks the view in front for a focal length, mm; the view takes it once (by `n`) and clears it. */
  zoomAsk?: { mm: number; n: number } | null;
  /** UR8: something afloat in a world's air to be seen from beside it there: the ground view goes down into the air to
   * it, on a world with ground too. Null or absent: the ground. */
  airAsk?: { id: string; body: string; /** From a card: where to watch it from and which way. */ from?: { seat: import("./bookmark.ts").AirSeat; pose: import("./pose.ts").Pose }; /** A way through that air to watch it go, planned or in hand (DV1). */ way?: import("./air-way.ts").AirWay } | null;
  /** How the ground view watches a craft held in the air now (HL1), kept current by it for a card, with `camera`. */
  airSeat?: (() => import("./bookmark.ts").AirSeat) | null;
  /** The sensor panel asks the Workshop's Sensors maker (CB3) to open on a new blend started from a lens (`from`), or on
   * a blend of the viewer's own to edit; each ask is new (`n`). Null or absent: the maker opens on its own list. */
  blendAsk?: { from: string; edit: boolean; n: number } | null;
  /** OS1: open the Ship builder on one of the campaign's own designs, as just kept (Orac's Accept); each ask is new (`n`).
   * The builder takes it once and clears it. Null or absent: it opens on its own list. */
  yardAsk?: { design: string; n: number } | null;
  /** FC1: what the view in front says about framing the selection (its ladder's steps and the one in view), for the
   * strip on the place line; null or absent where the view has no framing. */
  framing?: import("./framing.ts").Framing | null;
  /** The one frame (track UF): what the view in front hands the frame round it (words, scale, time, Home), kept
   * current by a view whose module says `frame`; null or absent elsewhere. */
  frame?: import("./frame.ts").FrameFill | null;
  /** FC1: frame an object in the view in front (the strip, the picker). The view takes it once and clears it. */
  frameAsk?: import("./framing.ts").FrameAsk | null;
  /** A camera to go to, set by the shell when a bookmark with a pose is opened. The view whose camera it is about
   * takes it once and clears it. */
  aim?: import("./pose.ts").Pose | null;
  /** The Playbook (PB3): the GM's presets in chapters, pages and sections, kept with the campaign. */
  playbook?: import("./playbook.ts").Playbook;
  /** What is on each role's console (CN1), kept with the campaign. */
  consoles?: import("./console.ts").Consoles;
  /** Whose work is in the campaign (credits.ts), saved with it. */
  credits?: import("./credits.ts").Credit[];
  /** Where each of the campaign's things was published (push to the store, PS3: one home), saved with it. */
  homes?: import("./push.ts").PushHome[];
  /**
   * True while nothing on the stage can be seen or should compete with a door (the start sheet covers it, or a door is
   * entering a system): views hold their heavy kernel reads (True faces, the sky) until it clears. Set by the shell.
   */
  held?: boolean;
  /** A ride is carrying the date along (TL9): the sky fills in at its rests, so each date's ships are read at once. */
  rides?: boolean;
  /** Layouts the GM made (PB13): players' screen documents with `mine.` ids, kept with the campaign. */
  layouts?: import("./screen.ts").ScreenDoc[];
  /** How the campaign's old screens look (tube.ts), kept with the campaign and sent to players' screens. */
  old_screens?: import("./tube.ts").OldScreens;
  /** False: films don't say how fast they run (speed-mark.ts). Kept with the campaign and sent to players' screens. */
  speed_marks?: boolean;
  /** The table, for the Switchboard (PB2): the board, roles and screens, and the ways to change what they show. */
  table?: import("./board.ts").TablePort;
  /** A site a link asked to land at (`~surface?site=lat,lon`): the Land screen takes it once its world is read, then clears it. */
  landing_site?: { body: string; lat_deg: number; lon_deg: number; time?: "dawn" | "midday" | "dusk" | "night"; lander?: string; launch?: import("./place.ts").SiteLaunch; arrive?: import("./place.ts").Arrive; /** Only where to land next, by this name (a set was put down there): nobody on the ground is moved for it. */ next?: string; /** The landing starts by itself once its way down is planned (a postcard that flies its landing, TL8), or the launch once its rocket stands (LP6). */ fly?: "landing" | "launch" } | null;
  /** TG10: every tag in the campaign, as last read (the shell keeps it current); null for a player, or until it is read. */
  tags?: import("./tags.ts").TagsRead | null;
  /** The tag or group lit on the map now (the `light_tags` command); null: none. */
  litTags?: import("./tags.ts").LitTags | null;
  /** RF1: the resource lit on the map now (the `light_resource` command), by its kind's id; null: none. */
  litResource?: string | null;
  /** RF2: the ship whose refuelling places are lit (the `light_refuel` command), by its address; null: none. */
  litRefuel?: string | null;
  /** Values applied by intents in this session, keyed "address#field", shown until scenes come from the kernel. */
  applied: Record<string, { value: Json; display: string; event_id: string }>;
  /** Bumped whenever an intent is applied, so views can refresh history. */
  revision: number;
  /** Set by the shell: a move of the revision held back for a run of writes is made now (a person's own edit, ED16). */
  reviseNow?(): void;
  /** Edits that can be undone, newest last; undone edits that can be redone. */
  undo: AppliedEdit[];
  redo: AppliedEdit[];
  /** The screen document in front of the GM ("system", "physics", ...). */
  screen: string;
  /** The flow on the bench in the flow editor, with the values it was opened for. */
  bench: { flow: string; node?: string; ref?: DeriveRef; label?: string; thing?: string; block?: string } | null;
  /** CT1: the last "Run now for this world" of a flow (`run_flow`), for the flow editor to show. */
  flowRun?: import("./flow-starts.ts").FlowRunNow | null;
  /** CT2: what the campaign's own chains gave, by the start point they ran at; and what they read (the system in view). */
  own?: Record<string, import("./own-chains.ts").OwnRow[]>;
  ownFrom?: (() => import("./own-chains.ts").OwnFrom | null) | undefined;
  /** Physics change requests: drafts, adopted, declined. */
  requests: ChangeRequest[];
  /** The campaign's physics changes by hand (track BE): the adopted sets, saved with the campaign, and the open draft. */
  changes?: import("./changes.ts").PhysicsChanges;
  /**
   * The open what-if branch (U4), or null. While one is open, edits go to it
   * and the main line does not move until the GM keeps it.
   */
  branch?: WhatIf | null;
  /**
   * Add with the ghost first (ED4, editing design section 5): the body things are added round, while the chart's ghost
   * follows the pointer (`a_au` null), and where it was dropped (`a_au` set) for Add here to take. Never saved.
   */
  adding?: {
    host: string;
    label: string;
    a_au: number | null;
    /** What the ghost puts down: a world (Add here, the default) or a construct (a stock ship, station or site, P5a). */
    what?: "world" | "construct";
    /** Where it was dropped: the angle round the host (degrees, as the chart draws) and, for a construct, the world it rested on. */
    angle_deg?: number;
    world?: string;
  } | null;
  /** The GM's lens (H8.6): which layers, card fields and tools show. Never changes data. */
  lens?: Lens;
  /** How much every card, number and why? says (top-level design 2.4). Presentation only; Science when absent. */
  depth?: import("./depth.ts").Depth;
  /** The scene the lens looks through, for lenses that show what an audience knows; null while none is needed. */
  lensScene?: PlayerScene | null;
  select(address: string | null): void;
  /** Put a flow on the bench and show the physics screen. */
  openFlow(flow: string, from?: { node?: string; ref?: DeriveRef; label?: string; thing?: string; block?: string }): void;
  /** Add a request, or replace the one with the same id. */
  fileRequest(r: ChangeRequest): void;
  /** The physics in force changed: re-derive everything. */
  notePhysics(): void;
  setTime(yr: number): void;
  /** Look at a date typed loosely (the `date` command, through the shell's one door): why not, in words, or null. */
  lookAtDate?(when: string): Promise<string | null>;
  /** Move the campaign's now (U11). */
  setCampaignNow?(yr: number): void;
  /** Record an applied edit. `as` says whether it is a new edit (clears redo), an undo or a redo. */
  noteApplied(edit: AppliedEdit, as?: "edit" | "undo" | "redo"): void;
}

export interface ViewContext {
  session: ViewSession;
  workspace: Workspace;
  params: Record<string, Json>;
  mark(subject: SceneSubject): Mark;
  /** The one picture behind the levels (renderer `LevelPicture`), which a view that has it draws into in place of a canvas
   * of its own. Absent: a still, a page with several views. */
  picture?: object;
  /** The symbols in force, their legend and (on the symbols screen) the choice of grammar. */
  symbology?: import("./symbology.ts").SymbologyHost;
  /** Style documents (H8.9) this shell knows, the device tier they are checked for, and a way to keep an edited one. */
  styles?: StylesHost;
  /** V3 gap 23: hand a subject to Minerva, the storyteller, to describe from what one audience knows (absent where she cannot run). */
  describe?(address: string): void;
  /** OS1: open Orac with a request written in, for the GM to finish and send (absent where he cannot run). */
  askOrac?(request: string): void;
  /** Open a page of Help. */
  openHelp?(page: import("./screen-commands.ts").HelpPage): void;
  /** A view adopted systems into the campaign (e.g. "Grow a system here"): the shell puts them on its list so they open like any other. */
  adopted?(systems: readonly { system: string; title: string }[], note: string, state_hash: string): void;
  /** Making and editing by hand (track MK): the drafts, and the one door that changes them; why not, in words. */
  making?: { desk: import("./making-desk.ts").MakingDesk; run(command: string, args?: Record<string, Json>): Promise<string | undefined> };
  /** MS2: try a figure of the scenario in front, or put it back (the `scenario_set` and `scenario_reset` commands). */
  openScenario?(scenario: string): void;
  setScenario?(figure: string, value: number): void;
  resetScenario?(figure?: string): void;
  /** MS4: put the scenario in front on the map, or take it off (the `scenario_fly` and `scenario_unfly` commands); why not, in words. */
  flyScenario?(on: boolean): Promise<string | void>;
  /** CT1: run a flow fresh for the world on the bench (the `run_flow` screen command). It changes nothing. */
  runFlow?(flow: string): void;
  /** Go to the Edit desk, staying on the screen in front (the `desk` command), where what a view shows can be changed. */
  toEdit?(): void;
  /** A pack's pages (track PP): the screens a page may open, and the one way a page acts (a screen, a desk or one of
   * the pack's walks, through the same door as the front page), and the way back to where they were opened from. Absent
   * where pages are only read. */
  pages?: { screens: ReadonlySet<string>; open(a: import("./pack-pages.ts").PageOpens | { walk: string }): void; back?: { to: string; go(): void } };
  /** CT2: put a chain of the campaign's own, or a new start for one, in the draft (the `start_chain` command). */
  startChain?(a: import("./own-chains.ts").ChainAsk): void;
  /** TG10: light a tag or a whole group on the map, or turn it off (the `light_tags` command). */
  lightTags?(lit: import("./tags.ts").LitTags | null): void;
  /** RF1: light every world here that holds some of a resource, or turn it off (the `light_resource` command). */
  lightResource?(kind: string | null): void;
  /** RF2: light every world here where a ship can fill its tanks, or turn it off (the `light_refuel` command). */
  lightRefuel?(ship: string | null): void;
  /** TG10: open Find on a search ("#water"), as the card's "Find others" does (the `find` command). */
  find?(query: string): void;
  /** CT4: work a world out from the start again (the `redo_world` command). */
  redoWorld?(world: string): void;
  /** CT3b: put other starts for a shipped flow in the draft (the `change_starts` command). */
  changeStarts?(a: import("./own-chains.ts").StartsAsk): void;
  /** Go to a place, as a link or a step on the place line does (DN5: `groundPlace`, the zoom down onto the ground). */
  goPlace?(place: import("./place.ts").Place): void;
  /** UR8: see a craft in orbit where it is, beside its world, in the system's True picture. Absent where none can be shown. */
  goBeside?(construct: string, /** Its way through a world's air, to watch it go (DV1). */ through?: { world: string; way: import("./air-way.ts").AirWay }): void;
  /** Put a ship, station or site on a world's ground at a spot (CP1, the `add_construct` command). */
  putOnGround?(at: { world: string; lat_deg: number; lon_deg: number }): void;
  /** Open a system in the chart (Y5e: Go there on a star in the sky, once it has grown into a system). */
  showSystem?(system: string): void;
  /** Open Publish to Explorers on a pick (push to the store, PS7): `pack:<id>`, or things as `family/id` (`designs/<id>`).
   * The shell runs the `publish` screen command. Absent where publishing is not offered. */
  publish?(pick: readonly string[]): void;
  /** The catalogued Solar System (packs/base-sol, read once by the shell), for reference worlds; null where it cannot be read. */
  solSheet?(): Promise<import("./sol.ts").SolSheet | null>;
  /** Range rings to draw (RK12): who holds the weapon (a body's address), its name, and the rings from `rangeRings`. Absent or empty: none. A pack's weapons feed it; the chart draws it under the HUD (layer `range`). */
  rangeRings?(): readonly { holder: string; label: string; rings: readonly import("./range-rings.ts").RangeRing[] }[];
  /**
   * Ships on the chart (TV5): every ship in the system shown, at the date shown (kernel `ships_at`, read by the shell
   * as the clock moves), and the tracks asked for so far (kernel `flight_track`), by construct. Null: none to draw.
   * `next`: the same a second later, read while a craft of the campaign's own is under way, so that its engines' push shows between whole seconds.
   */
  ships?(): { now: import("./ships.ts").ShipsAt; next?: import("./ships.ts").ShipsAt | null; at_s: number; tracks: ReadonlyMap<string, import("./ships.ts").Track>; figures?: import("./flight-hud.ts").FlightFiguresRead | null; lightTo?: (construct: string, to: string | null) => void } | null;
}

/** What a shell offers views about style documents. Presentation only: kept on the device, never in the universe. */
export interface StylesHost {
  registry(): readonly import("./style.ts").StyleDoc[];
  /** This device's measured tier (basic, standard, capable). */
  tier(): string;
  /** Every view this shell can mount, GM and player, with its schema. */
  views(): readonly ViewModule<unknown, unknown>[];
  /** Keep an edited style (replaces one with the same id); null removes every kept style. */
  keep(doc: import("./style.ts").StyleDoc | null): void;
}

/**
 * What a player view gets (H8.1): its parameters, a selection shared with the
 * other views of its screen, and a way to send intents. No session, no
 * workspace: a player view sees only the scene built for its audience.
 */
export interface PlayerContext {
  params: Record<string, Json>;
  /** The screen's vocabulary layer: words and units for fields. */
  vocab: import("./player-scene.ts").Vocab;
  selection(): string | null;
  select(address: string | null): void;
  /** Ask for something (an intent); the host sends it through its seat. Absent on read-only screens. */
  send?(intent: import("./intent.ts").Intent): Promise<unknown>;
  /** Marks for player subjects, from the screen's symbology under its theme (absent: views draw plain discs). */
  mark?(subject: import("./player-scene.ts").PlayerSubject): Mark;
  /** The landing the table is watching now (landing.ts `LandingShow`, as the GM sent it), or null. Read it in an effect: it changes. */
  landing?(): import("./landing.ts").LandingShow | null;
  /** Where this screen sees a landing from, when that is its own and not the game master's; null to go with the game master. */
  landing_view?: { get(): string | null; set?(v: string | null): void };
  /** The party's ship as its own display reads it (RG2): this seat's own kernel at the campaign's date. Null while it is read, or with no ship. */
  flight?(): import("./flight-hud.ts").ShipOnDisplay | null;
  /**
   * The system this screen is at, set out for the picture the game master's chart draws (system-chart SystemPicture):
   * what this seat's own kernel answers for its own audience, at the campaign's date. Null while it is being read.
   * Absent on a sealed seat, which has no kernel, and where the page offers none: the part draws its plain picture.
   */
  picture?(): { ctx: ViewContext; scene: SystemScene; /** The worlds whose faces it may draw. */ faces: ReadonlySet<string>; /** The device is on its lightest settings: the plain 3D picture, not True. */ light: boolean } | null;
  /** This seat's own reads of that landing's world (granted for it alone). Absent on a sealed seat, which has no kernel. */
  ground?: import("./landing.ts").LandingGround;
  /** Which of the part's own controls the screen has on (AT13); absent: every declared control is on. Read with `controlOn`. */
  controls?: Readonly<Record<string, boolean>>;
  /**
   * The control set of the interface kit the role wears (AT14, Atlas `controlSetOf`): parts that draw their controls
   * in the kit's look read it (chart-grammar KitControl). Absent: the plain set, as before.
   */
  control_set?: import("./atlas/controlset.ts").ControlSet;
  /** The brand the role wears (its card): whose paper a book is on. Read it in an effect: it changes. */
  brand?(): import("./brand.ts").SeatBrand | null;
  /** What the GM sent this screen now (seat.ts `Shown`), or null. Read it in an effect: it changes. */
  shown?(): import("./seat.ts").Shown | null;
  /**
   * Set on the part that is the picture of the one frame (UF5, seat-frame.ts): it fills the frame, and hands over its
   * words, scale and Home here instead of printing them on itself; null when it goes. Absent: the part is a box on a page.
   */
  frame?(fill: import("./seat-frame.ts").SeatFill | null): void;
  /** In the frame with no other parts beside it, so its own card may be the info panel. */
  own_card?: boolean;
  /** The view this seat chose with the frame's chips (at Adjust and above), or null for the one that was sent. */
  view?(): import("./view-controls.ts").ViewChoice | null;
}

export interface ViewHandle<S = SystemScene> {
  update(scene: S): void;
  dispose(): void;
  /** Its camera's port (view-port.ts): pose, aim, settled, still. Absent: the view has no camera. */
  readonly port?: import("./view-port.ts").ViewPort;
}

/**
 * One contract for every view (H8.1). `S` is the scene description it draws
 * (the GM's system scene, or a player scene built after the data-view
 * filter); `C` is what the host gives it.
 */
export interface ViewModule<S = SystemScene, C = ViewContext> {
  id: string;
  version: string;
  tiers: Tier[];
  inputs: TopicQuery[];
  params: ParamSpec[];
  intents?: IntentSchema[];
  /** Which scene description it draws: "system" (GM) or "player" (K9 scenes). */
  scene?: "system" | "player";
  /** "fill": the view sizes itself to a box the screen gives it a height for (a chart); "content" (default): it grows with what it shows. */
  box?: "fill" | "content";
  /** The standard view controls (interface style rule 12): what it draws in each view style and from where. Absent: not a diagram, no controls. */
  controls?: import("./view-controls.ts").ViewControlsSpec;
  /** When what it can draw depends on the subject (a star's disc can be seen in X-rays, a world's globe not yet): the
   * controls for a subject of this kind. The shell's one set of view controls reads this over `controls`. */
  controlsFor?: (kind: string | undefined) => import("./view-controls.ts").ViewControlsSpec;
  /** The view sits in the one frame (track UF, one render engine design 14 and 17): the picture fills the stage, the
   * frame draws the tool rail, the words and chips line, the scale bar and the time bar round it, and the view hands
   * them what it knows through `Workspace.frame`. Absent: the view still lays out its own page (until its package). */
  frame?: boolean;
  /** The part's own presses a layout can switch on or off (AT13): sort, select, step... Absent: it draws none. */
  switchable?: readonly import("./part-controls.ts").PartControl[];
  mount(el: HTMLElement, ctx: C, scene: S): ViewHandle<S>;
}

/** Fill defaults and reject anything outside the schema. */
export function resolveParams(specs: ParamSpec[], given: Record<string, Json> = {}): { params: Record<string, Json>; errors: string[] } {
  const errors: string[] = [];
  const params: Record<string, Json> = {};
  const known = new Set(specs.map((s) => s.name));
  for (const k of Object.keys(given)) if (!known.has(k)) errors.push(`unknown parameter ${k}`);
  for (const s of specs) {
    const v = s.name in given ? given[s.name]! : s.default;
    const bad = checkParam(s, v);
    if (bad) errors.push(`${s.name}: ${bad}`);
    params[s.name] = v;
  }
  return { params, errors };
}

function checkParam(s: ParamSpec, v: Json): string | null {
  switch (s.type) {
    case "boolean":
      return typeof v === "boolean" ? null : "must be true or false";
    case "string":
      return typeof v === "string" ? null : "must be text";
    case "list":
      return Array.isArray(v) && v.every((x) => typeof x === "string" || typeof x === "number") ? null : "must be a list of names or numbers";
    case "enum":
      return typeof v === "string" && (s.options ?? []).includes(v) ? null : `must be one of ${(s.options ?? []).join(", ")}`;
    case "number":
    case "integer": {
      if (typeof v !== "number" || !Number.isFinite(v)) return "must be a number";
      if (s.type === "integer" && !Number.isInteger(v)) return "must be a whole number";
      if (s.range && (v < s.range[0] || v > s.range[1])) return `must be within ${s.range[0]} to ${s.range[1]}`;
      return null;
    }
  }
}
