<!--
  Player screen host (V1, live since U5). Mounts the player view stack from a
  screen document onto the kernel's scene for the "everyone" audience, through
  the screens runtime (V3). The document is loaded when the page opens:
  `?screen=<file>` names one in documents/, `?screen=composed` takes the one
  the composer handed over on this device, and the Bridge is the default.
  Joined to a GM (`?join=<room>`, V4) the page runs its own kernel for the
  table's seat, replays the GM's events and stays in step by state hash; when
  the GM goes quiet it shows the last state read-only under a banner. The page
  is the one frame (UF5, players/SeatFrame.svelte); a stream's clean output and
  a tabletop's embed are the picture alone. Opened
  on its own, the page hosts a local kernel with the campaign's stack and
  recorded facts, and its Scanned control stands in for the GM's button.
-->
<script lang="ts">
  import SiteUpdate from "./SiteUpdate.svelte";
  import { reloadToMatch } from "./device/app-copy.svelte.ts";
  import FillScreen from "./FillScreen.svelte";
  import SeatFrame from "./players/SeatFrame.svelte";
  import RoleTabs from "./players/RoleTabs.svelte";
  import { tagPictures } from "../../chart-grammar/src/tag-pictures.ts";
  import ConsoleTabs from "./players/ConsoleTabs.svelte";
  import ConsoleList from "./players/ConsoleList.svelte";
  import { seenKeys, type ConsoleEntry, type SeatPart } from "../../ui-contract/src/index.ts";
  import Journey from "./journey/Journey.svelte";
  import { findIndex, lastOf, DEFAULT_VIEW, seatLevel, systemFromPlayer, type SeatFill, type ViewChoice } from "../../ui-contract/src/index.ts";
  import { screenJourney, travelKey } from "../../ui-contract/src/index.ts";
  import { controlSetOf, kitScreen, resolveKit, reroot, SAMPLE_UNIVERSE, screenFor, SHIP_DISPLAY, situationOf, sentPart, withSentPart, DEFAULT_FREEDOM, FREEDOM_WORDS } from "../../ui-contract/src/index.ts";
  import { refPicture, sayNumber, checkPlayerScene, checkScreen, screenKey, landingViewKey, enterFacts, gmSeat, markerFor, observeOf, playerSubjectOf, subjectName, type AuthoredFacts, type CheckedScreen, type PlayerScene, type ScreenDoc, type Vocab, type ViewSession } from "../../ui-contract/src/index.ts";
  import { openBrowserSession } from "../../ui-contract/src/host-browser.ts";
  import { PlayerReplica, SealedReplica, audienceOf, broadcastHub, relayHub, sharedTableSeat, type Hub, type OwnRequest, type ReplicaStatus, type Shown, type HeldGround } from "../../ui-contract/src/index.ts";
  import { APP_VERSION } from "./share.svelte.ts";
  import { V3_URL } from "./alpha.ts";
  import SoundControl from "../../sound/src/SoundControl.svelte";
  import { orbitScene, voicesFromPlayers, systemShort, handedOver } from "../../ui-contract/src/index.ts";
  import { focusOf } from "../../views/player-stack/src/pick.ts";
  import stackDoc from "./documents/stack.json";
  import { PLAYER_STACK, ScreenRuntime } from "../../views/player-stack/src/index.ts";
  import { themeCss } from "../../skins/chart-room/src/index.ts";
  import { ALL_THEMES, PLAYER_THEMES, filterLayers } from "../../skins/player/src/index.ts";
  import { crtGlass, curvedGlass, oldScreens, speedMarks, FilterChain, GlassSlider, Segmented, onPhone, opensFrom } from "../../chart-grammar/src/index.ts";
  import { PartyShipCard } from "../../views/manifest/src/index.ts";
  import { deliver, deliverOut } from "../../chart-grammar/src/deliver.ts";
  import { resolveDelivery, type DeliveryPlan } from "../../ui-contract/src/index.ts";
  import { untrack } from "svelte";
  import vocabDoc from "./documents/vocab.plain.json";
  import { SHIPPED } from "./symbols.svelte.ts";
  import { allStyles } from "./styles.svelte.ts";
  import guideVocabDoc from "./documents/vocab.guide.json";
  import { loadPref, savePref } from "./prefs.ts";
  import PerfReadout from "./PerfReadout.svelte";
  import { perf } from "../../ui-contract/src/index.ts";
  import { EmbedBridge, embedAsked, embedMode, framingOrigin } from "../../ui-contract/src/index.ts";
  import { STATE_FIELD, craftStateOf, type Intent, groundGrant, landingShowOf, type LandingGround, type PartyShip, type TableClock } from "../../ui-contract/src/index.ts";
  import { isOldScreen, kitLookOf, oldScreenLook } from "./atlas/kitlook.ts";
  import { SeatSystem } from "./players/seat-system.svelte.ts";
  import { SeatFlight } from "./players/seat-flight.svelte.ts";
  import { DEFAULT_JOIN, joinLine, joinWordsOf, seatKeyOf, type JoinWords, type SeatBrand } from "../../ui-contract/src/index.ts";

  // A theme names its vocabulary layer (H8.4); the screen's is the fallback.
  const VOCABS: Record<string, Vocab> = { plain: vocabDoc as unknown as Vocab, guide: guideVocabDoc as unknown as Vocab };
  // The screen document, loaded at runtime and checked against the view stack and the campaign's data views.
  let screenDoc = $state<ScreenDoc | null>(null);
  let checked = $state<{ ok: true; screen: CheckedScreen } | { ok: false; errors: string[] } | null>(null);
  // V10: a seat names the screens it opens; `?screen=` picks one, else the seat's first.
  let seatScreen = $state<string | null>(null);
  const chosenScreen = () => new URLSearchParams(location.search).get("screen") ?? seatScreen;
  // The interface kit the role wears (AT14): its layout for the situation when no layout was chosen for the role.
  let seatKit = $state<string | undefined>(undefined);
  // The kit's look in the palette chosen on the role card (AT15 part 2): the role wears it over the player's own theme.
  let seatPalette = $state<string | undefined>(undefined);
  const kitLook = $derived(kitLookOf(seatKit, seatPalette, oldScreens.now));
  const controlSet = $derived(seatKit ? controlSetOf((() => { try { return resolveKit(seatKit); } catch { return undefined; } })()) : undefined);
  async function loadScreen(): Promise<ScreenDoc> {
    // What the GM sent names its own screen (a landing is watched on the Landing screen), else the link's, else the
    // seat's chosen layout, else its kit's layout for the situation, else the Bridge.
    const sent = shown && "scope" in shown ? shown.screen : undefined;
    const picked = screenFor({ sent, chosen: chosenScreen(), kit: seatKit, shown, kitScreen });
    // A send that names no screen of its own puts its instrument's part, or its photograph, in the box that takes what is sent (PV1, PV2).
    const part = sent || picked === SHIP_DISPLAY ? null : sentPart(shown);
    return part && PLAYER_STACK.some((v) => v.id === part) ? withSentPart(await pickedDoc(picked), part, fillsBox, declaredIds) : pickedDoc(picked);
  }
  const fillsBox = (view: string) => PLAYER_STACK.find((v) => v.id === view)?.box === "fill";
  const declaredIds = (view: string) => (PLAYER_STACK.find((v) => v.id === view)?.switchable ?? []).map((c) => c.id);
  async function pickedDoc(picked: ReturnType<typeof screenFor>): Promise<ScreenDoc> {
    // A kit layout whose parts this screen cannot draw yet falls back to the Bridge, rather than a screen of errors.
    if (picked && typeof picked === "object" && picked.items.every((i) => PLAYER_STACK.some((v) => v.id === i.view))) return structuredClone(picked);
    const asked = typeof picked === "string" ? picked : null;
    if (asked === "composed") {
      const doc = handedOver();
      if (!doc) throw new Error("No screen has been handed over from the composer on this device.");
      return structuredClone(doc) as unknown as ScreenDoc;
    }
    // A layout the GM made (PB13) travels with the session; the shipped ones are files beside the shell.
    const made = asked?.startsWith("mine.") ? (replicaRef?.layouts ?? []).find((d) => (d as unknown as ScreenDoc).id === asked) : undefined;
    if (made) return structuredClone(made) as unknown as ScreenDoc;
    const file = asked && /^[a-z0-9._-]+\.json$/i.test(asked) ? asked : "players.screen.json";
    const r = await fetch(new URL(`documents/${file}`, document.baseURI));
    if (!r.ok) throw new Error(`No screen document ${file}.`);
    return (await r.json()) as ScreenDoc;
  }

  // The campaign's recorded facts, loaded only when this screen runs a kernel: a sealed seat's screen never fetches them.
  let facts: AuthoredFacts = { schema: "", universe: { id: "", seed: "" }, scope: "", at_yr: 0, facts: [] } as unknown as AuthoredFacts;
  const loadFacts = async () => (facts = (await import("./documents/kestrel.player-facts.json")).default as unknown as AuthoredFacts);
  const AUDIENCE = "everyone";
  // Joined through a seat's link, the scene is built for that seat's audience (and lens, if it has one).
  let audience = $state(AUDIENCE);
  // Several joined (CN2) read as words.
  const heard = $derived(audience.split("+").join(" and "));
  let lens = $state<string | null>(null);
  let seatLabel = $state("");
  let mayAsk = $state(true);
  let session: ViewSession | null = null;
  let scene = $state<PlayerScene | null>(null);
  // What the game master has sent the table (the landing run-through): a place, or screens off. A screen that is not
  // joined, or a GM from before this, uses the screen's own campaign scope.
  let shown = $state<Shown | undefined>(undefined);
  // The party's ship (the landing run-through): the table always knows where it is, whatever screen is up.
  let party = $state.raw<PartyShip | null>(null);
  // The campaign's date as the GM's machine words it. A sealed screen is only told when its scene changes, so it shows none.
  let clockWords = $state("");
  let partyOpen = $state(false);
  // The session the party's ship card reads through, once this screen's kernel is up (none on a sealed screen).
  let cardSession = $state.raw<ViewSession | null>(null);
  const partyOf = (j: unknown): PartyShip | null => (j && typeof j === "object" && typeof (j as PartyShip).name === "string" && typeof (j as PartyShip).at === "string" ? (j as PartyShip) : null);
  const scopeNow = () => (shown && "scope" in shown && shown.scope ? shown.scope : facts.scope);
  let sceneHash = $state("");
  let sceneErrors = $state<string[]>([]);
  // One reading at a time: whatever comes while it runs is read once, after it.
  let reading: Promise<void> | null = null;
  let readAgain = false;
  function refresh(): Promise<void> {
    readAgain = true;
    return (reading ??= (async () => {
      try {
        while (readAgain) {
          readAgain = false;
          await readScene();
        }
      } finally {
        reading = null;
      }
    })());
  }
  // What the scene here was read from: the campaign's events so far, and what was asked of them. The game master's
  // machine also sends word of things no scene holds (each step of a walk the table watches, the clock): the whole
  // system is not read again for those, or a screen's kernel falls minutes behind them.
  let readFrom: string | null = null;
  let viewsTold: readonly string[] = [];
  async function readScene() {
    const view = lens ?? screenDoc?.data_view;
    if (shown && "off" in shown) return;
    const from = "seq" in link ? JSON.stringify([link.seq, scopeNow(), audience, view ?? null, viewsTold, placesShown()]) : null;
    if (from !== null && from === readFrom) return;
    readFrom = null;
    const r = await session!.scene(scopeNow(), { audience, ...(view ? { data_view: view } : {}) });
    if (!r.ok) return void (sceneErrors = [r.message]);
    const bad = checkPlayerScene(r.scene);
    sceneErrors = bad ? [bad] : [];
    scene = r.scene;
    sceneHash = r.hash;
    await refreshPlaces(view);
    readFrom = from;
  }
  // Boxes that hold a place (PB13 part 2): each place drawn for this screen's audience, as the main scene is.
  let places = $state.raw<Record<string, PlayerScene>>({});
  const placesShown = () => [...new Set((checked?.ok ? checked.screen.mounts : []).flatMap((m) => (m.place ? [m.place.scope] : [])))];
  async function refreshPlaces(view: string | undefined) {
    const scopes = placesShown();
    if (!scopes.length) return void (Object.keys(places).length && (places = {}));
    const next: Record<string, PlayerScene> = {};
    for (const sc of scopes) {
      const r = await session!.scene(sc, { audience, ...(view ? { data_view: view } : {}) });
      if (r.ok) next[sc] = r.scene;
    }
    places = next;
  }
  async function useScreen(s: ViewSession) {
    await useScreenWith(observeOf(s.stack().base)?.setup.views.map((v) => v.id), s.device()?.tier ?? "standard");
  }
  // Two loads in flight (the role's layout named, then its document arriving): only the last one asked is used.
  let screenAsk = 0;
  async function useScreenWith(views: string[] | undefined, tier: string) {
    const ask = ++screenAsk;
    const doc = await loadScreen();
    if (ask !== screenAsk) return;
    checked = checkScreen(doc, PLAYER_STACK, views, { registry: allStyles(), tier: tier as "standard" });
    screenDoc = doc;
  }

  // Joined to a game master's room, or standing alone.
  // A sealed seat (V10 part 2) joins its own room with `?sealed=`: no kernel, no seed, only the GM's finished scenes.
  const sealedRoom = new URLSearchParams(location.search).get("sealed");
  const isSealed = sealedRoom !== null && /^[a-z0-9]{4,40}$/.test(sealedRoom);
  const room = isSealed ? sealedRoom : new URLSearchParams(location.search).get("join");
  const joined = room !== null && /^[a-z0-9]{4,40}$/.test(room);
  // The landing the table watches (the landing run-through): this seat's own kernel may read that one world's ground
  // while it lasts, and no longer (the grant ends with the landing). A sealed seat has no kernel and gets neither.
  const watching = $derived(isSealed ? null : landingShowOf(shown && "scope" in shown ? shown.landing : null));
  let sessionReady = $state(false);
  $effect(() => {
    const w = watching;
    if (!sessionReady || !session) return;
    // A landing's world, or the world an "In orbit" send names when the table knows it (LR4): that one map, no more.
    const sh = shown && "scope" in shown ? shown : null;
    const known = new Set((scene?.subjects ?? []).map((x) => x.address));
    session.grantLanding?.(w ? { system: w.system, body: w.body } : groundGrant(sh, (a) => known.has(a)));
  });
  // The system in 3D and True as the game master's chart draws it, from this screen's own kernel, which answers for its
  // own audience: where every world and ship is at the campaign's date (none on a sealed screen, which has no kernel).
  const seatSystem = isSealed ? null : new SeatSystem();
  let told = $state.raw<TableClock | null>(null);
  $effect(() => {
    const [t, sc] = [told, scene];
    if (sessionReady && session && t) untrack(() => seatSystem?.follow(session!, sc, t));
  });
  $effect(() => {
    if (seatSystem) seatSystem.light = perfEdge?.tier === "basic";
  });
  // The party's ship for its own display (RG2), read only while that is what this screen shows.
  const seatFlight = isSealed ? null : new SeatFlight();
  const showsShip = $derived(checked?.ok === true && checked.screen.mounts.some((m) => m.module.id === "sse.view.ship-display"));
  $effect(() => {
    const [t, p, sc] = [told, party, seatSystem?.picture?.scene ?? null];
    if (sessionReady && session && showsShip) untrack(() => seatFlight?.follow(session!, sc, p, t));
  });
  const landingNow = () => watching;
  const shownNow = () => shown ?? null;
  const ground: LandingGround | undefined = isSealed
    ? undefined
    : {
        surfaceTiles: (system, body) => session!.surfaceTiles(system, body),
        surfaceTilesAt: (system, body, keys) => session!.surfaceTilesAt(system, body, keys),
        planDescent: (ask) => session!.planDescent(ask),
        planAscent: (ask) => session!.planAscent(ask),
        floatCraft: (ask) => session!.floatCraft(ask),
        surveyCaves: (ask) => session!.surveyCaves(ask),
        recordCaves: (ask) => session!.recordCaves(ask),
        groundCharacter: (ask) => session!.groundCharacter(ask),
        livingCover: (ask) => session!.livingCover(ask),
      };
  // Inside a virtual tabletop (V3 gap 26): `?embed=1`, and only for a tabletop the GM listed on this seat.
  const asksEmbed = embedAsked(location.search);
  const framing = framingOrigin(window, document.referrer);
  let embedList = $state<string[] | undefined>(undefined);
  let seatKnown = $state(!joined);
  // Branding and join words (V3 gap 25): the seat's brand, and the stacked packs' words while joining.
  let brand = $state<SeatBrand | null>(null);
  let words = $state<JoinWords>(DEFAULT_JOIN);
  // Quick overrides (V3 gap 25 part 2): the GM's live switches for this seat, as they change.
  let live = $state<Record<string, boolean> | undefined>(undefined);
  const say = (t: string) => joinLine(t, { seat: seatLabel, ...(brand ? { brand: brand.name } : {}) });
  const embed = $derived(seatKnown ? embedMode(asksEmbed, framing, embedList) : asksEmbed && framing !== "unframed" ? ({ mode: "waiting" } as const) : ({ mode: "page" } as const));
  // A clean output (PB8, design 9): `?clean=1`, no controls, a fixed 16:9 picture for a stream; `&ground=none` drops the
  // page's ground so the picture floats over the streamer's own scene. A screen like any other: it joins its role.
  const clean = new URLSearchParams(location.search).get("clean") === "1";
  const clearGround = clean && new URLSearchParams(location.search).get("ground") === "none";
  const bare = $derived(embed.mode !== "page" || clean);
  if (clearGround) document.body.classList.add("sse-clear-ground");
  // A kept copy of the app fetches the newest build before it reloads to match the game master (OF1).
  let matching = $state(false);
  let matchNote = $state<string | null>(null);
  let link = $state<ReplicaStatus>({ state: "joining" });
  let stateHash = $state("");
  // How this screen reached the room: the site's relay (other devices) or this browser.
  let via = $state<"relay" | "browser" | "">("");
  async function roomHub(id: string): Promise<Hub> {
    const want = new URLSearchParams(location.search).get("via");
    if (want !== "browser") {
      const r = relayHub(document.baseURI, room!, id, { timeoutMs: 3000 });
      if (await r.opened) return (via = "relay"), r;
      r.close();
    }
    via = "browser";
    return broadcastHub(room!, id);
  }
  // V5: asking the GM. A request becomes an event only if the GM approves it.
  let replicaRef: (Pick<PlayerReplica, "request"> & { layouts?: PlayerReplica["layouts"] }) | null = null;
  let mine = $state<OwnRequest[]>([]);
  let ask = $state("");
  let askError = $state("");
  async function askName() {
    if (!replicaRef || !target || !ask.trim()) return;
    const r = await replicaRef.request({ kind: "set_value", address: target.address, field: "name", value: ask.trim(), at_yr: link.state === "live" ? link.clock_yr : facts.at_yr });
    askError = r.ok ? "" : r.reason;
    if (r.ok) ask = "";
  }
  /** A request made from a card (the party ship's state): sent to the game master like a suggested name. */
  const askGmFor = async (i: Intent) => (replicaRef ? await replicaRef.request(i) : { ok: false, reason: "This screen is not joined to a game." });
  /** What a request asks for, in words. */
  const askWords = (i: OwnRequest["intent"]) => (i.kind !== "set_value" ? i.kind : i.field === STATE_FIELD ? (craftStateOf(i.value)?.state ?? "a change of state").replaceAll("-", " ") : `"${i.value}"`);
  const seatId = new URLSearchParams(location.search).get("seat") ?? "table";
  // This role's console (CN1): its tabs, the one open and, in a tag's list, the thing opened from it.
  let tabs = $state.raw<readonly ConsoleEntry[]>([]);
  let open = $state.raw<{ tab: string; row?: string } | null>(null);
  // The roles this screen plays besides its own (CN2): a tab for each, and the one in front.
  let parts = $state.raw<readonly SeatPart[]>([]);
  let playing = $state(seatId);
  let ownRole = $state.raw<{ label: string; tabs: readonly ConsoleEntry[] }>({ label: "", tabs: [] });
  const partNow = () => parts.find((p) => p.id === playing);
  function play(role: string) {
    playing = role;
    open = null;
    travelEnded = "";
    follow();
  }
  /** What each role it plays was last sent: a new send brings that role to the front. */
  const sentKeys = new Map<string, { key: string; turn?: string }>();
  let follow: () => void = () => {};
  const seenAt = () => `${screenKey(room, new URLSearchParams(location.search).get("part"))}.console.${seatId}`;
  let seen = $state.raw<ReadonlySet<string>>(readSeen());
  function readSeen(): Set<string> {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(seenAt()) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  }
  function markSeen(e: ConsoleEntry) {
    const keys = seenKeys(e);
    if (keys.every((k) => seen.has(k))) return;
    seen = new Set([...seen, ...keys]);
    try {
      sessionStorage.setItem(seenAt(), JSON.stringify([...seen]));
    } catch {
      /* a private window: it lasts this visit */
    }
  }
  function openTab(tab: string | null, row?: string) {
    const e = tabs.find((x) => x.id === tab);
    open = e ? { tab: e.id, ...(row !== undefined ? { row } : {}) } : null;
    if (e) markSeen(e);
    // Opened again, a travelogue plays again.
    travelEnded = "";
    follow();
  }
  /** The tag's list in front, when one is open and nothing has been opened from it. */
  const listOpen = $derived(open && open.row === undefined ? (tabs.find((x) => x.id === open!.tab && x.rows) ?? null) : null);
  // The seat's join key from its link: without it the game master's machine joins this screen as the table.
  const seatKey = seatKeyOf(location.hash);
  // This screen (Switchboard, PB1): an id kept in this tab, so a reload comes back as the same screen, and a name the
  // GM sees on the board (`?name=`, else a short one from the id).
  const screenId = (() => {
    // One id per room on this device, and one per part of a split window (PB9), whose parts share the tab's storage.
    const key = screenKey(room, new URLSearchParams(location.search).get("part"));
    try {
      const had = sessionStorage.getItem(key);
      if (had && /^[a-z0-9-]{4,40}$/.test(had)) return had;
      const made = `scr-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(key, made);
      return made;
    } catch {
      return `scr-${Math.random().toString(36).slice(2, 8)}`;
    }
  })();
  const screenName = (new URLSearchParams(location.search).get("name") ?? "").slice(0, 40) || `Screen ${screenId.slice(4).toUpperCase()}`;
  // Where this screen sees a landing from (RG1): its own choice, kept for this display, or `?landing=screen` in a clean
  // output's link, which has no controls. On Watch the game master has the screen, and their view wins.
  const landingAsked = new URLSearchParams(location.search).get("landing");
  const landingKept = () => landingViewKey(location.search, screenId);
  let landingPick = $state<string | null>(landingAsked ?? readLandingPick());
  function readLandingPick(): string | null {
    try {
      return localStorage.getItem(landingKept());
    } catch {
      return null;
    }
  }
  const landingView = {
    // A screen left on the ship's display sees a landing and a takeoff as the ship's own screen (RG2).
    get: () => landingPick && !(readOnly && !clean) ? landingPick : chosenScreen() === SHIP_DISPLAY ? "screen" : null,
    ...(clean
      ? {}
      : {
          set: (v: string | null) => {
            landingPick = v;
            try {
              if (v) localStorage.setItem(landingKept(), v);
              else localStorage.removeItem(landingKept());
            } catch {
              /* a private window: it lasts this visit */
            }
          },
        }),
  };
  // A window the GM opened on one of their own displays (PB9) says so: the board marks it "this computer".
  const hello = { id: screenId, name: screenName, role: seatId, ...(new URLSearchParams(location.search).get("clean") === "1" ? { output: true } : {}), ...(new URLSearchParams(location.search).get("local") === "1" ? { local: true } : {}) };
  // What this screen is shown: its own line if the GM gave it one, else its seat's, else the table's.
  // A tab of its console the player opened (CN1) is in front of that until the game master shows something else.
  const shownFor = (r: PlayerReplica): Shown | undefined => {
    const seat = r.seats().find((x) => x.id === seatId);
    parts = seat?.parts ?? [];
    ownRole = { label: seatId === "table" ? "Table" : (seat?.label ?? ""), tabs: seat?.console ?? [] };
    const sent = new Map([[seatId, { shown: r.shown(), ...(seat?.turn ? { turn: seat.turn } : {}) }], ...parts.map((p): [string, { shown?: Shown; turn?: string }] => [p.id, p])]);
    if (!sent.has(playing)) playing = seatId;
    const fresh: string[] = [];
    for (const [id, x] of sent) {
      const was = sentKeys.get(id);
      const key = JSON.stringify(x.shown ?? null);
      if (was ? was.key !== key || (!!x.turn && !!was.turn && x.turn !== was.turn) : id === seatId) fresh.push(id);
      sentKeys.set(id, { key, ...(x.turn ? { turn: x.turn } : {}) });
    }
    for (const id of sentKeys.keys()) if (!sent.has(id)) sentKeys.delete(id);
    // What every role is sent leaves the one in front where it is.
    if (fresh.length && !fresh.includes(playing)) playing = fresh[0]!;
    const s = sent.get(playing)!.shown;
    tabs = (partNow() ?? seat)?.console ?? [];
    if (fresh.includes(playing)) {
      const t = s && "scope" in s ? tabs.find((x) => x.id === s.console) : undefined;
      open = t ? { tab: t.id } : null;
      if (t) markSeen(t);
    }
    const tab = open ? tabs.find((x) => x.id === open!.tab) : undefined;
    const row = open?.row !== undefined ? tab?.rows?.find((x) => x.address === open!.row) : undefined;
    // Taken off while it was open: back to what the game master shows.
    if (open && (!tab || (open.row !== undefined && !row?.shown))) open = null;
    const mine = open ? (open.row !== undefined ? row!.shown : tab!.shown) : undefined;
    return mine && s && "scope" in s && "scope" in mine ? { ...mine, ...(s.freedom ? { freedom: s.freedom } : {}) } : s;
  };
  if (isSealed) {
    const id = `player-${Math.random().toString(36).slice(2, 10)}`;
    void roomHub(id).then((hub) => {
      const replica = new SealedReplica(hub, seatId, { app: APP_VERSION, now: () => performance.now() });
      replicaRef = replica;
      replica.onRequests = (r) => (mine = [...r]);
      replica.onStatus = (st) => (link = st);
      let first = true;
      replica.onScene = (sc, hash) => {
        oldScreens.now = replica.oldScreens;
        speedMarks.on = replica.speedMarks;
        const seat = replica.seat!;
        audience = audienceOf(seat);
        seatLabel = seat.label;
        mayAsk = seat.may_send.includes("set_value");
        embedList = seat.embed_origins;
        brand = seat.brand ?? null;
        live = seat.live;
        seatKnown = true;
        const bad = checkPlayerScene(sc);
        sceneErrors = bad ? [bad] : [];
        scene = sc;
        sceneHash = hash;
        stateHash = "";
        // Held by the GM: the card, and an empty scene behind it.
        const held = replica.held;
        shown = held === null ? undefined : held ? { off: true, card: held } : { off: true };
        if (first) {
          first = false;
          seatScreen = seat.screens?.[0] ?? null;
          seatKit = seat.kit;
          seatPalette = seat.palette;
          void useScreenWith([...replica.dataViews], "standard").catch((e) => (sceneErrors = [String(e)]));
        }
      };
      replica.join();
      const again = setInterval(() => (link.state === "joining" ? replica.join() : clearInterval(again)), 1500);
      setInterval(() => replica.tick(), 1000);
    });
  } else if (joined) {
    const id = `player-${Math.random().toString(36).slice(2, 10)}`;
    void Promise.all([roomHub(id), loadFacts()]).then(([hub]) => {
      const replica = new PlayerReplica(
        hub,
        (m) => {
          // The seat the game master's machine joined this screen as (its link's, when the link's key held).
          const as = m.you ?? seatId;
          const seat = m.seats.find((x) => x.id === as) ?? (as === "table" ? sharedTableSeat() : null);
          if (!seat) {
            sceneErrors = [`This link's seat (${seatId}) is not in the game master's session any more. Ask for a new link.`];
            return Promise.reject(new Error(sceneErrors[0]));
          }
          audience = audienceOf(seat);
          lens = seat.lens ?? null;
          seatLabel = seat.label;
          mayAsk = seat.may_send.includes("set_value");
          seatScreen = seat.screens?.[0] ?? null;
          seatKit = seat.kit;
          seatPalette = seat.palette;
          embedList = seat.embed_origins;
          brand = seat.brand ?? null;
          live = seat.live;
          words = joinWordsOf(m.packs);
          seatKnown = true;
          // The sample's recorded facts under the GM's campaign's own universe id (launch review 3.2).
          facts = reroot(facts, SAMPLE_UNIVERSE.id, m.universe.id);
          return openBrowserSession({ base: document.baseURI, seat, universe: m.universe, packs: m.packs });
        },
        { kernel: "", app: APP_VERSION, now: () => performance.now() },
      );
      replicaRef = replica;
      replica.onRequests = (r) => (mine = [...r]);
      replica.onStatus = (st) => {
        link = st;
        if (st.state === "live" || st.state === "offline") stateHash = st.state_hash;
      };
      let layoutKey = "";
      replica.onSession = (s) => {
        oldScreens.now = replica.oldScreens;
        speedMarks.on = replica.speedMarks;
        session = s;
        readFrom = null;
        viewsTold = replica.dataViews;
        sessionReady = true;
        cardSession = session;
        shown = shownFor(replica);
        party = partyOf(replica.party());
        clockWords = replica.clockWords();
        told = replica.clockTold();
        perfEdge = s.device();
        layoutKey = layoutNow();
        void useScreen(s).then(refresh).catch((e) => (sceneErrors = [String(e)]));
      };
      // The role's layout (PB7 role card, PB13): a change of it, or of the made layout it names, reloads the screen.
      const layoutNow = () => {
        const asked = (shown && "scope" in shown ? shown.screen : undefined) ?? seatScreen;
        // A kit's layout changes with the situation (AT14): a send from a system to a world swaps the screen.
        const kitWay = seatKit ? `${seatKit}:${asked ? "" : situationOf(shown)}` : "";
        return `${asked ?? ""}|${kitWay}|${sentPart(shown) ?? ""}|${asked?.startsWith("mine.") ? JSON.stringify(replica.layouts.find((d) => (d as unknown as ScreenDoc).id === asked) ?? null) : ""}`;
      };
      replica.onUpdate = () => {
        sentPictures = replica.pictures;
        oldScreens.now = replica.oldScreens;
        speedMarks.on = replica.speedMarks;
        viewsTold = replica.dataViews;
        const sent = shownFor(replica);
        // The role in front says what the screen wears; with one role, that is the seat's own.
        const own = replica.seats().find((x) => x.id === seatId);
        const mine = own && partNow() ? { ...partNow()!, live: own.live } : own;
        if (!new URLSearchParams(location.search).get("screen")) seatScreen = mine ? (mine.screens?.[0] ?? null) : seatScreen;
        if (mine && mine.kit !== seatKit) seatKit = mine.kit;
        if (mine && mine.palette !== seatPalette) seatPalette = mine.palette;
        if (mine && JSON.stringify(mine.brand ?? null) !== JSON.stringify(brand)) brand = mine.brand ?? null;
        if (JSON.stringify(mine?.live ?? null) !== JSON.stringify(live ?? null)) live = mine?.live;
        clockWords = replica.clockWords();
        const clock = replica.clockTold();
        if (JSON.stringify(clock) !== JSON.stringify(told)) told = clock;
        const ship = partyOf(replica.party());
        if (JSON.stringify(ship) !== JSON.stringify(party)) party = ship;
        if (JSON.stringify(sent ?? null) !== JSON.stringify(shown ?? null)) {
          const was = shown && "scope" in shown ? shown.screen : undefined;
          shown = sent;
          const now = sent && "scope" in sent ? sent.screen : undefined;
          // Another screen named: load it before the scene is built for it.
          if (was !== now && session) return void useScreen(session).then(refresh).catch((e) => (sceneErrors = [String(e)]));
        }
        const key = layoutNow();
        // Not gated on the first screen having arrived: a kit or layout chosen while that load is still in flight would
        // otherwise be dropped (the load read the old kit), and nothing later asks again. The last load asked wins.
        if (key !== layoutKey && session) {
          layoutKey = key;
          return void useScreen(session).then(refresh).catch((e) => (sceneErrors = [String(e)]));
        }
        if (session && screenDoc) void refresh();
      };
      follow = () => replica.onUpdate();
      replica.join(hello, seatKey);
      // Ask again until the GM answers (the GM's page may open after this one).
      const ask = setInterval(() => (link.state === "joining" ? replica.join(hello, seatKey) : clearInterval(ask)), 1500);
      setInterval(() => replica.tick(), 1000);
    });
  } else {
    Promise.all([loadFacts(), ...stackDoc.packs.map(async (p) => (await fetch(new URL(p, document.baseURI))).json())])
      .then(([, ...packs]) => openBrowserSession({ base: document.baseURI, seat: gmSeat(), universe: facts.universe, packs }))
      .then(async (s) => {
        const bad = await enterFacts(s, facts);
        if (bad) throw new Error(`recorded facts refused: ${JSON.stringify(bad)}`);
        session = s;
        perfEdge = s.device();
        await useScreen(s);
        await refresh();
        stateHash = await s.stateHash();
      })
      .catch((e) => (sceneErrors = [String(e)]));
  }

  let selection = $state<string | null>(null);
  // The held screen's ground (PC5): the postcard sent with the card. Postcards in turn change by a slow fade; under
  // reduced motion the screen keeps the first one for as long as the same card is held.
  let heldGround = $state<HeldGround | null>(null);
  let heldFor: string | null = null;
  $effect(() => {
    const s = shown;
    // Only a picture as plain data is drawn (it also goes into a style); anything else is no ground.
    const g = s && "off" in s && s.ground && /^data:image\/[a-z+.-]+;base64,[A-Za-z0-9+/=]+$/.test(s.ground.picture) ? s.ground : null;
    const card = s && "off" in s ? (s.card ?? "") : null;
    if (!g) return void ((heldGround = null), (heldFor = null));
    if (heldGround && heldFor === card && reducedNow()) return;
    if (heldGround?.id !== g.id || heldGround.picture !== g.picture) heldGround = g;
    heldFor = card;
  });
  // Words sent with what is shown (PB6): a card over the picture until the GM takes them back or the player puts it away.
  const sayWords = $derived(shown && "scope" in shown && shown.say ? shown.say : "");
  // A travelogue sent to the table (TL5, travelogues design 6): the screen gets its levels ready behind a cover, tells
  // the GM how ready it is, and when the GM presses Play zooms in (the levels it draws: the web, the galaxies nearby,
  // our galaxy) and fades onto the place. Below the galaxy it fades straight onto the place. Played once per send.
  const travelSent = $derived(shown && "scope" in shown && shown.travel ? shown : null);
  const travelId = $derived(travelSent ? travelKey(travelSent) : "");
  // The upper levels are read from the universe's galaxies, which only the GM's machine charts (session.ts homeGalaxy,
  // haloCell, galaxyChart, webSlice). A players' seat may read them while it plays the journey it was sent, and no
  // longer (Alex, 14 Dec 2026: "Yes, for the sent journey only"), as a landing's ground is granted while it is watched.
  const travelWay = $derived(travelSent && !isSealed ? screenJourney(travelSent) : null);
  function granted(s: ViewSession): ViewSession {
    s.grantJourney?.(true);
    return s;
  }
  let travelEnded = $state("");
  const travelling = $derived(!!travelSent && travelEnded !== travelId && !isSealed);
  function travelReady(state: "getting" | "ready" | "failed") {
    if (travelId && replicaRef instanceof PlayerReplica) replicaRef.ready(screenId, travelId, state);
  }
  $effect(() => {
    if (!(travelling && travelWay)) untrack(() => cardSession?.grantJourney?.(false));
  });
  // A send with no level this screen draws is ready at once; Play fades it in.
  $effect(() => {
    if (!travelling || travelWay) return;
    untrack(() => travelReady("ready"));
    if (travelSent?.play !== undefined) {
      const id = travelId;
      setTimeout(() => (travelEnded = id), 600);
    }
  });
  let sayHidden = $state("");
  // The dial (PV1): how much of this screen is the player's. Watch takes no input but sound.
  const freedom = $derived(shown && "scope" in shown ? (shown.freedom ?? DEFAULT_FREEDOM) : DEFAULT_FREEDOM);
  const readOnly = $derived(freedom === "watch");
  // A photograph that went to other screens and not this one (PV2): the nearest live part instead, said plainly.
  const withheld = $derived(shown && "scope" in shown ? (shown.photo_withheld ?? "") : "");
  // A send that names a thing (a bookmark's selection, PB3) selects it here, once per send, if this screen's scene has it.
  let focusSent = "";
  $effect(() => {
    const f = shown && "scope" in shown ? (shown.selected ?? "") : "";
    const key = f ? `${f}|${shown && "scope" in shown ? shown.title : ""}` : "";
    if (key === focusSent) return;
    if (f && !scene?.subjects.some((x) => x.address === f)) return;
    focusSent = key;
    if (f) selection = f;
  });
  // Find on a player's screen (FA1): this seat's own scene and nothing else, read as the picture beside it reads it.
  const found = $derived.by(() => {
    const drawn = scene ? systemFromPlayer(scene) : null;
    if (!scene || !drawn) return [];
    const system = scene.scope;
    const have = new Set(scene.subjects.map((x) => x.address));
    const ships = seatSystem?.craft;
    return findIndex({ scene, systems: [{ system, title: drawn.title }], drawn: { [system]: drawn.subjects }, ...(ships ? { ships, ships_of: system } : {}) })
      .flatMap((s) => s.items)
      .filter((i) => have.has(i.id));
  });
  // The Scanned control acts on the body in focus; the kernel says which view each tap left in force.
  const target = $derived(scene ? focusOf(scene, selection) : undefined);
  let scanned = $state<Record<string, boolean>>({});
  const which = $derived(target && scanned[target.address] ? "after" : "before");
  let busy = false;
  async function setSensor(v: "before" | "after") {
    if (!session || !target || busy || (v === "after") === !!scanned[target.address]) return;
    busy = true;
    const address = target.address;
    const r = await session.send({ kind: "scan_toggle", address, audience: AUDIENCE, at_yr: facts.at_yr });
    if (r.status === "applied") scanned = { ...scanned, [address]: !scanned[address] };
    else sceneErrors = [JSON.stringify(r)];
    await refresh();
    busy = false;
  }
  const saved = loadPref("player-theme");
  let theme = $state(PLAYER_THEMES.some((t) => t.id === saved) ? saved! : "chart");
  // An old screen the player picked for themselves wears the campaign's setting too (tube.ts).
  const picked = $derived(PLAYER_THEMES.find((t) => t.id === theme)!);
  const wornLook = $derived(kitLook ?? (isOldScreen(picked) ? oldScreenLook(picked, oldScreens.now) : null));
  const themeDoc = $derived(wornLook?.doc ?? picked);
  const vocabId = $derived(themeDoc.vocab && VOCABS[themeDoc.vocab] ? themeDoc.vocab : screenDoc && screenDoc.vocab in VOCABS ? screenDoc.vocab : "plain");
  // Tags by the words their pack or the game master gave them (TG10), read again with each scene that brings a new one.
  let tagWords = $state.raw<Record<string, string>>({});
  const tagKey = $derived([...new Set(scene?.subjects.flatMap((x) => x.tags) ?? [])].sort().join(" "));
  $effect(() => {
    void scene;
    if (tagKey) void session?.tagWords?.().then((w) => JSON.stringify(w) !== JSON.stringify(tagWords) && (tagWords = w));
  });
  // And what each wears (TG16): a colour, and a picture that ships or that the game master's machine has sent.
  let sentPictures = $state.raw<Readonly<Record<string, string>>>({});
  let tagLooks = $state.raw<NonNullable<Vocab["tag_looks"]>>({});
  $effect(() => {
    void scene;
    const keys = tagKey.split(" ").filter(Boolean);
    const sent = sentPictures;
    if (!keys.length) return;
    void session?.tagLooks?.().then(async (all) => {
      const mine = keys.flatMap((t) => (all[t] ? [[t, all[t]!] as const] : []));
      const held = await tagPictures(mine.flatMap(([, l]) => l.image ?? []), Object.fromEntries(Object.entries(sent).map(([ref, src]) => [ref, { src }])));
      const next = Object.fromEntries(mine.map(([t, l]) => {
        const picture = refPicture({ things: {}, tags: [], groups: [], tiers: [], images: held }, l.image);
        return [t, { ...(l.colour && /^#[0-9a-f]{3,6}$/i.test(l.colour) ? { colour: l.colour } : {}), ...(picture ? { picture } : {}), ...(l.mute ? { mute: l.mute } : {}), ...(l.off ? { off: true as const } : {}) }];
      }));
      if (JSON.stringify(next) !== JSON.stringify(tagLooks)) tagLooks = next;
    });
  });
  const vocab = $derived({ ...VOCABS[vocabId]!, tags: { ...tagWords, ...VOCABS[vocabId]!.tags }, tag_looks: tagLooks });
  // Symbols are the player's choice, apart from the theme; the theme says what it can carry.
  const savedSym = loadPref("player-symbology");
  let symbology = $state(SHIPPED.some((d) => d.id === savedSym) ? savedSym! : SHIPPED[0]!.id);
  const marker = $derived(markerFor(symbology, SHIPPED, themeDoc));
  $effect(() => savePref("player-symbology", symbology));
  // Screen effects follow the viewer: no motion when asked, none at all for more contrast or when switched off.
  const media = (q: string) => typeof matchMedia === "function" && matchMedia(q).matches;
  let effects = $state(loadPref("effects") !== "off");
  // The performance readout (PF1b): the same switch as the chart room's, for players' own devices.
  let perfOn = $state(loadPref("perf.readout") === "on");
  perf.setEnabled(loadPref("perf.readout") === "on");
  let perfEdge = $state<{ tier: string; unitsPerSecond: number } | undefined>(undefined);
  $effect(() => {
    perf.setEnabled(perfOn);
    savePref("perf.readout", perfOn ? "on" : "off");
  });
  const layers = $derived(filterLayers(themeDoc.filters, { reducedMotion: media("(prefers-reduced-motion: reduce)"), off: !effects || media("(prefers-contrast: more)") }));
  /** A CRT look bends its picture (Alex, 27 Dec 2026), as much as this device's own slider says. */
  const glass = $derived(layers.some((l) => l.kind === "glass") ? crtGlass.strength : 0);
  const rootFx = $derived(layers.map((l) => l.root).join(" "));
  // Screen delivery (atlas design 11A.4a, AT15a): the picture arrives and leaves in the look's own way. Power on when
  // the screen first shows a picture or a hold is released; Arrive for each new send (in full the first time); Power
  // off as the GM holds the screen or turns it off. A look with no deliveries just shows the picture, as before. A tap
  // or a key finishes any delivery; reduced motion makes each a plain fade.
  const reducedNow = () => media("(prefers-reduced-motion: reduce)");
  const sendKey = $derived(shown && "scope" in shown ? JSON.stringify(shown) : "");
  const picture = $derived(!!scene && !!checked?.ok && !(shown && "off" in shown) && embed.mode !== "refused");
  let arrival = $state<DeliveryPlan | null>(null);
  let pictureWasOn = false;
  const sendsSeen = new Set<string>();
  $effect(() => {
    const on = picture;
    const key = sendKey;
    const look = themeDoc.delivery;
    untrack(() => {
      if (!on) return void (pictureWasOn = false);
      if (look && !pictureWasOn) arrival = resolveDelivery(look, "power_on", { first: true, reducedMotion: reducedNow() });
      else if (look && key && !sendsSeen.has(key)) arrival = resolveDelivery(look, "arrive", { first: true, reducedMotion: reducedNow() });
      if (key) sendsSeen.add(key);
      pictureWasOn = true;
    });
  });
  const powerOff = () => (shown && "off" in shown && themeDoc.delivery ? resolveDelivery(themeDoc.delivery, "power_off", { reducedMotion: reducedNow() }) : null);
  $effect(() => {
    const root = document.documentElement;
    root.setAttribute("style", wornLook ? wornLook.css : themeCss(theme, ALL_THEMES));
    root.style.colorScheme = themeDoc.mode;
    root.dataset.theme = wornLook ? wornLook.theme : theme;
    savePref("player-theme", theme);
    savePref("effects", effects ? "on" : "off");
  });

  // Light (O1): players see light only from facts their data view gives them, through the device's one lens (LN1).
  // The players' chart is illustrative and keeps its own marks: the Lens is True's alone (Alex, 1 Dec 2026).
  const mark = (x: PlayerScene["subjects"][number]) => marker.mark(playerSubjectOf(x));

  // A place by the name the table knows it by: from this scene when it is here, else the last part of its address.
  function placeName(a: string): string {
    const hit = scene?.subjects.find((x) => x.address === a);
    if (hit) return subjectName(hit);
    // A star between the stars (the party flew there): its short name.
    if (/\/cell:[^/]+\/sys:[^/]+$/.test(a)) return systemShort(a);
    const last = lastOf(a);
    return last.charAt(0).toUpperCase() + last.slice(1).replace(/[-_]/g, " ");
  }
  const dayWords = (d: number) => (d < 2 ? `${Math.round(d * 24)} hours` : d < 400 ? `${Math.round(d)} days` : `${sayNumber(d / 365.25, 0, { decimals: 1 })} years`);
  const star = $derived(scene ? scene.subjects.find((s) => s.address === scene!.scope) : undefined);

  // The one frame (UF5): what the picture hands over, the view this seat chose with the chips (until the GM sends
  // another), and the names the level line may print, all from this seat's own scene or the send itself.
  let fill = $state.raw<SeatFill | null>(null);
  let seatView = $state.raw<ViewChoice | null>(null);
  // The parts beside the picture: open at a desk, a sheet that waits for a press on a phone.
  let panelOpen = $state(!onPhone());
  $effect(() => {
    void sendKey;
    seatView = null;
  });
  // On a vector old screen Wireframe is the one Vector look, unless this seat turned it to another.
  const sent = $derived<ViewChoice | null>(fill?.controls ? (fill.view ?? DEFAULT_VIEW) : null);
  const choice = $derived(seatView ?? (sent && wornLook && oldScreens.vector && (sent.wire ?? "lines") === "lines" ? { ...sent, wire: "vector" as const } : sent));
  const standBy = $derived(!!shown && "off" in shown);
  const level = $derived(seatLevel(shown));
  const chosen = $derived(scene && selection && selection !== scene.scope ? scene.subjects.find((x) => x.address === selection) : undefined);
  const canAsk = $derived(joined && mayAsk && !watching && !readOnly);
  // The panel's heading: the thing in focus as this seat knows it, else the screen's own name.
  const panelHead = $derived({ kind: screenDoc?.label ?? "", name: target ? subjectName(target) : (screenDoc?.label ?? "") });
  const levelNames = $derived({
    system: star ? subjectName(star) : null,
    world: watching?.label ?? (chosen ? subjectName(chosen) : null),
    ground: watching?.site.label || null,
  });

  // The tabletop bridge: tell the allowed tabletop the view is ready and what is in focus; take its "focus this" asks for subjects this seat already sees.
  let bridge = $state<EmbedBridge | null>(null);
  $effect(() => {
    if (embed.mode !== "embedded") return;
    const b = new EmbedBridge(embed.origin, window.parent, (f) => {
      const h = (e: MessageEvent) => f({ origin: e.origin, source: e.source, data: e.data });
      addEventListener("message", h);
      return () => removeEventListener("message", h);
    });
    b.onAsk((a) => {
      if (scene?.subjects.some((x) => x.address === a.address)) selection = a.address;
    });
    b.send({ source: "sse4", v: 1, type: "ready", seat: seatLabel, audience });
    bridge = b;
    return () => {
      b.close();
      bridge = null;
    };
  });
  $effect(() => {
    const t = scene && selection ? scene.subjects.find((x) => x.address === selection) : undefined;
    bridge?.send({ source: "sse4", v: 1, type: "focus", address: t?.address ?? null, name: t ? subjectName(t) : null });
  });
</script>

{#if !clean}<SiteUpdate />{/if}
<div class="page" class:bare class:clean class:clear={clearGround} style={rootFx} data-embed={embed.mode} data-clean={clean ? "" : undefined}>
  {#if bare}
    {@render stage()}
  {:else}
    <SeatFrame at={level} names={levelNames} {standBy} {fill} words={screenDoc?.label ?? ""} kicker="{screenDoc?.label ?? "…"}{screenDoc?.data_view ? ` · seen through ${screenDoc.data_view}` : ""} · audience {scene?.audience ?? "…"}" {freedom} {choice} onchoice={(c) => (seatView = c)} date={clockWords} notes={steeredNotes} {found} selected={selection} onfound={(a) => (selection = a)}>
      {#snippet lead()}{#if brand}<span class="brand" data-brand>{#if brand.logo && brand.mono}<span class="mono" style="--logo: url('{brand.logo}')"></span>{:else if brand.logo}<img src={brand.logo} alt="" />{/if}{brand.name}</span>{/if}{/snippet}
      {#snippet ship()}
        {#if party}<button type="button" class="ship" aria-expanded={partyOpen} onclick={() => (partyOpen = !partyOpen)} data-party-ship={party.ship} data-party-at={party.at} title={party.voyage ? `Last voyage: ${placeName(party.voyage.from)} to ${placeName(party.voyage.to)}, ${dayWords(party.voyage.days)}` : undefined}>Aboard <strong>{party.name}</strong>{!party.at && party.flight ? `, on its way to ${placeName(party.flight.stops[party.flight.stops.length - 1] ?? "")}` : !party.at ? "" : party.at === scopeNow() ? ", in this system" : `, at ${placeName(party.at)}`}</button>{/if}
        <!-- The party's ship card (track MC, MC8): what the table knows of it, opened from the line above. -->
        {#if party && partyOpen}<div class="party-pop" use:opensFrom={() => document.querySelector("header [data-party-ship]")}><PartyShipCard session={cardSession} {party} tick={stateHash} onask={joined && link.state === "live" ? askGmFor : undefined} /></div>{/if}
      {/snippet}
      {#snippet banner()}
        {#if joined && link.state !== "live"}
          <div class="banner" role="status" aria-label="Game master" data-link={link.state}>
            {#if link.state === "joining"}{say(words.joining)}
            {:else if link.state === "resync"}Catching up with the game master ({link.reason})…
            {:else if link.state === "offline"}{say(words.away)}
            {:else if link.state === "reload"}<strong>{link.reason}</strong> <button type="button" data-link-reload disabled={matching} onclick={async () => ((matching = true), (matchNote = await reloadToMatch()), (matching = false))}>{matching ? "Fetching the newest version…" : "Reload"}</button>{#if matchNote} <span data-match-note>{matchNote}</span>{/if}{/if}
          </div>
        {/if}
      {/snippet}
      {#snippet menu()}
        {#if !kitLook}<label class="pick">Theme
          <select bind:value={theme} title={themeDoc.description}>{#each PLAYER_THEMES as t (t.id)}<option value={t.id}>{t.name}</option>{/each}</select>
        </label>{/if}
        <label class="pick">Symbols
          <select bind:value={symbology}>{#each SHIPPED as d (d.id)}<option value={d.id}>{d.name}</option>{/each}</select>
        </label>
        {#if themeDoc.filters?.length}<label class="pick"><input type="checkbox" bind:checked={effects} /> Screen effects</label>{/if}
        {#if layers.some((l) => l.kind === "glass") || watching}<span class="pick"><GlassSlider /></span>{/if}
        <label class="pick" title="Time this device, for the minimum spec; nothing is sent"><input type="checkbox" bind:checked={perfOn} data-perf-switch /> Performance</label>
      {/snippet}
      {#snippet controls()}
        {#if !screenDoc?.data_view && !joined}
        <Segmented
          label="Sensor data"
          value={which}
          options={[
            { value: "before", label: "Long range" },
            { value: "after", label: "Scanned" },
          ]}
          onchange={(v) => setSensor(v)}
        />
        {/if}
      {/snippet}
      {#snippet sound()}
        {#if scene}<div class="soundbar"><SoundControl scene={orbitScene(scene.scope, voicesFromPlayers(scene))} key="sound.players" /></div>{/if}
      {/snippet}
      {#snippet roletabs()}
        {#if parts.length}<RoleTabs roles={[{ id: seatId, ...ownRole }, ...parts.map((p) => ({ id: p.id, label: p.label, tabs: p.console ?? [] }))]} {playing} {seen} onplay={play} />{/if}
      {/snippet}
      {#snippet tabstrip()}
        {#if tabs.length}<ConsoleTabs {tabs} open={open?.tab ?? null} {seen} locked={readOnly} onopen={openTab} />{/if}
      {/snippet}
      {@render stage()}
      {#if listOpen && !standBy}<ConsoleList entry={listOpen} onopen={(a) => openTab(listOpen!.id, a)} />{/if}
    </SeatFrame>
  {/if}
  {#if travelling && travelSent}
    {#if travelWay && cardSession}
      {#key travelId}<Journey session={granted(cardSession)} to={travelWay.to} system={travelSent.scope} handover={true} approach={{ ...travelSent.travel, from: travelWay.from, go_on: { after_s: 2 } }} play={travelSent.play} goes={travelSent.title ? { name: travelSent.title } : null} onready={travelReady} onclose={() => (travelEnded = travelId)} />{/key}
    {:else}
      <div class="travel-wait" class:going={travelSent.play !== undefined} data-travel-wait={travelSent.play !== undefined ? "playing" : "waiting"}><p>▶ {travelSent.title ?? "Travelogue"}</p></div>
    {/if}
  {/if}
  <footer class="status" hidden={bare} data-state-hash={stateHash} data-scene-hash={sceneHash} data-sealed={isSealed || undefined} data-seat={joined ? seatId : undefined} data-audience={audience} data-link={joined ? link.state : "local"} data-via={via}>Scene: live from {isSealed ? "the game master's machine (sealed seat: this screen holds no seed and runs no kernel)" : joined ? "this screen's kernel, in step with the game master" : "the kernel"} {via ? ` (via ${via === "relay" ? "the site's relay" : "this browser"})` : ""} for {seatLabel && seatId !== "table" ? `the seat ${seatLabel}, ` : ""}the {heard} audience{sceneHash ? ` · scene ${sceneHash.slice(0, 10)}` : ""}{stateHash ? ` · state ${stateHash.slice(0, 10)}` : ""} {joined ? "" : screenDoc?.data_view ? ` · fixed to the ${screenDoc.data_view} view by the screen document` : ` · the Scanned control stands in for the GM's button and taps it for ${target ? subjectName(target) : "the body in focus"}`}</footer>
</div>

{#snippet steeredNotes()}
  {#if readOnly && !clean}<p class="steered" data-steered data-freedom-said={freedom}>{FREEDOM_WORDS.watch}: the game master has this screen</p>{/if}
  {#if withheld && !clean}<p class="steered" data-photo-withheld>A photograph of the {withheld} went to other screens; this one shows what it can draw for you.</p>{/if}
{/snippet}

{#snippet askGm()}
  <section class="ask" aria-label="Ask the game master">
    <form onsubmit={(e) => (e.preventDefault(), askName())}>
      <label>Suggest a name for {target ? subjectName(target) : "the body in focus"} <input type="text" bind:value={ask} maxlength="40" disabled={link.state !== "live" || !target} /></label>
      <button type="submit" disabled={link.state !== "live" || !target || !ask.trim()}>Ask the game master</button>
    </form>
    {#if askError}<p class="err">{askError}</p>{/if}
    {#if mine.length}
      <ul>{#each mine as r (r.id)}<li data-own-request={r.status}>{askWords(r.intent)}: {r.status === "waiting" ? "waiting for the game master" : r.status}{r.reason ? ` (${r.reason})` : ""}</li>{/each}</ul>
    {/if}
  </section>
{/snippet}

{#snippet stage()}
  {#if embed.mode === "refused"}
    <main class="problem" role="alert"><h2>This view cannot be shown here</h2><p>{embed.reason}</p></main>
  {:else if shown && "off" in shown}
    {#if heldGround}
      <!-- A held card with a ground (PC5, postcards design 8.4): the postcard full screen, the card's words over a soft shade on its quiet side, who said a quote beneath. One piece of words only. -->
      <main class="off held grounded" data-screens-off data-held={shown.card ?? ""} data-held-ground={heldGround.id}>
        {#key heldGround.id}<div class="ground-wash" style:background-image={`url("${heldGround.picture}")`} aria-hidden="true"></div><img class="ground" src={heldGround.picture} alt={heldGround.name} data-ground-picture />{/key}
        {#if shown.card}
          <div class="words" data-held-kind={shown.kind ?? "plain"}>
            <p class="card">{shown.card}</p>
            {#if shown.by}<p class="by" data-held-by>{shown.by}</p>{/if}
          </div>
        {/if}
        <p class="ground-name" data-ground-name>{heldGround.name}</p>
      </main>
    {:else if shown.card}
      <main class="problem off held" data-screens-off data-held={shown.card} data-held-kind={shown.kind ?? "plain"}><div class="words"><p class="card">{shown.card}</p>{#if shown.by}<p class="by" data-held-by>{shown.by}</p>{/if}</div></main>
    {:else}
      <main class="problem off" data-screens-off><p>Nothing to show here for now. The game master chooses what comes up.</p></main>
    {/if}
  {:else if (checked && !checked.ok) || sceneErrors.length}
    <main class="problem" role="alert"><h2>This screen cannot be shown</h2><ul>{#each [...(checked && !checked.ok ? checked.errors : []), ...sceneErrors] as e}<li>{e}</li>{/each}</ul></main>
  {:else if !scene || !checked?.ok}
    <main class="problem" aria-busy="true"><p data-join-words>{say(words.waiting)}</p><p class="alpha" data-alpha>An alpha preview of what is coming. To use Star System Explorer for real today, use <a href={V3_URL} target="_blank" rel="noopener">version 3 ›</a></p></main>
  {:else}
    <div class="tube" use:curvedGlass={{ strength: glass, presses: true }}>
    {#key vocabId}
      <main class="grid" use:deliver={arrival} out:deliverOut|global={powerOff()} class:read-only={readOnly} data-read-only={readOnly ? "" : undefined} data-freedom={freedom}><ScreenRuntime screen={checked.screen} {scene} {vocab} {mark} {live} landing={landingNow} {landingView} picture={seatSystem ? () => seatSystem.picture : undefined} flight={seatFlight ? () => seatFlight.view : undefined} {ground} shown={shownNow} brand={() => brand} {controlSet} still={clean} {freedom} {places} {...bare ? {} : { frame: (f: SeatFill | null) => (fill = f), ownView: () => seatView, panel: panelHead, ...(canAsk ? { foot: askGm } : {}) }} bind:panelOpen bind:selection /></main>
      {#if bare}{@render steeredNotes()}{/if}
    {/key}
    </div>
    {#if sayWords && sayHidden !== sayWords}
      <!-- A Read aloud sent to screens (PB6, design 4.3): plain words on a card over the picture. The player may put it away; new words bring it back. -->
      <aside class="say-card" data-say role="status" aria-live="polite">
        <p>{sayWords}</p>
        {#if !clean}<button type="button" class="say-hide" data-say-hide onclick={() => (sayHidden = sayWords)}>Put away</button>{/if}
      </aside>
    {/if}
  {/if}
{/snippet}

<FillScreen />
{#if perfOn}
  <PerfReadout kernel="" edge={perfEdge} onclose={() => (perfOn = false)} />
{/if}
<FilterChain {layers} />

<style>
  .travel-wait {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: grid;
    place-items: center;
    background: #000;
    color: #ccc;
    transition: opacity 0.6s ease;
  }
  .travel-wait.going {
    opacity: 0;
  }
  :global(html, body) {
    margin: 0;
    background: var(--sse-ground);
    color: var(--sse-ink);
    font-family: var(--sse-font-body);
  }
  :global(*:focus-visible) {
    outline: 2px solid var(--sse-focus);
    outline-offset: 2px;
  }
  /* The one frame (UF5): the page is the screen, and nothing in it is below the fold. */
  .page {
    height: 100dvh;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-family: var(--sse-font-display);
    font-weight: 600;
    color: var(--sse-ink);
  }
  /* A light mark, drawn in the screen's ink, as the letterhead draws it. */
  .brand .mono {
    width: 48px;
    height: 24px;
    background: currentColor;
    mask: var(--logo) center / contain no-repeat luminance;
  }
  .brand img {
    height: 24px;
    width: auto;
    max-width: 64px;
    object-fit: contain;
  }
  .page.bare {
    height: auto;
    min-height: 100dvh;
    display: grid;
    grid-template-rows: 1fr;
    overflow: visible;
  }
  /* The clean output: a 16:9 picture, letterboxed in whatever window the stream gives it, no pointer. */
  .page.clean {
    width: min(100vw, calc(100vh * 16 / 9));
    height: min(100vh, calc(100vw * 9 / 16));
    min-height: 0;
    margin: auto;
    overflow: hidden;
    cursor: none;
  }
  .page.clear {
    background: transparent;
  }
  :global(body.sse-clear-ground),
  :global(html:has(body.sse-clear-ground)) {
    background: transparent;
  }
  .ship {
    font: inherit;
    font-size: 13px;
    color: var(--sse-ink-muted);
    white-space: nowrap;
    background: transparent;
    border: 1px solid transparent;
    padding: 2px 6px;
    cursor: pointer;
  }
  .ship:hover,
  .ship[aria-expanded="true"] {
    border-color: var(--sse-rule);
  }
  .party-pop {
    position: absolute;
    top: 100%;
    right: 16px;
    z-index: 20;
    padding: 12px 14px;
    background: var(--sse-ground);
    border: 1px solid var(--sse-rule);
    box-shadow: 0 6px 24px rgb(0 0 0 / 0.18);
    max-height: 70vh;
    overflow: auto;
  }
  .ship strong {
    color: var(--sse-ink);
    font-weight: 600;
  }
  .alpha {
    margin-top: 18px;
    font-size: 13px;
    color: var(--sse-ink-muted);
  }
  .alpha a {
    color: var(--sse-accent);
  }
  .ask {
    margin-top: 12px;
    font-size: 13px;
  }
  .ask form {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .ask input,
  .ask button {
    min-height: 36px;
    font: inherit;
  }
  .ask ul {
    margin: 6px 0 0;
    padding-left: 18px;
  }
  .ask .err {
    margin: 4px 0 0;
    color: var(--sse-alert);
  }
  .banner {
    flex-basis: 100%;
    padding: 8px 12px;
    border: var(--sse-line) solid var(--sse-ink);
    border-left-width: 4px;
    border-radius: var(--sse-radius);
    background: var(--sse-ground-raised);
    font-size: 14px;
  }
  .banner button {
    margin-left: 8px;
    min-height: 32px;
    font: inherit;
  }
  .pick {
    display: flex;
    gap: 8px;
    align-items: center;
    min-height: 40px;
    font-size: 13px;
  }
  .pick select {
    min-height: 40px;
    padding: 0 8px;
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    background: var(--sse-ground-raised);
    color: var(--sse-ink);
    font: inherit;
  }
  /* What a CRT look bends: the picture, not the frame round it. */
  .tube {
    display: grid;
    min-width: 0;
    min-height: 0;
  }
  .page:not(.bare) .tube {
    position: absolute;
    inset: 0;
  }
  .grid {
    padding: 20px 24px;
  }
  /* In the frame a screen that keeps its own arrangement scrolls inside it; one picture fills it (ScreenRuntime). */
  .page:not(.bare) main {
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    min-height: 0;
    overflow: auto;
  }
  .page:not(.bare) .say-card {
    position: absolute;
    bottom: 16px;
  }
  .page:not(.bare) .steered {
    position: static;
  }
  .soundbar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
    font-family: var(--sse-font-body);
    font-size: 12px;
    color: var(--sse-ink-muted);
  }
  .status {
    flex: none;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 4px 12px;
    border-top: var(--sse-line) solid var(--sse-rule);
    font-family: var(--sse-font-mono);
    font-size: 11px;
    color: var(--sse-ink-muted);
  }
  .problem {
    padding: 24px;
  }
  /* A holding card (Switchboard): one line of words in the middle of the glass, arriving by a fade until looks exist. */
  .held {
    min-height: 60vh;
    display: grid;
    place-items: center;
    text-align: center;
  }
  .held .card {
    font-family: var(--sse-font-mono);
    font-size: clamp(16px, 2.4vw, 28px);
    letter-spacing: 0.04em;
    max-width: 36ch;
    margin: 0;
    animation: card-in var(--sse-motion) var(--sse-ease);
  }
  .held .by {
    margin: 8px 0 0;
    font-size: clamp(12px, 1.4vw, 16px);
    color: var(--sse-ink-muted);
  }
  .held .by::before {
    content: "— ";
  }
  /* A ground: the postcard fills the glass; the words sit low on the left over a soft shade so they always read. */
  .grounded {
    position: relative;
    min-height: calc(100dvh - 66px);
    overflow: hidden;
    place-items: end start;
    text-align: left;
    background: #000;
  }
  /* The whole picture, never cropped (a globe stays round), on a soft wash of itself that fills the glass. */
  .grounded .ground,
  .grounded .ground-wash {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    animation: ground-in 2.4s ease;
  }
  .grounded .ground {
    object-fit: contain;
  }
  .grounded .ground-wash {
    background-size: cover;
    background-position: center;
    filter: blur(28px) brightness(0.55);
    transform: scale(1.1);
  }
  .grounded .words {
    position: relative;
    margin: 0 0 clamp(28px, 7vh, 72px) clamp(20px, 5vw, 64px);
    padding: 14px 18px;
    border-radius: var(--sse-radius);
    background: linear-gradient(90deg, rgb(0 0 0 / 0.55), rgb(0 0 0 / 0.3));
    color: #fff;
  }
  .grounded .by {
    color: rgb(255 255 255 / 0.78);
  }
  .grounded .ground-name {
    position: absolute;
    right: 14px;
    bottom: 10px;
    margin: 0;
    font-size: 11px;
    letter-spacing: var(--sse-label-tracking);
    text-transform: var(--sse-label-case);
    color: rgb(255 255 255 / 0.7);
    text-shadow: 0 1px 2px rgb(0 0 0 / 0.6);
  }
  @keyframes ground-in {
    from {
      opacity: 0;
    }
  }
  @keyframes card-in {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .held .card,
    .grounded .ground,
    .grounded .ground-wash {
      animation: none;
    }
  }
  @media (max-width: 760px) {
    .grid {
      padding: 12px;
    }
  }
  .say-card {
    position: fixed;
    left: 50%;
    bottom: 64px;
    transform: translateX(-50%);
    width: min(640px, calc(100vw - 32px));
    margin: 0;
    padding: 16px 20px 12px;
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-ink);
    border-radius: var(--sse-radius);
    box-shadow: var(--sse-card-shadow);
    z-index: 5;
    animation: card-in var(--sse-motion) var(--sse-ease);
  }
  .say-card p {
    margin: 0 0 8px;
    font-family: var(--sse-font-display);
    font-size: 20px;
    line-height: 1.4;
    white-space: pre-wrap;
  }
  .say-hide {
    font: inherit;
    font-size: 12px;
    color: var(--sse-ink-muted);
    background: transparent;
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    padding: 2px 8px;
    cursor: pointer;
  }
  @media (prefers-reduced-motion: reduce) {
    .say-card {
      animation: none;
    }
  }
  .steered {
    position: fixed;
    right: 16px;
    bottom: 12px;
    margin: 0;
    padding: 3px 10px;
    font-size: 12px;
    letter-spacing: 0.04em;
    color: var(--sse-ink-muted);
    background: var(--sse-ground-raised);
    border: var(--sse-line) solid var(--sse-rule);
    border-radius: var(--sse-radius);
    pointer-events: none;
  }
</style>
