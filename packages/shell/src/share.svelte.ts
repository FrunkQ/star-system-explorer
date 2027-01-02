// Sharing a session with players (V4): the GM shell records every applied
// intent from the moment the campaign opens, and serves players once the GM
// shares. A room is a random id; the players' link opens players.html with it.
// The GM serves both at once: BroadcastChannel for other windows and screens
// of this computer, and the site's relay (worker/index.js) for other devices.
import { BoardHistory, CardDeck, GROUND_TURN_MS, campaignGrounds, groundCandidates, groundTurns, holdGround, pickGround, stampFor, forAudience, partyFor, knowsAllPlaced, playersGet, sendFix, type SendFix, type PartyShip, type PlayerScene, type Groundwork, type Card, type GroundSet, type HoldCard, boardWire, holdingCardsOn, driveTo, emptyBoard, hold, rejoin, release, screenHello, send as boardSend, withReach, type Board, type PlayersReach } from "../../ui-contract/src/index.ts";
import { GmHost, SealedHost, sealedLink, observeOf, addSeat, checkSeats, updateSeat, oneLayoutPerRole, alsoPlays, asPlayed, type SeatChange, broadcastHub, gmRoomKey, defaultPlan, discoverIntent, joinLink, multiHub, relayHub, removeSeat, startIntents, type Audience, type HostState, type Hub, type Json, type PlayerRequest, type SeatPlan, type Session, type ViewSession, type Shown, type PackDoc, type HoldingCard } from "../../ui-contract/src/index.ts";
import { audiencesOf, emptyConsoles, itemFor, onConsole, type ConsoleEntry, type Consoles, type Seat, type SeatPart, type TagsRead, type Waiting } from "../../ui-contract/src/index.ts";
import { tagPictures } from "../../chart-grammar/src/tag-pictures.ts";
import { playTravel, readyLights, travelKey, waitingTravel, type ReadyLight, type ScreenReady } from "../../ui-contract/src/index.ts";

declare const __SSE_APP__: string;
export const APP_VERSION: string = typeof __SSE_APP__ === "string" ? __SSE_APP__ : "dev";

export interface Share {
  readonly host: GmHost;
  /** The holding cards on the stack (PB5), for the line card's choices. */
  readonly cards: readonly HoldingCard[];
  readonly state: HostState & { room: string | null; link: string | null; waiting: PlayerRequest[]; plan: SeatPlan; shown: Shown; board: Board; can_undo: boolean; can_redo: boolean; gets: Record<string, string>; fixes: Record<string, SendFix> };
  /** Change the Switchboard's board (PB1): `f` gets the board and returns the next; it goes on the board's undo history and out to every screen. */
  act(f: (b: Board) => Board): void;
  /** The travelogue on air that waits for Play (TL5), with a light per screen; null when there is none. */
  travel(): { title: string; lights: ReadyLight[] } | null;
  /** Play the waiting travelogue on every screen together (TL5). */
  play(): void;
  /** The board's own Undo and Redo (tonight's changes to what screens show; never a reveal). */
  undo(): void;
  redo(): void;
  /** Where the GM is now goes to the destination being driven (PB3b), if any; not a step on the board's history. */
  follow(live: Shown): void;
  /** Share, showing the table `first` (the place in view when the GM shares). */
  start(first?: Shown): string;
  /** Send the table a place, or turn their screens off. Nothing reaches them until it is sent. Every seat follows: a seat's own send is cleared. */
  show(s: Shown): void;
  /** Send one seat a place, or turn its screens off (Looks 4D seat rows); null puts it back with the table. */
  showSeat(id: string, s: Shown | null): void;
  /** How the campaign's old screens look (tube.ts), for every screen, sealed ones too. */
  setOldScreens(s: import("../../ui-contract/src/index.ts").OldScreens): void;
  setSpeedMarks(on: boolean): void;
  /** The campaign's now for the players' screens, and its date in the campaign's calendar. */
  setClock(yr: number, words?: string, told?: import("../../ui-contract/src/index.ts").TableClock): void;
  /** V10: add a seat with its own audience; a fog-of-war audience's starting view is chronicled at once. */
  addSeat(o: Parameters<typeof addSeat>[1]): Promise<string | null>;
  removeSeat(id: string): void;
  /** The role card (PB7): change a seat's name, layout, names, brand or tabletops; its screens get it at once. */
  updateSeat(id: string, change: SeatChange): void;
  /** The seat plan a reopened campaign kept (its grants are already in the chronicle, so nothing is sent to the kernel). */
  restorePlan(plan: SeatPlan): void;
  /** Quick overrides (V3 gap 25): set a seat's live switches now; they go to its screens at once and are never saved. */
  setLive(id: string, live: Record<string, boolean>): void;
  /** Mark a body (and what orbits it) discovered by an audience, or take it back. */
  discover(audience: Audience, address: string, known: boolean, at_yr: number): Promise<string | null>;
  /** Join links of a seat: one per screen it opens. */
  links(seatId: string): { screen: string | null; href: string }[];
  /** Where held screens' grounds come from (PC5): the campaign's bookmarks, and the postcard sets on the stack. */
  setGrounds(src: { bookmarks: () => readonly Card[]; sets?: () => readonly GroundSet[] }): void;
  /** What each role keeps on its console (CN1), what it is drawn from, and its tags; called again when any of them changes. */
  setConsoles(src: { consoles: Consoles; bookmarks: readonly Card[]; tags: TagsRead | null }): void;
  /** What waits on each console entry for the GM, by the entry's id. */
  readonly waits: Readonly<Record<string, Waiting[]>>;
  /** How each instrument reaches players (PV1, the GM screen documents' `players`): a live one's part or screen goes on every send. */
  setReach(reachOf: (instrument: string) => PlayersReach | undefined): void;
}

function roomId(): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(36).padStart(2, "0")).join("").slice(0, 10);
}

export async function createShare(session: Session, opening: { universe: { id: string; seed: string }; packs: unknown[]; opening_export?: Json; clock_yr: number; views: () => string[]; scope: string; /** What a renamed thing was called before (players-see.ts). */ formerly?: (address: string) => readonly string[] }, hubFor: (room: string, id: string) => Hub = (room, id) => multiHub(id, [broadcastHub(room, id), relayHub(document.baseURI, room, id, { key: gmRoomKey() })])): Promise<Share> {
  const run = roomId();
  const id = await session.kernelIdentity();
  const host = new GmHost(session, null, { run, kernel: id.build, ...(id.epoch !== null ? { epoch: id.epoch } : {}), app: APP_VERSION, universe: opening.universe, packs: opening.packs, ...(opening.opening_export !== undefined ? { opening_export: opening.opening_export } : {}), opening_hash: await session.stateHash(), clock_yr: opening.clock_yr, seats: defaultPlan().seats });
  // A tag's own picture goes to the screens that know the tag (TG16).
  host.pictureOf = async (ref) => (await tagPictures([ref]))[ref]?.src ?? null;
  const hist = new BoardHistory(emptyBoard({ scope: opening.scope }));
  const st = $state({ ...host.state(), room: null as string | null, link: null as string | null, waiting: [] as PlayerRequest[], plan: defaultPlan(), shown: { scope: opening.scope } as Shown, board: hist.board, can_undo: false, can_redo: false, gets: {} as Record<string, string>, fixes: {} as Record<string, SendFix> });
  const root = `u:${opening.universe.id}`;
  const failed = (r: Awaited<ReturnType<Session["send"]>>) => (r.status === "applied" ? null : r.status === "refused" ? r.reason : r.status === "error" ? r.message : "not applied");
  // Consoles (CN1): what each role keeps on its screen. Each entry goes as its role may have it; what it has not been told
  // of waits here for the GM. While the kernel is being asked, a screen keeps the entry it has.
  let desk: Parameters<Share["setConsoles"]>[0] = { consoles: emptyConsoles(), bookmarks: [], tags: null };
  let waits = $state.raw<Record<string, Waiting[]>>({});
  const entries = new Map<string, ConsoleEntry | null>();
  function consolesOut(plan: SeatPlan, dress: (s: Shown) => Shown): (role: string, seat: Seat) => ConsoleEntry[] {
    const src = { bookmarks: desk.bookmarks, tags: desk.tags, look, works, formerly: opening.formerly, dress };
    const live = new Set<string>();
    // One role's console as a seat's screen may have it: its own role's, or that of another it plays (CN2).
    const out: Record<string, ConsoleEntry[]> = {};
    for (const seat of plan.seats) {
      if (seat.sealed) continue;
      const audience = audienceFor(seat.id);
      for (const role of [seat, ...alsoPlays(plan, seat)])
        out[`${seat.id}|${role.id}`] = onConsole(desk.consoles, role.id).flatMap((i) => {
          const k = JSON.stringify([i, audience]);
          live.add(k);
          const r = itemFor(i, audience, src);
          if (r) entries.set(k, r.entry);
          const e = r ? r.entry : entries.get(k);
          return e ? [e] : [];
        });
    }
    for (const k of entries.keys()) if (!live.has(k)) entries.delete(k);
    const next: Record<string, Waiting[]> = {};
    for (const i of desk.consoles.items) {
      const all = audiencesOf(i, plan.seats.map((s) => asPlayed(plan, s))).map((a) => itemFor(i, a, src));
      const list = all.includes(null) ? (waits[i.id] ?? []) : [...new Map(all.flatMap((r) => r!.waiting).map((w) => [w.address, w])).values()];
      if (list.length) next[i.id] = list;
    }
    if (JSON.stringify(next) !== JSON.stringify(waits)) waits = next;
    return (role, seat) => out[`${seat.id}|${role}`] ?? [];
  }
  let logged = host.state().seq;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  host.onChange = (s) => {
    Object.assign(st, s, { waiting: [...host.requests()] });
    // Whatever changed may be what a role knows: a reveal or a hide reaches what it was last sent.
    if (s.seq === logged) return;
    logged = s.seq;
    looks.clear();
    grounds.clear();
    clearTimeout(recheck);
    if (st.link || desk.consoles.items.length) recheck = setTimeout(push, 100);
  };
  let timer: ReturnType<typeof setInterval> | null = null;
  // Holding cards (PB5): the base presentation pack's (served beside the shell by scripts/build-shell.sh; not on the
  // stack, so no state hash changes), then any the stack's packs add or replace. The deck picks words once per hold.
  const presentation = (await fetch(document.baseURI.replace(/[^/]*$/, "") + "packs/base-presentation.json")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)) as PackDoc | null;
  const cards = holdingCardsOn([...(presentation ? [presentation] : []), ...session.stack().base]);
  const deck = new CardDeck(cards);
  // V10 part 2: each sealed seat has its own room, served finished scenes only.
  const sealed = new Map<string, { host: SealedHost; room: string }>();
  let clock = opening.clock_yr;
  function serveSealed() {
    if (!st.room) return;
    for (const seat of st.plan.seats) {
      if (!seat.sealed || sealed.has(seat.id)) continue;
      const room = roomId();
      sealed.set(seat.id, { room, host: new SealedHost(session, host, hubFor(room, "gm"), { seat: asPlayed(st.plan, $state.snapshot(seat) as typeof seat), scope: "scope" in st.shown ? st.shown.scope : opening.scope, app: APP_VERSION, clock_yr: clock, data_views: opening.views() }) });
    }
  }
  // Grounds on held screens (PC5): which postcard each role's held screens show. A campaign postcard goes only to a
  // role that knows the place it looks at; what a role knows is asked of the kernel once and kept until the board
  // changes or the postcards turn. Postcards in turn move on every GROUND_TURN_MS while a held card has a set.
  let reachOf: (instrument: string) => PlayersReach | undefined = () => undefined;
  let groundSrc: { bookmarks: () => readonly Card[]; sets?: () => readonly GroundSet[] } | null = null;
  let turn = 0;
  // What each role knows, read from the kernel as its own screens would be told it, kept until the record changes.
  const looks = new Map<string, PlayerScene | "asking">();
  const audienceFor = (role: string) => {
    const seat = role === "" ? undefined : st.plan.seats.find((x) => x.id === role);
    return seat ? asPlayed(st.plan, seat).audience : "everyone";
  };
  // These reads take a tenth of a second and the table waits on them, so they go ahead of the game master's own sums: in
  // their turn behind a voyage's, the players' header said the ship had arrived 13 s late (30 Dec 2026).
  const first = <T>(f: (s: ViewSession) => Promise<T>): Promise<T> => session.urgently(f);
  function look(audience: string, scope: string): PlayerScene | null {
    const k = `${audience}|${scope}`;
    const had = looks.get(k);
    if (had) return had === "asking" ? null : had;
    looks.set(k, "asking");
    // Answers for a record that has since changed are dropped: it was asked again. A read that fails knows
    // nothing, and the game master's own failing keeps the thing back.
    const at = logged;
    void first((s) => s.scene(scope, { audience }))
      .then((r) => (r.ok ? r.scene : null))
      .catch(() => null)
      .then((scene) => {
        if (at !== logged) return;
        looks.set(k, scene ?? { audience, scope, subjects: audience === "gm" ? [{ address: scope, view: "gm", facts: [], tags: [] }] : [] });
        push();
      });
    return null;
  }
  // The party's ship goes to every role as that role may have it; what is still being asked goes with the push after.
  host.partyAs = (p, audience) => partyFor(p as unknown as PartyShip, audience, look) as unknown as Json | null | undefined;
  // The worked ground each role is told of on a world, kept as long.
  const grounds = new Map<string, Groundwork[] | "asking">();
  function works(audience: string, world: string, at_s?: number): Groundwork[] | null {
    const k = `${audience}|${world}|${at_s ?? ""}`;
    const had = grounds.get(k);
    if (had) return had === "asking" ? null : had;
    grounds.set(k, "asking");
    const at = logged;
    void first(async (s) => s.groundworksOn?.({ world, audience, ...(at_s !== undefined ? { at_s } : {}) }))
      .then((r) => (r?.ok ? r.works : []))
      .catch(() => [])
      .then((list) => {
        if (at !== logged) return;
        grounds.set(k, list);
        push();
      });
    return null;
  }
  function knows(audience: string, scope: string, about: string, ground?: string): boolean | null {
    if (audience === "gm") return true;
    const s = look(audience, scope);
    if (!s) return null;
    if (about !== scope && !s.subjects.some((x) => x.address === about)) return false;
    return ground ? knowsAllPlaced(look, audience, ground) : true;
  }
  // What each line was last really sent, so a send waiting on what its role knows leaves the screen as it is.
  const sent = new Map<string, Shown>();
  function safe(line: string, s: Shown, audience: string): Shown {
    const got = forAudience(s, audience, look, works, opening.formerly);
    if (got) sent.set(line, got);
    return got ?? sent.get(line) ?? { off: true };
  }
  function groundFor(card: HoldCard, role: string) {
    if (!groundSrc) return null;
    const list = groundCandidates(holdGround(card), { campaign: campaignGrounds(groundSrc.bookmarks(), stampFor), sets: groundSrc.sets?.() ?? [] });
    const audience = audienceFor(role);
    return pickGround(list, turn, (scope, about, ground) => knows(audience, scope, about, ground));
  }
  const turning = () => {
    const b = hist.board;
    return [b.all, ...Object.values(b.lines).map((l) => l?.held)].some((c) => c !== undefined && groundTurns(holdGround(c)));
  };
  setInterval(() => {
    if (!turning()) return;
    turn += 1;
    push();
  }, GROUND_TURN_MS);
  // The board goes out as the Shown players' screens already read: the table's, a seat's own when its role has a line
  // of its own, and each known screen's own. Sealed seats get theirs built on this machine (a held one gets nothing).
  function push() {
    const b = hist.board;
    const plan = $state.snapshot(st.plan) as SeatPlan;
    deck.settle(b);
    const raw = boardWire(b, plan.seats.map((x) => x.id), (c) => deck.said(c), groundFor, (role) => audienceFor(role));
    // Each send names the players' part or screen that draws its instrument live (PV1).
    const drawn = (x: Shown) => withReach(x, reachOf);
    const each = (m: Record<string, Shown>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, drawn(v)]));
    const wire = { shown: drawn(raw.shown), roles: each(raw.roles), screens: each(raw.screens) };
    // A seat carries its own when it differs from the table's: its own line, its own dial, or a photograph it may not have.
    const table = JSON.stringify(wire.shown);
    const seats = plan.seats.map(({ shown: _old, ...rest }) => (JSON.stringify(wire.roles[rest.id]) !== table ? { ...rest, shown: wire.roles[rest.id]! } : rest));
    st.plan = { ...plan, seats };
    session.setRoles(plan);
    st.shown = wire.shown;
    st.board = b;
    st.can_undo = hist.canUndo;
    st.can_redo = hist.canRedo;
    const consoles = desk.consoles.items.length ? consolesOut(plan, drawn) : () => [];
    if (!desk.consoles.items.length && Object.keys(waits).length) waits = {};
    if (!st.link) return;
    // What leaves this machine: each line as its role may have it, never a thing only the game master knows of.
    const out = { shown: safe("", wire.shown, "everyone"), roles: {} as Record<string, Shown>, screens: {} as Record<string, Shown> };
    const gets: Record<string, string> = {};
    const fixes: Record<string, SendFix> = {};
    const tell = (dest: string, x: Shown, audience: string) => {
      const g = playersGet(x, audience, look, works, opening.formerly);
      if (!g) return;
      gets[dest] = g;
      const fix = sendFix(x, audience, look);
      if (fix) fixes[dest] = fix;
    };
    tell("everyone", wire.shown, "everyone");
    for (const [id, x] of Object.entries(wire.roles)) {
      out.roles[id] = safe(`role:${id}`, x, audienceFor(id));
      tell(`role:${id}`, x, audienceFor(id));
    }
    for (const [id, x] of Object.entries(wire.screens)) {
      const audience = audienceFor(b.screens[id]?.role ?? "");
      out.screens[id] = safe(`screen:${id}`, x, audience);
      tell(`screen:${id}`, x, audience);
    }
    st.gets = gets;
    st.fixes = fixes;
    const all = JSON.stringify(out.shown);
    const turnOf = (role: string) => `${b.sent?.everyone ?? 0}.${b.sent?.[`role:${role}`] ?? 0}`;
    const told = plan.seats.map((seat): Seat => {
      const { shown: _old, ...rest } = asPlayed(plan, seat);
      const keeps = consoles(seat.id, seat);
      // The other roles it plays (CN2): each as it is sent, and as this screen may have it.
      const parts = alsoPlays(plan, seat).map((p): SeatPart => {
        const kept = consoles(p.id, seat);
        return { id: p.id, label: p.label, turn: turnOf(p.id), shown: safe(`part:${seat.id}:${p.id}`, wire.roles[p.id]!, rest.audience), ...(kept.length ? { console: kept } : {}), ...(p.screens ? { screens: p.screens } : {}), ...(p.kit ? { kit: p.kit } : {}), ...(p.palette ? { palette: p.palette } : {}), ...(p.brand ? { brand: p.brand } : {}) };
      });
      return { ...rest, ...(out.roles[seat.id] && JSON.stringify(out.roles[seat.id]) !== all ? { shown: out.roles[seat.id]! } : {}), ...(keeps.length || parts.length ? { turn: turnOf(seat.id) } : {}), ...(keeps.length ? { console: keeps } : {}), ...(parts.length ? { parts } : {}) };
    });
    host.setState({ shown: out.shown, seats: told, screens: out.screens });
    sealed.forEach((x, id) => void x.host.setShown(out.roles[id] ?? out.shown));
  }
  // Travelogues (TL5): each screen's last word on the one it was sent, by screen id, for the Switchboard's lights.
  const ready = $state<Record<string, { key: string; state: ScreenReady }>>({});
  let plays = 0;
  host.onReady = (r) => (ready[r.screen] = { key: r.key, state: r.state });
  host.onScreen = (h) => {
    hist.board = screenHello(hist.board, h.id, h);
    push();
  };
  // The roles changed. On air they go out with what each is shown, checked as every send is; before that no screen hears.
  const seatsOut = () => (st.link ? push() : host.setState({ seats: ($state.snapshot(st.plan) as SeatPlan).seats.map((s, _, seats) => asPlayed({ seats }, s)) }));
  const act = (f: (b: Board) => Board) => {
    hist.do(f(hist.board));
    push();
  };
  return {
    host,
    cards,
    state: st,
    act,
    /** The travelogue on air that waits for Play, with a light per screen; null when there is none. */
    travel() {
      const w = waitingTravel(hist.board)[0];
      if (!w || !("scope" in w)) return null;
      const screens = Object.entries(hist.board.screens).map(([id, x]) => ({ id, name: x.name || "A screen" }));
      return { title: w.title ?? "Travelogue", lights: readyLights(screens, ready, travelKey(w)) };
    },
    /** Play (design 6.3): every waiting travelogue starts on every screen together. */
    play() {
      plays += 1;
      act((b) => playTravel(b, plays));
    },
    undo() {
      hist.undo();
      push();
    },
    redo() {
      hist.redo();
      push();
    },
    follow(live: Shown) {
      if (!hist.board.driving) return;
      const next = driveTo(hist.board, JSON.parse(JSON.stringify(live)) as Shown);
      if (JSON.stringify(next) === JSON.stringify(hist.board)) return;
      hist.board = next;
      push();
    },
    start(first?: Shown) {
      if (st.link) return st.link;
      if (first) hist.board = emptyBoard(JSON.parse(JSON.stringify(first)) as Shown);
      st.shown = hist.board.lines.everyone!.source;
      const room = roomId();
      host.attach(hubFor(room, "gm"));
      timer ??= setInterval(() => (host.beat(), sealed.forEach((x) => x.host.beat())), 2000);
      addEventListener("pagehide", () => (host.close(), sealed.forEach((x) => x.host.close())));
      // Data-view state: the players' screens may look through the campaign's data views.
      host.setState({ data_views: opening.views() });
      st.room = room;
      st.link = joinLink(document.baseURI, room);
      serveSealed();
      push();
      return st.link;
    },
    show(s: Shown) {
      // The table's line, as before the Switchboard: every role and screen goes back with the table (PB2 turns
      // Everyone into a layer that lifts, with its own controls).
      act((b) => {
        const place = JSON.parse(JSON.stringify(s)) as Shown;
        const { all: _all, ...rest } = b;
        const floor: Board = { ...rest, over: [], lines: { everyone: { source: "off" in place ? (b.lines.everyone?.source ?? place) : place } } };
        return "off" in place ? hold(floor, "everyone", place.card ? { text: place.card } : "blank") : floor;
      });
    },
    showSeat(id: string, s: Shown | null) {
      act((b) => {
        if (!s) return rejoin(b, `role:${id}`);
        const place = JSON.parse(JSON.stringify(s)) as Shown;
        if ("off" in place) return hold(b, `role:${id}`, place.card ? { text: place.card } : "blank");
        return boardSend(release(b, `role:${id}`), `role:${id}`, place);
      });
    },
    setOldScreens(s: import("../../ui-contract/src/index.ts").OldScreens) {
      host.setState({ old_screens: s });
      sealed.forEach((x) => void x.host.refresh(true));
    },
    setSpeedMarks(on: boolean) {
      if (on === host.speedMarks) return;
      host.setState({ speed_marks: on });
      sealed.forEach((x) => void x.host.refresh(true));
    },
    setClock(yr: number, words?: string, told?: import("../../ui-contract/src/index.ts").TableClock) {
      clock = yr;
      host.setState({ clock_yr: yr, ...(words !== undefined ? { clock_words: words } : {}), ...(told ? { clock: told } : {}) });
      sealed.forEach((x) => x.host.setClock(yr));
    },
    async addSeat(o) {
      const next = oneLayoutPerRole(addSeat($state.snapshot(st.plan) as SeatPlan, o));
      const added = next.audiences.filter((a) => !st.plan.audiences.some((b) => b.id === a.id));
      for (const i of startIntents({ ...next, audiences: added }, root, opening.clock_yr)) {
        const bad = failed(await session.send(i));
        if (bad) return bad;
      }
      st.plan = next;
      seatsOut();
      serveSealed();
      return null;
    },
    setLive(id: string, live: Record<string, boolean>) {
      const plan = $state.snapshot(st.plan) as SeatPlan;
      const seats = plan.seats.map((s) => {
        if (s.id !== id) return s;
        const { live: _old, ...rest } = s;
        return Object.keys(live).length ? { ...rest, live: { ...live } } : rest;
      });
      st.plan = { ...plan, seats };
      seatsOut();
    },
    restorePlan(plan: SeatPlan) {
      const bad = checkSeats(plan);
      if (bad.length) return;
      st.plan = structuredClone(plan);
      seatsOut();
      serveSealed();
    },
    updateSeat(id: string, change: SeatChange) {
      const next = updateSeat($state.snapshot(st.plan) as SeatPlan, id, change);
      st.plan = next;
      seatsOut();
    },
    removeSeat(id: string) {
      const next = removeSeat($state.snapshot(st.plan) as SeatPlan, id);
      sealed.get(id)?.host.close();
      sealed.delete(id);
      st.plan = next;
      seatsOut();
    },
    async discover(audience, address, known, at_yr) {
      return failed(await session.send(discoverIntent(audience, address, known, observeOf(session.stack().base)?.setup.campaign.before ?? "long-range", at_yr)));
    },
    setConsoles(src) {
      desk = src;
      push();
    },
    get waits() {
      return waits;
    },
    setReach(f) {
      reachOf = f;
      push();
    },
    setGrounds(src) {
      groundSrc = src;
      push();
    },
    links(seatId: string) {
      const seat = st.plan.seats.find((x) => x.id === seatId);
      if (!st.room || !seat) return [];
      const screens = seat.screens?.length ? seat.screens : [null];
      const own = sealed.get(seat.id);
      return screens.map((screen) => ({ screen, href: own ? sealedLink(document.baseURI, own.room, seat.id, screen ?? undefined) : joinLink(document.baseURI, st.room!, seat.id, screen ?? undefined, host.seatKey(seat.id)) }));
    },
  };
}
