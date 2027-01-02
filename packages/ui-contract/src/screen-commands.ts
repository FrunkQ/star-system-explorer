// The screen's command table (DR3a, drive API design 4.1 and 4.2, handover/design/SSE4-drive-api-design.md).
//
// One row per thing the GM can make the screen do: its id, one sentence of words, its typed arguments, the keys that
// run it, why it cannot run now, and what it runs. Every trigger in the chart room calls the same row through the
// shell's one door, `drive(id, args)`: a button, a key, the object menu, a start sheet line, a place link, a walk.
// So a key, a menu item and a script step that name the same command cannot do different things.
//
// A row's `run` is written against `ScreenSeat`, the small set of moves the shell offers (go to a screen, select,
// frame, choose a desk...). The shell implements the seat once; the table composes it. Nothing here holds state.
//
// Left out on purpose until their packages: the rest of the clock (run the clock, make this now, look ahead: DR3d,
// after the time pipeline; looking at a typed date is `date`), the five doors that reload the page (open a campaign file, start fresh, reset
// settings, clear everything, recover a set-aside campaign), and any door outside the app (design question 9).

import { OBJECT_ACTIONS, appliesTo, type ActionState, type ActionTarget } from "./actions.ts";
import type { ViewRecord } from "./bookmark.ts";
import type { Depth } from "./depth.ts";
import { DESKS, type Desk } from "./desk.ts";
import { CHAIN_THINGS, chainId } from "./own-chains.ts";
import { TUBE_KINDS, TUBE_PAIRS, type OldScreens, type TubeKind } from "./tube.ts";
import { PLACE_SCALES, type Place, type PlaceScale } from "./place.ts";

/** The camera moves the object menu offers (free camera design 4.5). */
export const CAMERA_MOVES = ["frame", "orbit", "look-at", "look-from"] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];
/** A framing step the place line's strip names (framing.ts). */
export type FrameStep = string;
export const HELP_PAGES = ["start", "ships", "report", "idea", "new", "keys"] as const;
export type HelpPage = (typeof HELP_PAGES)[number];
export const WHAT_IF_DOES = ["open", "keep", "drop"] as const;
export const MAKE_TABS = ["import", "generate"] as const;
export const DEPTH_IDS = ["curious", "science", "engine"] as const;
/** The fields `publish_set` may change on the Publish sheet. */
export const PUBLISH_FIELDS = ["title", "summary", "name", "version", "licence", "handle", "fan_setting", "changes", "tick", "untick", "mine", "picture", "unpicture", "cover", "screen"] as const;
export const STARTER_IDS = ["alpha_centauri", "sirius", "procyon", "61_cygni", "kepler_16", "varrow"] as const;
export type StarterId = (typeof STARTER_IDS)[number];

/** What the screen is doing now, as the commands' why-nots need it. Read fresh on every drive. */
export interface SeatState {
  desk: Desk;
  selection: string | null;
  /** The rail's scale: a place scale or the Workshop. */
  scale: PlaceScale | "workshop";
  /** The picture alone, the bar hidden (Play desk). */
  filled: boolean;
  /** The Switchboard is in front, over the view it was opened from. */
  switchboard?: boolean;
  /** About this pack is in front, over the front page or the view it was opened from. */
  aboutPack?: boolean;
  /** The desk shows Fill the screen. */
  canFill: boolean;
  /** Add here and the edit tools are armed (Edit desk, a lens with the tools). */
  clipArmed: boolean;
  /** The Publish to Explorers sheet is open. */
  publishing: boolean;
  /** The view in front has a zoom the camera bar's lens dial can turn. */
  zoomable?: boolean;
  /** What the object menu needs to know about an object (sharing, a Minerva key, cuttable, a what-if open). */
  action: (address: string) => ActionState;
  /** The object an object command names, as the menu would show it; null when it is not on the chart. */
  target: (address: string) => ActionTarget | null;
}

/**
 * The moves the shell offers the table: each is one function in the shell, written once. A command composes them;
 * nothing else calls them from a trigger.
 */
export interface ScreenSeat {
  state(): SeatState;
  // Place.
  screen(id: string): void;
  world(address?: string): void;
  system(): void;
  workshop(): void;
  scale(scale: PlaceScale): void;
  /** Go to a place as a link names it: the record `go` takes, written as a link. Why not, in words. */
  place(p: Place): Ran;
  upAStep(): void;
  railBack(): void;
  showSystem(system: string): void;
  pick(address: string): void;
  goTo(address: string): void;
  select(address: string | null): void;
  cycle(by: number): void;
  frame(address: string, step?: FrameStep): void;
  /** Turn the lens of the view in front to a focal length, mm (the camera bar's lens dial). */
  zoom(mm: number): void;
  /** Open the Workshop's Sensors maker on a new blend started from a lens, or on a blend of the viewer's own to edit. */
  blend(from?: string, edit?: boolean): void;
  camera(address: string, move: CameraMove): Promise<void>;
  togglePhysics(): void;
  /** Run a flow fresh for the world on the bench and show what it gave and how long it took; why not, in words. */
  runFlow(flow?: string): Promise<Ran>;
  /** Draft a physics chain of the campaign's own, or a new start for one; why not, in words. */
  startChain(a: import("./own-chains.ts").ChainAsk): Ran;
  changeStarts(a: import("./own-chains.ts").StartsAsk): Ran;
  /** CT4: drop what is kept of a world, so it is worked out from the start again; why not, in words. */
  redoWorld(world?: string): Promise<Ran>;
  focus(what: "ruler" | "chart"): void;
  /** Look at a date typed loosely in the ruler's calendar (chart-grammar `readDate`); why not, in words. */
  lookAtDate(when: string): Ran;
  /** Look ahead of the campaign's now by whole seconds, 0 to come back to it; the campaign does not move. */
  planAhead(seconds: number): void;
  openFind(query?: string): void;
  /** Go straight to anything in the campaign, wherever it is; why not, in words. */
  goToThing(id: string): Promise<Ran>;
  /** Light a tag, or every tag of a group, on the map; null turns it off. Why not, in words. */
  lightTags(lit: import("./tags.ts").LitTags | null): Ran;
  /** Light every world here holding some of a resource; null turns it off. */
  lightResource(kind: string | null): Ran;
  /** Light every world here where a ship can fill its tanks; null turns it off. */
  lightRefuel(ship: string | null): Ran;
  openJourney(): void;
  // Desk, depth, lens, look.
  desk(d: Desk): void;
  /** Put the Switchboard away, back to the view it was opened over. */
  leaveSwitchboard(): void;
  /** Leave About this pack, back to the front page or the view it was opened from. */
  leaveAbout(): void;
  depth(d?: Depth): void;
  lens(id?: string): void;
  theme(): void;
  fill(on: boolean): void;
  perf(): void;
  pictureNotes(): void;
  viewByLevel(on?: boolean): void;
  credit(on?: boolean): void;
  openViewMore(): void;
  sound(): void;
  // Doors and dialogs that stay in the page.
  help(page?: HelpPage): void;
  /** Open Help's Report sheet, with the error a message raised attached (feedback loop FB1). */
  report(error?: string): void;
  agents(with_?: { orac?: string; describe?: string; tars?: string }): void;
  startSheet(): void;
  thisDevice(): void;
  make(tab: (typeof MAKE_TABS)[number]): void;
  campaign(pick: boolean): void;
  fresh(): void;
  sol(then?: "ahead"): Promise<void>;
  solNews(what: "bring" | "keep"): unknown;
  starter(id: StarterId): Promise<void>;
  packSystem(id: string): Promise<void>;
  walk(id: string): void;
  /** Open a web address in a new tab; why not when it is not one. */
  link(url: string): string | void;
  shareOpen(): void;
  // Changes.
  undo(back: boolean): Promise<void>;
  /** Change how the campaign's old screens look (tube.ts). */
  oldScreens(change: Partial<OldScreens>): void;
  /** Whether films say how fast they run (speed-mark.ts), here and on players' screens. */
  speedMarks(on: boolean): void;
  whatIf(does: (typeof WHAT_IF_DOES)[number]): Promise<void>;
  copy(): Promise<void>;
  cut(): Promise<void>;
  paste(): Promise<void>;
  /** Offer a clip's text for pasting, on the Edit desk. */
  keepClip(text: string): void;
  add(): void;
  /** The construct tool, round this world, or round the star when left out. */
  addConstruct(at?: string, ground?: { lat_deg: number; lon_deg: number }): void;
  typeAdd(): void;
  // Bookmarks and postcards.
  /** The one way to a record of where and how (a bookmark, a postcard's, a place): why not, in words. */
  go(to: ViewRecord): Ran;
  /** A postcard's place by its way of arriving (travelogues TL4): the Grand Zoom from the level it names, ending on its
   * camera; a card without one simply opens (as `go`). */
  travel(to: ViewRecord & { travel?: unknown }): Ran;
  /** Play the travelogue on air on every screen together (TL5); why not when none waits. */
  travelPlay(): Ran;
  openBookmarks(): void;
  openBigScreen(): void;
  /** Take a postcard of the view; "stay" keeps the view in front (the shutter), "wall" opens the wall on the card. */
  takePostcard(then?: "stay" | "wall"): void;
  /** The answer to a postcard that shows what the campaign does not hold yet. */
  postcardLacks(answer: (typeof LACKS_ANSWERS)[number]): void | Promise<void>;
  /** What is on the front of a card of a route: the view in front, picked on its ride, or the whole route again. */
  postcardPicture(front: (typeof FRONTS)[number], id?: string): Ran;
  /** What to do about the postcard the one just played goes on to: why not, in words. */
  postcardNext(answer: (typeof NEXT_ANSWERS)[number]): Ran;
  /** Make a bookmark a postcard; why it cannot be one yet, or null. */
  postcard(id: string): string | null;
  // The object's own: a link to it, and showing it to the players.
  copyLink(address: string): Promise<void>;
  sendToPlayers(address: string): Promise<void>;
  // Push to the store (publish/publish.svelte.ts): each returns why it stopped, in words, or nothing when done.
  /** Open a pack's own pages (About this pack, track PP) on a pack and a page; left out: the newest added pack, its introduction. */
  aboutPack(pack?: string, page?: string): void;
  publish(pick: string[]): Promise<Ran>;
  publishSet(field: (typeof PUBLISH_FIELDS)[number], value: string): Promise<Ran>;
  publishConnect(): Promise<Ran>;
  publishSaveFile(): Ran;
  publishAddPictures(): Promise<Ran>;
  publishPostcard(): Promise<Ran>;
  publishSend(release: boolean): Promise<Ran>;
  publishRelease(): Promise<Ran>;
  publishClose(): void;
  /** Open Mission scenarios on one plan, by its id or `pack/id`; why not, in words. */
  scenarioOpen(scenario: string): Ran;
  /** Set one figure of the plan open on Mission scenarios, or put it (or all of them) back; why not, in words. */
  scenarioSet(figure: string, value: number): Ran;
  scenarioReset(figure?: string): Ran;
  /** Put the ships of the plan open on Mission scenarios on the map, or take them off again (MS4). */
  scenarioFly(): Ran | Promise<Ran>;
  scenarioUnfly(): Ran | Promise<Ran>;
  /** Making and editing by hand (track MK): the drafts and what can be done to one. */
  making: import("./making-desk.ts").MakingDesk;
}

/** An argument's type. A list of words is a choice of one of them. */
export type ArgKind = "address" | "text" | "number" | "boolean" | "place" | "record" | "value" | readonly string[];

export interface ArgSpec {
  name: string;
  kind: ArgKind;
  /** May be left out (the words say what then). */
  optional?: boolean;
  /** May be null (for example "select nothing"). */
  nullable?: boolean;
  words: string;
}

export type CommandArgs = Readonly<Record<string, unknown>>;
/** What a run gives back: nothing when done, or why it stopped, in words. */
export type Ran = void | string | null;

/**
 * A key that runs a command: the key as `KeyboardEvent.key` gives it ("e", ".", "?", "Escape"), or a chord written
 * "Control+Z" / "Control+Shift+Z" (Command on a Mac counts as Control), with the arguments it runs with. A key the
 * browser's own clipboard events carry (Ctrl+C, X, V) is listed for Help and the menu but never caught as a key.
 */
export interface CommandKey {
  key: string;
  args?: CommandArgs;
  clipboard?: true;
}

/**
 * How far a command can be relied on from outside the screen (Alex, 7 Dec 2026, question 9): "unsettled" may change
 * name, arguments or behaviour in any version; "settled" (none yet) keeps them, and a change goes through a new name.
 */
export type Stability = "unsettled" | "settled";

export interface ScreenCommand {
  id: string;
  /** Left out: unsettled. Every screen command is unsettled until the UI overhaul has passed. */
  stability?: Stability;
  /** One sentence a GM would understand. */
  words: string;
  args: readonly ArgSpec[];
  keys?: readonly CommandKey[];
  /** Why it cannot run now, in words; null when it can. */
  why?: (s: SeatState, a: CommandArgs) => string | null;
  /** What it does. A run that finds it cannot go on returns why, in words (a refusal found while running). */
  run: (seat: ScreenSeat, a: CommandArgs) => Ran | Promise<Ran>;
}

const address = (name: string, words: string, more: Partial<ArgSpec> = {}): ArgSpec => ({ name, kind: "address", words, ...more });
const text = (name: string, words: string, more: Partial<ArgSpec> = {}): ArgSpec => ({ name, kind: "text", words, ...more });
/** What follows taking a postcard (take_postcard's `then`). */
export const TAKE_THEN = ["wall", "stay"] as const;
/** What a card of a route may have on its front (postcard_picture). */
export const FRONTS = ["here", "route"] as const;
/** What may be done when a postcard has played and names the one after it (postcard_next). */
export const NEXT_ANSWERS = ["go", "stay"] as const;
/** What may be done about what a postcard shows and the campaign lacks (postcard_lacks). */
export const LACKS_ANSWERS = ["put", "without", "stay"] as const;
const pick = (name: string, kind: readonly string[], words: string, more: Partial<ArgSpec> = {}): ArgSpec => ({ name, kind, words, ...more });
const str = (a: CommandArgs, k: string) => a[k] as string;
const opt = (a: CommandArgs, k: string) => (a[k] === undefined ? undefined : (a[k] as string));

const onEdit = (s: SeatState) => (s.desk === "build" ? null : "Go to the Edit desk first");

/** The commands that are not on one object. Grouped as the design's verb list groups them. */
const SCREEN_ONLY: readonly ScreenCommand[] = [
  // Place and navigation.
  { id: "screen", words: "Put an instrument in front: a screen of the rail, by its id.", args: [text("screen", "The screen document's id (system, body, voyages, switchboard...).")], run: (s, a) => s.screen(str(a, "screen")) },
  { id: "world", words: "Down a step to a world, on a world instrument.", args: [address("address", "The world; left out: the one selected.", { optional: true })], run: (s, a) => s.world(opt(a, "address")) },
  { id: "system", words: "Up to the whole system, on a system instrument.", args: [], run: (s) => s.system() },
  { id: "workshop", words: "Open the Workshop's rail.", args: [], run: (s) => s.workshop() },
  { id: "scale", words: "Out or in to a scale: the cosmic web, the galaxies nearby, the galaxy, a system, a world.", args: [pick("scale", PLACE_SCALES, "The scale.")], run: (s, a) => s.scale(a.scale as PlaceScale) },
  { id: "place", words: "Go to a place, as a link names it: the system, the scale, the world or region, the screen, a landing site.", args: [{ name: "place", kind: "place", words: "The place (place.ts)." }], run: (s, a) => s.place(a.place as Place) },
  {
    id: "go",
    words: "Go to a record of where and how (a postcard's view): its system, scale, world, instrument, date, view style, selection and camera.",
    args: [{ name: "to", kind: "record", words: "The record (bookmark.ts ViewRecord): scope is the system's address; the rest may be left out." }],
    run: (s, a) => s.go(a.to as ViewRecord),
  },
  {
    id: "travel",
    words: "Go to a postcard by its way of arriving (a travelogue): the Grand Zoom from the level it names, ending on its camera; a card without one simply opens.",
    args: [{ name: "to", kind: "record", words: "The card's record (bookmark.ts Card) with its travel part." }],
    run: (s, a) => s.travel(a.to as ViewRecord),
  },
  { id: "travel_play", words: "Play the travelogue on air: every players' screen starts its zoom together (the Switchboard's Play).", args: [], run: (s) => s.travelPlay() },
  { id: "up", words: "Up one scale; from a world, up to its system.", args: [], run: (s) => s.upAStep() },
  { id: "rail_back", words: "Back to where the rail last came from.", args: [], run: (s) => s.railBack() },
  { id: "show_system", words: "Put another system on the chart.", args: [address("system", "The system's address; empty for the base system.")], run: (s, a) => s.showSystem(str(a, "system")) },
  { id: "switch_system", words: "Switch the chart to another system and look at the whole of it.", args: [address("system", "The system's address; empty for the base system.")], run: (s, a) => (s.showSystem(str(a, "system")), s.system()) },
  { id: "pick", words: "Pick a body from the place line or Find: at a system, select and frame it; elsewhere, go to it.", args: [address("address", "The body, or @system for the whole system.")], run: (s, a) => s.pick(str(a, "address")) },
  { id: "go_to", words: "Go to a body's world, or @system for the whole system.", args: [address("address", "The body, or @system.")], run: (s, a) => s.goTo(str(a, "address")) },
  { id: "go_to_thing", words: "Go straight to anything in the campaign, in any system: a world, a ship, a base, a marked place, or a world of a pack's system not opened yet (which opens it).", args: [text("id", "Its address; of a thing in a pack's system not opened yet, the system's id, a bar, and its row's id.")], run: (s, a) => s.goToThing(str(a, "id")) },
  { id: "select", words: "Select a body, or nothing.", args: [address("address", "The body; null selects nothing.", { nullable: true })], run: (s, a) => s.select(a.address as string | null) },
  {
    id: "cycle",
    words: "Select the next or previous body.",
    args: [{ name: "by", kind: "number", words: "+1 for the next, -1 for the previous." }],
    keys: [{ key: "]", args: { by: 1 } }, { key: "[", args: { by: -1 } }],
    run: (s, a) => s.cycle(a.by as number),
  },
  {
    id: "zoom",
    words: "Turn the lens of the view in front to a focal length in mm (35 mm terms), as the camera bar's lens dial does.",
    args: [{ name: "mm", kind: "number", words: "The focal length, mm: 14 (wide) to 2000 (a telescope)." }],
    why: (st) => (st.zoomable ? null : "The view in front has no zoom"),
    run: (s, a) => s.zoom(a.mm as number),
  },
  {
    id: "blend",
    words: "Open the Workshop's Sensors maker on a new blend started from a sensor (a lens id), or on a blend of your own to edit, as the sensor panel's Make a new blend and Edit do.",
    args: [text("from", "The lens to start from, or your blend to edit; left out: the sensor in use.", { optional: true }), { name: "edit", kind: "boolean", words: "Edit that blend of your own rather than start a new one.", optional: true }],
    run: (s, a) => s.blend(opt(a, "from"), a.edit === true),
  },
  {
    id: "frame",
    words: "Frame a body in the 3D view in front; again for the next step of its framing (with moons, alone, with its parent).",
    args: [address("address", "The body; left out: the one selected.", { optional: true }), text("step", "A named step of the framing strip.", { optional: true })],
    why: (st, a) => (a.address === undefined && !st.selection ? "Select something to frame" : null),
    run: (s, a) => s.frame(opt(a, "address") ?? s.state().selection!, opt(a, "step")),
  },
  {
    id: "camera",
    words: "Move the system's 3D camera to a body: frame it, orbit it, look at it from here, or look from it. A flat chart turns to 3D first.",
    args: [address("address", "The body."), pick("move", CAMERA_MOVES, "The camera move.")],
    run: (s, a) => s.camera(str(a, "address"), a.move as CameraMove),
  },
  { id: "physics", words: "Between the chart and Physics (the flow editor and change requests).", args: [], keys: [{ key: "p" }], run: (s) => s.togglePhysics() },
  {
    id: "run_flow",
    words: "Run a physics flow now for the world on the bench, and show its values and how long it took. It only looks: nothing is changed or kept.",
    args: [text("flow", "The flow's id; left out: the one on the bench.", { optional: true })],
    run: (s, a) => s.runFlow(opt(a, "flow")),
  },
  {
    id: "start_chain",
    words: "Draft a physics chain of your own: made from a flow or one block, started at a start point for every thing of a kind. Or change what starts one you have. Nothing changes until the draft is adopted.",
    args: [
      text("chain", "Its name, or the id of one you have (local.name)."),
      text("from", "The flow or block to make it from; left out for one you have.", { optional: true }),
      text("starts", "The start point's id (page.built, world.resolved, picture.drawn ...); left out: each time a system's page is built.", { optional: true }),
      pick("to", CHAIN_THINGS.map((t) => t[0]), "The kind of thing it runs for.", { optional: true }),
      text("reads", "Which fact feeds each input, where that is not its own: mass=parent.body.mass, radius=body.radius.", { optional: true }),
      text("when", "A condition over its facts, as JSON; left out: always.", { optional: true }),
      text("sets", "Which fact each quantity it gives sets, in place of the kernel's value, from world.resolved: albedo=body.albedo.", { optional: true }),
    ],
    why: (st) => (st.desk === "build" ? null : "The physics is changed on the Edit desk"),
    run: (s, a) => {
      const pairs = (k: string) => Object.fromEntries((opt(a, k) ?? "").split(",").flatMap((x) => (x.includes("=") ? [x.split("=").map((y) => y.trim()) as [string, string]] : [])));
      const [reads, sets] = [pairs("reads"), pairs("sets")];
      let when: unknown;
      try {
        when = opt(a, "when") ? JSON.parse(opt(a, "when")!) : undefined;
      } catch {
        return "The condition does not read as JSON";
      }
      const from = opt(a, "from");
      return s.startChain({ id: chainId(str(a, "chain")), ...(from ? { from } : {}), ...(opt(a, "starts") ? { starts: opt(a, "starts")! } : {}), ...(opt(a, "to") ? { to: opt(a, "to")! } : {}), reads, ...(when ? { when } : {}), ...(Object.keys(sets).length ? { sets } : {}) });
    },
  },
  {
    id: "redo_world",
    words: "Work a star or world out from the start again, instead of showing what was kept of it. Its facts and the campaign stay as they are, so the same physics gives the same world; it can take tens of seconds.",
    args: [text("world", "Its address; left out: the one selected.", { optional: true })],
    why: (st) => (st.desk === "build" ? null : "A world is worked out again from the Edit desk"),
    run: (s, a) => s.redoWorld(opt(a, "world")),
  },
  {
    id: "change_starts",
    words: "Draft other starts for a physics flow that ships: the same start point with another condition, or where a world's facts are worked out. Nothing changes until the draft is adopted, and undoing it gives the shipped starts back.",
    args: [text("flow", "The flow's id."), text("starts", 'Its starts, as a JSON list: a start point\'s id, or {"at": id, "when": condition, "gives": [kinds]}.')],
    why: (st) => (st.desk === "build" ? null : "The physics is changed on the Edit desk"),
    run: (s, a) => {
      let starts: unknown;
      try {
        starts = JSON.parse(str(a, "starts"));
      } catch {
        return "The starts do not read as JSON";
      }
      return Array.isArray(starts) ? s.changeStarts({ flow: str(a, "flow"), starts }) : "The starts are a list";
    },
  },
  { id: "focus_ruler", words: "Put the keyboard on the time ruler.", args: [], keys: [{ key: "t" }], run: (s) => s.focus("ruler") },
  {
    id: "date",
    words: "Look at a date and time, typed loosely in the ruler's calendar (24 Dec 1968 16:40, 1968-12-24, 4.6 Gyr), forwards or back. The campaign's now stays where it is; Make this now moves it.",
    args: [text("when", "The date, as a GM would type it.")],
    // Play keeps the campaign's one now, which only moves forward there (the clock's steps and Jump to a date).
    why: (st) => (st.desk === "run" ? "On the Play desk the campaign only moves forward: use the clock's Jump to a date, or look at another date from Explore" : null),
    run: (s, a) => s.lookAtDate(str(a, "when")),
  },
  {
    id: "plan_ahead",
    words: "On the Play desk, look ahead of the campaign's now without moving it (planning a trip); 0 comes back to now. Players' screens stay at now.",
    args: [{ name: "seconds", kind: "number", words: "How far past the campaign's now to look, in seconds; 0 for now." }],
    why: (st) => (st.desk !== "run" ? "Planning ahead is on the Play desk; elsewhere, look at a date" : null),
    run: (s, a) => s.planAhead(Math.max(0, Math.round(a.seconds as number))),
  },
  { id: "focus_chart", words: "Put the keyboard on the chart.", args: [], keys: [{ key: "c" }], run: (s) => s.focus("chart") },
  { id: "find", words: "Open Find on the place line, with something typed in it if you say what.", args: [text("query", "What to look for: a name, or # and a tag.", { optional: true })], keys: [{ key: "/" }], run: (s, a) => s.openFind(opt(a, "query")) },
  {
    id: "light_tags",
    words: "Light up everything carrying a tag, or any tag of a group (who owns what, what is mined where), on the map and in 3D, each in its tag's own colour with a key. Say neither to turn it off.",
    args: [text("tag", "The tag's id.", { optional: true }), text("group", "The group's id.", { optional: true })],
    run: (s, a) => s.lightTags(opt(a, "tag") ? { tag: opt(a, "tag")! } : opt(a, "group") ? { group: opt(a, "group")! } : null),
  },
  {
    id: "light_resource",
    words: "Light up every world of this system that holds some of a resource, brightest where there is most. Say none to turn it off.",
    args: [text("resource", "The resource's id, such as iron, water or platinum.", { optional: true })],
    run: (s, a) => s.lightResource(opt(a, "resource") ?? null),
  },
  {
    id: "light_refuel",
    words: "Light up every world of this system where a ship can fill its tanks, from what it burns, what it can make fuel with and what each world holds. Say none to turn it off.",
    args: [address("ship", "The ship.", { optional: true })],
    run: (s, a) => s.lightRefuel(opt(a, "ship") ?? null),
  },
  { id: "journey", words: "The Grand Zoom: one continuous zoom from the cosmic web down to the place in front.", args: [], run: (s) => s.openJourney() },
  {
    id: "back",
    words: "Step back: leave the picture alone, else put the Switchboard or About this pack away, else clear the selection, else go up a step.",
    args: [],
    keys: [{ key: "Escape" }],
    run: (s) => {
      const st = s.state();
      if (st.filled) s.fill(false);
      else if (st.switchboard) s.leaveSwitchboard();
      else if (st.aboutPack) s.leaveAbout();
      else if (st.selection) s.select(null);
      else if (st.scale === "world" || st.scale === "workshop") s.system();
      else s.upAStep();
    },
  },
  // Desk, depth, lens and look.
  {
    id: "desk",
    words: "Choose the desk: Explore looks, Edit changes, Play is the table.",
    args: [pick("desk", DESKS, "The desk.")],
    keys: [{ key: "v", args: { desk: "explore" } }, { key: "e", args: { desk: "build" } }, { key: "r", args: { desk: "run" } }],
    run: (s, a) => s.desk(a.desk as Desk),
  },
  { id: "depth", words: "Choose how deep the cards go: Curious, Science or Engine.", args: [pick("depth", DEPTH_IDS, "The depth; left out: the next one.", { optional: true })], keys: [{ key: "d" }], run: (s, a) => s.depth(a.depth as Depth | undefined) },
  { id: "lens", words: "See the place as a lens shows it, for this desk.", args: [text("id", "The lens; left out: the next one. __make opens the lens editor.", { optional: true })], keys: [{ key: "l" }], run: (s, a) => s.lens(opt(a, "id")) },
  { id: "theme", words: "Switch between the day chart and the night chart.", args: [], keys: [{ key: "n" }], run: (s) => s.theme() },
  {
    id: "fill",
    words: "The picture alone, filling the screen; again to bring everything back.",
    args: [{ name: "on", kind: "boolean", words: "On or off; left out: the other way.", optional: true }],
    keys: [{ key: "f" }],
    why: (st) => (st.canFill ? null : "Fill the screen is on the Play desk"),
    run: (s, a) => s.fill(a.on === undefined ? !s.state().filled : (a.on as boolean)),
  },
  { id: "picture_notes", words: "Show how each picture is drawn on every picture, or only behind its About this picture press.", args: [], run: (s) => s.pictureNotes() },
  {
    id: "credit",
    words: "Our credit on or off: the small mark on a saved picture, and the logo for the first ten seconds of Fill the screen.",
    args: [{ name: "on", kind: "boolean", words: "On or off; left out: the other way.", optional: true }],
    run: (s, a) => s.credit(a.on as boolean | undefined),
  },
  { id: "perf", words: "Turn the performance readout on or off.", args: [], run: (s) => s.perf() },
  {
    id: "view_by_level",
    words: "One view through every level, or each level remembering its own (the cosmic web in True, the Solar System in Chart 3D).",
    args: [{ name: "on", kind: "boolean", words: "True: each level its own; false: one view everywhere; left out: the other way.", optional: true }],
    run: (s, a) => s.viewByLevel(a.on as boolean | undefined),
  },
  { id: "view_more", words: "Open the view controls' More (the lens and light).", args: [], run: (s) => s.openViewMore() },
  { id: "sound", words: "Turn the sound on or off.", args: [], run: (s) => s.sound() },
  // Doors and dialogs that stay in the page.
  { id: "help", words: "Open Help: getting started, building a ship, report a problem, suggest an idea, what's new, or the keyboard.", args: [pick("page", HELP_PAGES, "The page; left out: what's new if there is news, else getting started.", { optional: true })], keys: [{ key: "?", args: { page: "keys" } }], run: (s, a) => s.help(a.page as HelpPage | undefined) },
  { id: "report", words: "Report a problem: Help's Report sheet, with an error message attached when the press came from one.", args: [text("error", "The error message to attach; left out: the last problem the page met, if any.", { optional: true })], run: (s, a) => s.report(a.error as string | undefined) },
  {
    id: "agents",
    words: "Open the agents: Tars, Orac and Minerva, with a question for Tars (an error to explain), a request for Orac or a body for Minerva to describe.",
    args: [text("tars", "A question put to Tars, such as an error the page showed.", { optional: true }), text("orac", "A request written into Orac.", { optional: true }), address("describe", "A body for Minerva to describe.", { optional: true })],
    run: (s, a) => s.agents({ ...(a.tars !== undefined ? { tars: str(a, "tars") } : {}), ...(a.orac !== undefined ? { orac: str(a, "orac") } : {}), ...(a.describe !== undefined ? { describe: str(a, "describe") } : {}) }),
  },
  { id: "start_sheet", words: "Open the start sheet.", args: [], run: (s) => s.startSheet() },
  { id: "this_device", words: "Open This device: keep the app and packs on it, and see what ever leaves it.", args: [], run: (s) => s.thisDevice() },
  { id: "make", words: "Make a system: import a V3 save, or grow a new one.", args: [pick("tab", MAKE_TABS, "Which way.")], run: (s, a) => s.make(a.tab as (typeof MAKE_TABS)[number]) },
  {
    id: "campaign",
    words: "Open the Campaign dialog: save, open a file, your data; with a file picker straight away.",
    args: [{ name: "pick", kind: "boolean", words: "Ask for a file at once.", optional: true }],
    keys: [{ key: "Control+O", args: { pick: true } }],
    run: (s, a) => s.campaign(a.pick === true),
  },
  { id: "fresh", words: "Open Start fresh (reset settings, or clear everything), which asks before it forgets anything.", args: [], run: (s) => s.fresh() },
  { id: "sol", words: "Open the Solar System as measured, entering it from its catalogue the first time.", args: [pick("then", ["ahead"], "Then look ahead on it.", { optional: true })], run: (s, a) => s.sol(a.then as "ahead" | undefined) },
  { id: "sol_news", words: "Answer the note that the Solar System's catalogue has newer values than the campaign holds: bring them in, or keep what it has.", args: [pick("do", ["bring", "keep"], "Bring the new values in, or keep the campaign's.")], run: (s, a) => s.solNews(a.do as "bring" | "keep") },
  { id: "starter", words: "Open a system the app brings: a measured double star (Alpha Centauri, Sirius, Procyon, 61 Cygni, Kepler-16), or Varrow, a made-up one with a jungle world.", args: [pick("id", STARTER_IDS, "The starter.")], run: (s, a) => s.starter(a.id as StarterId) },
  { id: "pack_system", words: "Open a star system that one of the campaign's own packs carries, entering it the first time.", args: [text("id", "The system's id in its pack.")], run: (s, a) => s.packSystem(str(a, "id")) },
  { id: "walk", words: "Begin a guided walk where it begins.", args: [text("id", "The walk's id.")], run: (s, a) => s.walk(str(a, "id")) },
  { id: "link", words: "Open a page in a new tab.", args: [text("url", "The address.")], run: (s, a) => s.link(str(a, "url")) },
  { id: "share", words: "Share with the players: make the players' link and open their screen.", args: [], run: (s) => s.shareOpen() },
  // Push to the store (PS4, handover/design/SSE4-push-to-store-design.md section 10): one sheet from any pick, each step
  // a command, so a person, a test, Orac or a walk publishes the same way. Nothing reaches the store before publish_send.
  {
    id: "about_pack",
    words: "Open About this pack: what an added pack is and how it is used, from its own pages.",
    args: [text("pack", "The pack's id; left out: the newest added pack that has pages.", { optional: true }), text("page", "The page's id; left out: its introduction.", { optional: true })],
    run: (s, a) => s.aboutPack(opt(a, "pack"), opt(a, "page")),
  },
  {
    id: "publish",
    words: "Open Publish to Explorers on a pick: the whole campaign, a whole pack, or things (a ship, parts), filled in.",
    args: [text("pick", "What to publish: campaign, pack:<id>, or things as family/id (designs/alex.wayfarer), several joined by commas. Left out: the campaign.", { optional: true })],
    run: (s, a) => s.publish(opt(a, "pick")?.split(",").map((x) => x.trim()).filter(Boolean) ?? ["campaign"]),
  },
  {
    id: "publish_set",
    words: "Change one thing on the Publish sheet (title, summary, name, version, licence, handle, fan setting, what changed, a tick, a pack that is yours), and work out again what goes.",
    args: [pick("field", PUBLISH_FIELDS, "What to change: tick and untick take a tick id (gm-notes, party, pictures); mine takes a pack id; picture, unpicture and cover take a picture on the sheet (postcard:<id>, or a campaign picture's id; cover with nothing: Explorers' own diagram card); screen takes <picture id or card>=<night, amber, mono or green>, nothing after = for as taken."), text("value", "The new value.")],
    why: (s) => (s.publishing ? null : "Open Publish to Explorers first"),
    run: (s, a) => s.publishSet(a.field as (typeof PUBLISH_FIELDS)[number], str(a, "value")),
  },
  { id: "publish_connect", words: "Connect this device to Explorers: approve a short code in the browser, once per device.", args: [], run: (s) => s.publishConnect() },
  { id: "publish_postcard", words: "Take a postcard of the view as it is now, framed and in its look (True or Wireframe), and put it in the listing's pictures.", args: [], why: (s) => (s.publishing ? null : "Open Publish to Explorers first"), run: (s) => s.publishPostcard() },
  { id: "publish_add_pictures", words: "Add your own pictures to the listing: they are kept with the campaign too, and one may be the cover.", args: [], why: (s) => (s.publishing ? null : "Open Publish to Explorers first"), run: (s) => s.publishAddPictures() },
  { id: "publish_save_file", words: "Save the file the Publish sheet would send, instead of sending it; Explorers' upload page takes it.", args: [], why: (s) => (s.publishing ? null : "Open Publish to Explorers first"), run: (s) => s.publishSaveFile() },
  {
    id: "publish_send",
    words: "Publish: send the files to Explorers, which checks them; public at once when nothing is wrong, or kept private to look at first.",
    args: [{ name: "private", kind: "boolean", words: "Keep it private for a look first, and release it with publish_release.", optional: true }],
    why: (s) => (s.publishing ? null : "Open Publish to Explorers first"),
    run: (s, a) => s.publishSend(a.private !== true),
  },
  { id: "publish_release", words: "Release what was sent privately: every file public in one act, or none.", args: [], why: (s) => (s.publishing ? null : "Open Publish to Explorers first"), run: (s) => s.publishRelease() },
  { id: "publish_close", words: "Close the Publish sheet.", args: [], run: (s) => s.publishClose() },
  // Mission scenarios (MS2): trying a figure changes nothing in the pack or the campaign.
  { id: "scenario_open", words: "Open Mission scenarios on one plan.", args: [text("scenario", "The scenario's id, as its pack gives it (fan.first-people-on-mars), or the pack's id, a slash and that.")], run: (s, a) => s.scenarioOpen(str(a, "scenario")) },
  {
    id: "scenario_set",
    words: "Try another figure in the plan open on Mission scenarios, and work the flights out again.",
    args: [text("figure", "The figure's id, as the pack's scenario names it (cargo, tanker, ships-2028)."), { name: "value", kind: "number", words: "Its new value, in the figure's own unit; kept inside its limits." }],
    run: (s, a) => s.scenarioSet(str(a, "figure"), a.value as number),
  },
  { id: "scenario_fly", words: "Put the ships of the plan open on Mission scenarios on the map, with the figures as they stand, in place of its pack's own flights: a small pack added to the campaign.", args: [], run: (s) => s.scenarioFly() },
  { id: "scenario_unfly", words: "Take the ships of the plan open on Mission scenarios off the map again; its pack's own flights come back.", args: [], run: (s) => s.scenarioUnfly() },
  { id: "scenario_reset", words: "Put a figure of the plan open on Mission scenarios back to the pack's own, or all of them.", args: [text("figure", "The figure's id; left out: every one.", { optional: true })], run: (s, a) => s.scenarioReset(opt(a, "figure")) },
  // Making and editing by hand (track MK). Orac fills the same draft a hand does; only draft_save changes the campaign.
  { id: "make_new", words: "Start a new thing of a kind, in pencil: it is not saved yet.", args: [text("kind", "What to make, as the kinds table names it.")], why: onEdit, run: (s, a) => s.making.make(str(a, "kind")) },
  { id: "start_from", words: "Start your own copy of a thing the campaign holds, in pencil.", args: [text("kind", "What it is."), text("thing", "Its id, or its pack's id, a slash and that.")], why: onEdit, run: (s, a) => s.making.startFrom(str(a, "kind"), str(a, "thing")) },
  { id: "draft_open", words: "Change one of yours, or go back to its draft.", args: [text("kind", "What it is."), text("id", "Its id.")], why: onEdit, run: (s, a) => s.making.edit(str(a, "kind"), str(a, "id")) },
  { id: "draft_part", words: "Open a part of the draft in front.", args: [text("part", "The part's id; left out: close it.", { optional: true })], why: onEdit, run: (s, a) => s.making.open(opt(a, "part") ?? null) },
  {
    id: "draft_set",
    words: "Change one field of the draft in front.",
    args: [text("part", "The part's id, or the part's, a slash and the item's; left out: the thing itself.", { optional: true }), text("field", "The field, as its sheet names it."), { name: "value", kind: "value", words: "Words, a number, or yes or no; left out: cleared, or left to the app.", optional: true }],
    why: onEdit,
    run: (s, a) => s.making.set(opt(a, "part") ?? null, str(a, "field"), a.value as string | number | boolean | undefined),
  },
  {
    id: "draft_add",
    words: "Add a part to the draft in front, or an item inside a part.",
    args: [text("kind", "The kind of part; left out: the first kind.", { optional: true }), text("inside", "The part an item goes in.", { optional: true }), text("after", "The part or item it follows; left out: at the end.", { optional: true })],
    why: onEdit,
    run: (s, a) => s.making.add({ kind: opt(a, "kind"), inside: opt(a, "inside"), after: opt(a, "after") }),
  },
  { id: "draft_move", words: "Move a part of the draft in front up or down.", args: [text("part", "The part's id."), { name: "by", kind: "number", words: "Places down; below zero is up." }], why: onEdit, run: (s, a) => s.making.move(str(a, "part"), a.by as number) },
  { id: "draft_remove", words: "Take a part out of the draft in front.", args: [text("part", "The part's id.")], why: onEdit, run: (s, a) => s.making.remove(str(a, "part")) },
  { id: "draft_undo", words: "Take back the last change to the draft in front.", args: [], why: onEdit, run: (s) => s.making.undo() },
  { id: "draft_save", words: "Save the draft in front in the campaign: one change, one Undo.", args: [], why: onEdit, run: (s) => s.making.save() },
  { id: "draft_drop", words: "Throw the draft in front away. What was saved stays.", args: [], why: onEdit, run: (s) => s.making.drop() },
  { id: "yours_remove", words: "Take one of yours out of the campaign. Undo brings it back.", args: [text("kind", "What it is."), text("id", "Its id.")], why: onEdit, run: (s, a) => s.making.removeYours(str(a, "kind"), str(a, "id")) },
  { id: "yours_move", words: "Move one of yours up or down among its kind.", args: [text("kind", "What it is."), text("id", "Its id."), { name: "by", kind: "number", words: "Places down; below zero is up." }], why: onEdit, run: (s, a) => s.making.moveYours(str(a, "kind"), str(a, "id"), a.by as number) },
  // Changes.
  {
    id: "undo",
    words: "Undo the last change (a new correction on the chart's history).",
    args: [],
    keys: [{ key: "Control+Z" }],
    run: (s) => s.undo(true),
  },
  { id: "redo", words: "Redo what was undone.", args: [], keys: [{ key: "Control+Shift+Z" }, { key: "Control+Y" }], run: (s) => s.undo(false) },
  {
    id: "old_screens",
    words: "Set how every old screen in the campaign looks (players' Phosphor and Hauler screens, the ship's own display): tube or vector, its colours, and how much of a CRT it is. Whatever is left out stays as it is.",
    args: [
      pick("kind", TUBE_KINDS, "Tube, vector, or a vector screen of every colour.", { optional: true }),
      pick("pair", TUBE_PAIRS.map((p) => p.id), "One of the two-colour pairs.", { optional: true }),
      text("ink", "The main colour, any #rrggbb.", { optional: true }),
      text("second", "The second colour, for targets and warnings, any #rrggbb; none: one colour alone.", { optional: true }),
      { name: "level", kind: "number", words: "How much of a CRT it is, 0 (clean) to 1.", optional: true },
    ],
    run: (s, a) => {
      const p = TUBE_PAIRS.find((x) => x.id === a.pair);
      const hex = (k: string) => (/^#[0-9a-f]{6}$/i.test(opt(a, k) ?? "") ? opt(a, k)!.toUpperCase() : undefined);
      const [ink, second] = [hex("ink"), opt(a, "second") === "none" ? null : hex("second")];
      s.oldScreens({ ...(a.kind ? { kind: a.kind as TubeKind } : {}), ...(p ? { ink: p.ink, second: p.second } : {}), ...(ink ? { ink } : {}), ...(second !== undefined ? { second } : {}), ...(typeof a.level === "number" ? { level: Math.min(1, Math.max(0, a.level)) } : {}) });
    },
  },
  { id: "speed_marks", words: "Say how fast a film is running in its corner (×2, ×5) wherever it runs faster than life, here and on players' screens, or don't.", args: [{ name: "on", kind: "boolean", words: "On or off." }], run: (s, a) => s.speedMarks(a.on === true) },
  { id: "what_if", words: "Open a what-if branch, keep it, or throw it away.", args: [pick("does", WHAT_IF_DOES, "Open, keep or drop.")], run: (s, a) => s.whatIf(a.does as (typeof WHAT_IF_DOES)[number]) },
  { id: "copy", words: "Copy the selected body with everything that orbits it.", args: [], keys: [{ key: "Control+C", clipboard: true }], run: (s) => s.copy() },
  { id: "cut", words: "Cut the selected body (only one added to this campaign).", args: [], keys: [{ key: "Control+X", clipboard: true }], run: (s) => s.cut() },
  { id: "paste", words: "Paste a copied body here.", args: [], keys: [{ key: "Control+V", clipboard: true }], run: (s) => s.paste() },
  { id: "keep_clip", words: "Offer a copied system for pasting, on the Edit desk (a postcard's Keep this system).", args: [text("text", "The clip, as text.")], run: (s, a) => s.keepClip(str(a, "text")) },
  { id: "add", words: "Add here: a world round the selected star, or a moon round the selected planet.", args: [], keys: [{ key: "a" }], why: (st) => (st.clipArmed ? null : "Adding is on the Edit desk"), run: (s) => s.add() },
  {
    id: "add_construct",
    words: "Put a ship, station, site or ground vehicle from the packs here: round the world selected, or round the star when no world is. With a latitude and longitude, on that world's ground there.",
    args: [
      address("at", "The world it goes round; left out: the world selected, else the star.", { optional: true }),
      { name: "lat", kind: "number", words: "On the ground of that world: the latitude, degrees.", optional: true },
      { name: "lon", kind: "number", words: "On the ground of that world: the longitude, degrees.", optional: true },
    ],
    run: (s, a) => {
      const at = opt(a, "at") ?? constructHost(s.state());
      const spot = typeof a.lat === "number" && typeof a.lon === "number" ? { lat_deg: a.lat, lon_deg: a.lon } : null;
      return spot ? s.addConstruct(at, spot) : s.addConstruct(at);
    },
  },
  { id: "type_add", words: "Type the distance for the body or construct being added.", args: [], run: (s) => s.typeAdd() },
  // Bookmarks and postcards.
  { id: "big_screen", words: "Open or close the Big screen panel: change what the table sees without leaving where you are.", args: [], keys: [{ key: "s" }], run: (s) => s.openBigScreen() },
  { id: "bookmarks", words: "Open the Keep a postcard list.", args: [], keys: [{ key: "b" }], run: (s) => s.openBookmarks() },
  {
    id: "take_postcard",
    words: "Take a postcard: this view, its camera, lens and date, kept on a card. The camera bar's shutter stays on the view; the rest open the wall on the new card.",
    args: [pick("then", TAKE_THEN, "After taking it: open the wall on the card, or stay on the view (the shutter); left out: the wall.", { optional: true })],
    run: (s, a) => s.takePostcard(a.then === "stay" ? "stay" : "wall"),
  },
  {
    id: "postcard_lacks",
    words: "Answer a postcard that shows ships or places the campaign does not have yet: put them there and go (one Undo takes them away), go without them, or stay here.",
    args: [pick("answer", LACKS_ANSWERS, "What to do.")],
    run: (s, a) => s.postcardLacks(a.answer as (typeof LACKS_ANSWERS)[number]),
  },
  {
    id: "postcard_picture",
    words: "What a postcard of a route has on its front: the view in front, while its route is being ridden (it is also where the postcard then opens), or the whole route again.",
    args: [pick("front", FRONTS, "The view in front now, or the whole route."), text("id", "Which postcard shows its whole route again; left out, the one being ridden.", { optional: true })],
    run: (s, a) => s.postcardPicture(a.front as (typeof FRONTS)[number], typeof a.id === "string" ? a.id : undefined),
  },
  {
    id: "postcard_next",
    words: "When a postcard has played and goes on to another: go on to it now, or stay here.",
    args: [pick("answer", NEXT_ANSWERS, "Go on now, or stay.")],
    run: (s, a) => s.postcardNext(a.answer as (typeof NEXT_ANSWERS)[number]),
  },
  { id: "postcard", words: "Open a postcard on the wall (a postcard that follows now gets its date fixed).", args: [text("id", "The postcard's id.")], run: (s, a) => s.postcard(str(a, "id")) },
];

/** Keys that run an object action on the selection: "." is the menu's Frame, flat chart to 3D first and all (DR3b). */
const OBJECT_KEYS: Readonly<Record<string, readonly CommandKey[]>> = { frame: [{ key: "." }] };

/** Where "Put a ship or station here" puts it: round the world selected (anything but a star or an area), else the star. */
export function constructHost(st: SeatState): string | undefined {
  const t = st.selection ? st.target(st.selection) : undefined;
  return t && t.kind !== "star" && t.kind !== "belt" && t.kind !== "zone" ? t.address : undefined;
}

/**
 * The object menu's actions as commands (`object.<id>`, one argument, the object): the menu's words, desks, kinds and
 * why-nots come from actions.ts; what each does is its `run` there. The object is selected first, as the menu does.
 */
const OBJECT_COMMANDS: readonly ScreenCommand[] = OBJECT_ACTIONS.map((d) => ({
  id: `object.${d.id}`,
  words: `${d.label({ address: "", kind: "", label: "it" })}: the object menu's action on one object.`,
  args: [address("address", "The object; left out: the one selected.", { optional: true })],
  ...(OBJECT_KEYS[d.id] ? { keys: OBJECT_KEYS[d.id] } : {}),
  why: (st: SeatState, a: CommandArgs) => {
    const at = opt(a, "address") ?? st.selection;
    if (!at) return "Select something first";
    const t = st.target(at);
    if (!t) return null;
    // What the menu would not offer on it, the command does not do either (a key and the menu are one action).
    if (!appliesTo(d, t)) return `Not on ${t.label}'s menu`;
    return d.why ? d.why(t, st.action(t.address)) : null;
  },
  run: (seat: ScreenSeat, a: CommandArgs) => {
    const at = opt(a, "address") ?? seat.state().selection!;
    seat.select(at);
    return d.run(seat, at) as Ran | Promise<Ran>;
  },
}));

/** The one table of screen commands. */
export const SCREEN_COMMANDS: readonly ScreenCommand[] = [...SCREEN_ONLY, ...OBJECT_COMMANDS];

const BY_ID: ReadonlyMap<string, ScreenCommand> = new Map(SCREEN_COMMANDS.map((c) => [c.id, c]));

export function commandById(id: string): ScreenCommand | undefined {
  return BY_ID.get(id);
}

/** The key as the table writes it, from a key press: "Control+Shift+Z" for a chord, else the key itself. Null for Alt. */
export function keyName(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): string | null {
  if (e.ctrlKey || e.metaKey) return `Control+${e.shiftKey ? "Shift+" : ""}${e.key.length === 1 ? e.key.toUpperCase() : e.key}`;
  if (e.altKey) return null;
  return e.key;
}

const BY_KEY: ReadonlyMap<string, { command: ScreenCommand; args: CommandArgs }> = new Map(
  SCREEN_COMMANDS.flatMap((c) => (c.keys ?? []).filter((k) => !k.clipboard).map((k) => [k.key, { command: c, args: k.args ?? {} }] as const)),
);

/** The command a key runs, with its arguments; undefined when the key runs none. */
export function commandForKey(key: string): { command: ScreenCommand; args: CommandArgs } | undefined {
  return BY_KEY.get(key);
}

const isPlace = (v: unknown) => !!v && typeof v === "object" && PLACE_SCALES.includes((v as Place).scale) && typeof (v as Place).system === "string";
const isRecord = (v: unknown) => !!v && typeof v === "object" && typeof (v as ViewRecord).scope === "string" && ((v as ViewRecord).instrument === undefined || typeof (v as ViewRecord).instrument === "string");

/** What is wrong with the arguments for this command, in words, and which argument; null when they fit. */
export function checkArgs(c: ScreenCommand, a: CommandArgs): { why: string; arg: string } | null {
  for (const k of Object.keys(a)) if (!c.args.some((x) => x.name === k)) return { why: `${c.id} takes no argument called ${k}`, arg: k };
  for (const x of c.args) {
    const v = a[x.name];
    if (v === undefined) {
      if (!x.optional) return { why: `${c.id} needs ${x.name}: ${x.words}`, arg: x.name };
      continue;
    }
    if (v === null) {
      if (!x.nullable) return { why: `${c.id}: ${x.name} cannot be null`, arg: x.name };
      continue;
    }
    const k = x.kind;
    const ok = Array.isArray(k) ? k.includes(v as string) : k === "address" || k === "text" ? typeof v === "string" : k === "number" ? typeof v === "number" && Number.isFinite(v) : k === "boolean" ? typeof v === "boolean" : k === "place" ? isPlace(v) : k === "record" ? isRecord(v) : k === "value" ? ["string", "number", "boolean"].includes(typeof v) : false;
    if (!ok) return { why: `${c.id}: ${x.name} must be ${Array.isArray(k) ? `one of ${k.join(", ")}` : `a ${k}`}`, arg: x.name };
  }
  return null;
}

/** Who is asking. Until the permission check (PR 1052) the screen drives only as the GM's own seat. */
export type DriveCaller = { seat: "gm" };
export const GM_CALLER: DriveCaller = { seat: "gm" };

export type DriveResult = { status: "done" } | { status: "refused"; why: string; arg?: string };

/**
 * The one door (design 4.2): check the arguments and the why-not, then run. The run starts synchronously, so a
 * press driven through the door does what the press did, in the same tick; the promise settles when the command's own
 * work has (a door that enters a system, a copy to the clipboard).
 */
export async function driveCommand(seat: ScreenSeat, id: string, args: CommandArgs = {}, _caller: DriveCaller = GM_CALLER): Promise<DriveResult> {
  const c = BY_ID.get(id);
  if (!c) return { status: "refused", why: `There is no command called ${id}` };
  const bad = checkArgs(c, args);
  if (bad) return { status: "refused", ...bad };
  const why = c.why?.(seat.state(), args) ?? null;
  if (why) return { status: "refused", why };
  const out = await c.run(seat, args);
  return typeof out === "string" ? { status: "refused", why: out } : { status: "done" };
}

/** The table as data, for Help, the command reference and (later) the agents' tools. */
export function describeCommands(): { id: string; words: string; stability: Stability; args: { name: string; kind: string; optional: boolean; words: string }[]; keys: string[] }[] {
  return SCREEN_COMMANDS.map((c) => ({
    id: c.id,
    words: c.words,
    stability: c.stability ?? "unsettled",
    args: c.args.map((x) => ({ name: x.name, kind: Array.isArray(x.kind) ? x.kind.join(" | ") : (x.kind as string), optional: !!x.optional, words: x.words })),
    keys: (c.keys ?? []).map((k) => k.key),
  }));
}
