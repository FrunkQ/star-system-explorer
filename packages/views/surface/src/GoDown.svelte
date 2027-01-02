<!--
  Going down into a world with no ground ("From here" FH8, first cut): the standing view afloat at any depth in a
  giant's air, drawn from the kernel's column (weather op, want "from_here"). The sounding line at the right is the
  column to scale in pressure, with each deck at its true top and base and the named levels the kernel found; drag
  the handle, press a level, or step with ▲ ▼, and the eye sinks or climbs through every level between (seen, never
  jumped: FH design 6, Alex 25 Nov). The speed is a readable one and marked as sped up; under reduced motion it is a
  plain step. What floats there is marked on the line at its level (BM4): press it and the eye goes beside it. Exposure: Long exposure (default) or As lit (the screen's white is Earth's noon). Look about by
  dragging the picture.
-->
<script lang="ts">
  import { untrack } from "svelte";
  import { bellyShip, builtModel, createStage, drawGlares, drawHung, nameInk, type NameInk, type SeenLamp, LOOK_DOWN, standOff, insideAirLayer, readFromHere, skyTableWhenRead, drawInside, type InsideLayer, type InsideView, type LevelPicture, type RestStep, type Stage, type StageFrame, levelAt, pressureAt, lightHere, lightWords, deckAround, sunDirection, type FromHere, type OrbitCam, type SkyTable, type BuildRecipe, type BuiltModel } from "../../../renderer/src/index.ts";
  import { dropInk, fallsPast, INSIDE_LOOKS } from "../../../renderer/src/from-here.ts";
  import { AIR_FILM_S, fallingName, heightOn, pictureNow, readPartsFile, say, sayNumber, shipChoices, type PartsPalette, type LineHangs, type ViewSession, stackPalette } from "../../../ui-contract/src/index.ts";
  import { afloatIn, type Afloat } from "./built-here.ts";
  import { heardThere, goingOf, stationOn, type Going } from "./air-going.ts";
  import { AirCast, airPose, drawFalls, inkOf } from "./air-picture.ts";
  import { heldEye, paintHeld, rideEye, RIDE_S, type HeldAir, type HeldSeat, type HeldThing } from "./held-view.ts";
  import { AIR_FOV, heldPose, poseLook, readHeld, sunHeight, type InTheAir } from "./held-read.ts";
  import HeldPanel from "./HeldPanel.svelte";
  import { hearHere } from "../../../sound/src/here.ts";
  import { landerSound } from "../../../sound/src/craft-sound.ts";
  import type { AirSeat, AirWay, Pose, SoundAir } from "../../../ui-contract/src/index.ts";

  // `depth`: the one HUD's Depth element (design 21.5, UF4), the station's pressure, temperature and height from the one
  // bar level over the picture, by its own tick.
  let { session, system, body, label, day, since_present_s, first, sunRadius = 0.001, depth = true, startAt = null, startWay = null, startFrom = null, onseat, flashing = false, picture, tier = "auto", from, onup, onground }: { session: ViewSession; system: string; body: string; label: string; day: number; /** The same moment on the flight logs' axis, for what floats there. */ since_present_s?: number; first?: unknown; sunRadius?: number; depth?: boolean; /** The clock runs, so lamps that flash do; else they burn steady. */ flashing?: boolean; /** The one picture every level is drawn in (UR7); none on a players' screen. */ picture?: LevelPicture; /** The tier asked for ("canvas": the processor draws). */ tier?: string; /** Where the wheel came down to it from, and how the camera there stood (UR7c). */ from?: InTheAir; /** Back up to there, past the top of the air. */ onup?: () => void; /** UR8: something afloat to start beside. */ startAt?: string | null; /** And a way through the air to watch it go (DV1). */ startWay?: AirWay | null; /** And how a card watched it. */ startFrom?: { seat: AirSeat; pose: Pose } | null; /** Told how a held craft is watched, for a card; null when none is. */ onseat?: (at: { pose: Pose; seat: () => AirSeat } | null) => void; /** Back to the ground, on a world that has one. */ onground?: () => void } = $props();

  let fh = $state<FromHere | null>(null);
  let failed = $state<string | null>(null);
  let lat = $state(untrack(() => (from ? Math.max(-80, Math.min(80, Math.round(from.lat_deg))) : 5)));
  let readLat = $state(untrack(() => lat));
  const lon = untrack(() => from?.lon_deg ?? 0);
  let gen = 0;
  $effect(() => {
    const sys = system;
    const b = body;
    const d = day;
    const la = readLat;
    const g = ++gen;
    fh = null;
    failed = null;
    // The column the Surface view read to learn there is no ground (latitude 5°) is used as it is.
    const given = untrack(() => first);
    const ask = given !== undefined && la === 5 && lon === 0 && gen === 1 ? Promise.resolve({ ok: true as const, data: given }) : session.weather({ want: "from_here", system: sys, body: b, day: d, lat: la, lon });
    void ask.then((r) => {
      if (g !== gen) return;
      if (!r.ok) return void (failed = r.message);
      const f = readFromHere(r.data);
      if (!f) return void (failed = "The kernel's column came back incomplete.");
      fh = f;
      // Start just above the top deck, where the view first means something.
      untrack(() => {
        const top = f.named.find((n) => n.id === "deck-top");
        if (station === null) station = from ? f.levels[0]!.p_bar : top ? top.p_bar * 0.6 : 0.3;
      });
    });
  });

  // ── What floats there ─
  let afloat = $state.raw<Afloat[]>([]);
  let palette: PartsPalette | null = null;
  const cast = new AirCast();
  /** The one the eye has gone to, stood off to its south. */
  let beside = $state<string | null>(null);
  $effect(() => {
    const [sys, b, at] = [system, body, since_present_s];
    if (at === undefined) return;
    const st = untrack(() => session.stack());
    const choices = shipChoices([], [...st.base, ...(st.campaign ? [st.campaign] : [])] as unknown as Parameters<typeof shipChoices>[1]);
    let on = true;
    void Promise.all([afloatIn(untrack(() => session), { system: sys, body: b, since_present_s: at, choices, goes: startAt && startWay ? { id: startAt, way: startWay } : null }), readPartsFile()]).then(([list, file]) => {
      if (!on) return;
      cast.palette = palette = file ? stackPalette(file.palette, st.base) : null;
      afloat = list;
      if (untrack(() => startAt) !== went) asked = untrack(() => startAt);
    });
    return () => (on = false);
  });
  /** The one the page asked for has been gone to: reading the list again at a later second leaves the eye where it is. */
  let went: string | null = null;
  /** The one asked for, until the air is read and the eye has gone to it. */
  let asked = $state<string | null>(null);
  /** The view as a card kept it: how deep, where, when and which way. */
  function asKept(from: { seat: AirSeat; pose: Pose }) {
    hour = from.seat.hour_deg;
    ({ yaw, pitch } = poseLook(from.pose));
    exposure = from.pose.exposure.mode === "long" ? "long" : "as-lit";
    if (from.seat.lat_deg !== undefined) readLat = lat = from.seat.lat_deg;
    if (from.seat.bar !== undefined && fh) station = Math.min(Math.max(from.seat.bar, fh.levels[0]!.p_bar), fh.ends_bar);
  }
  $effect(() => {
    if (fh && startAt === body && startFrom && went !== body) untrack(() => ((went = body), asKept(startFrom)));
  });
  $effect(() => {
    const x = asked && fh ? afloat.find((q) => q.id === asked) : undefined;
    if (!x) return;
    untrack(() => {
      asked = null;
      went = x.id;
      if (x.goes) return void (startWay ? watchGo(x) : (goBeside(x), startFrom && asKept(startFrom)));
      station = Math.min(Math.max(x.p_bar, fh!.levels[0]!.p_bar), fh!.ends_bar);
      goBeside(x);
      if (startFrom && !x.held) asKept(startFrom);
    });
  });
  const besideOne = $derived(afloat.find((x) => x.id === beside) ?? null);

  // ── One on its way down into this air, or up out of it (DV1) ─
  // Beside it the eye goes with it, at the page's own clock; `watchGo` shows the whole way as a film, sped up.
  let film = $state.raw<(Going & { began: number }) | null>(null);
  let filmU = $state(0);
  const goes = $derived(film?.x.id === beside ? film!.way : (besideOne?.goes ?? null));
  const goneS = $derived(film ? film.film.at(filmU) : (goes?.gone_s ?? 0));
  function watchGo(x: Afloat) {
    const g = fh && goingOf(x, fh);
    if (!g) return;
    goBeside(x);
    [flying, target] = [false, null];
    filmU = 0;
    film = { ...g, began: pictureNow() };
  }
  // With no film running, the eye keeps level with it as the clock moves it.
  $effect(() => {
    const [w, t, f] = [goes, goneS, fh];
    if (w && f) untrack(() => (station = stationOn(f, w, t).p_bar));
  });
  function filmStep(now: number) {
    if (!film) return;
    filmU = reduced ? 1 : Math.min(1, (now - film.began) / 1000 / AIR_FILM_S);
    station = stationOn(fh!, film.way, film.film.at(filmU)).p_bar;
  }
  const filming = $derived(!!film && filmU < 1);
  /** Times faster than it flies, to two figures at most. */
  const times = $derived(film && filming ? film.film.rate(filmU) : 1);

  function goBeside(x: Afloat) {
    beside = x.id;
    film = null;
    seat = "beside";
    turnedTo = null;
    yaw = 0;
    pitch = 0.06 - LOOK_DOWN;
    // A low star: it lights one side, and the clouds under it stand out.
    hour = x.held ? -40 : -60;
    lat = Math.max(-80, Math.min(80, Math.round(x.lat_deg)));
    readLat = lat;
    if (x.goes) (pitch = -LOOK_DOWN), (station = stationOn(fh!, x.goes, x.goes.gone_s).p_bar);
    else flyTo(x.p_bar);
  }

  // ── The station and the flown descent ─────────────────────────────────────────────────────
  let station = $state<number | null>(null);
  let target = $state<number | null>(null);
  let flying = $state(false);
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Sped up: about a second and a half for every tenfold change of pressure. */
  const DECADE_S = 1.5;
  let lastT = 0;
  function flyTo(p: number) {
    if (!fh) return;
    const lo = fh.levels[0]!.p_bar;
    const q = Math.min(Math.max(p, lo), fh.ends_bar);
    if (reduced || station === null) {
      station = q;
      return;
    }
    target = q;
    if (!flying) {
      flying = true;
      lastT = pictureNow();
    }
  }
  /** The flown descent, a frame's worth: the stage runs frames on while it flies (`animate`). */
  function step(now: number) {
    if (station === null || target === null) return void (flying = false);
    const dt = Math.min(0.1, (now - lastT) / 1000);
    lastT = now;
    const ls = Math.log10(station);
    const lt = Math.log10(target);
    const move = dt / DECADE_S;
    const next = Math.abs(lt - ls) <= move ? lt : ls + Math.sign(lt - ls) * move;
    station = 10 ** next;
    if (next === lt) {
      flying = false;
      target = null;
    }
  }

  const named = $derived(fh ? fh.named.filter((n) => n.id !== "top") : []);
  function stepLevel(dir: 1 | -1) {
    if (!fh || station === null) return;
    const here = target ?? station;
    const stops = named.map((n) => n.p_bar).filter((p) => p <= fh!.ends_bar);
    const next = dir > 0 ? stops.find((p) => p > here * 1.001) : [...stops].reverse().find((p) => p < here * 0.999);
    if (next !== undefined) flyTo(next);
  }

  /**
   * The wheel goes on down, a step a fixed share of the air's weight overhead, and up again; past the top of the air, back to
   * where it came down from. Where it has nothing left to do, and beside a craft held there, it is the page's.
   */
  function wheel(e: WheelEvent) {
    if (!fh || station === null || held || filming || e.ctrlKey || !e.deltaY) return;
    const at = target ?? station;
    const top = fh.levels[0]!.p_bar;
    const up = e.deltaY > 0;
    if (up ? at <= top * 1.001 && !onup : at >= fh.ends_bar * 0.999) return;
    e.preventDefault();
    if (up && at <= top * 1.001) return void (station <= top * 1.01 && onup!());
    flyTo(at * Math.exp(Math.max(-1, Math.min(1, -e.deltaY / 400))));
  }
  $effect(() => {
    const el = viewEl;
    el?.addEventListener("wheel", wheel, { passive: false });
    return () => el?.removeEventListener("wheel", wheel);
  });

  // ── Sun, exposure, looking about ──────────────────────────────────────────────────────────
  /** Hour angle of the star, degrees (0 local noon). */
  let hour = $state(untrack(() => Math.round(from?.hour_deg ?? -30)));
  let exposure = $state<"long" | "as-lit">("long");
  let yaw = $state(untrack(() => ((from?.heading_deg ?? 0) * Math.PI) / 180));
  let pitch = $state(untrack(() => (from ? Math.max(-1.4, ((from.pitch_deg ?? 0) * Math.PI) / 180) : 0.25)));
  const sun = $derived(sunDirection(readLat, hour, 0));
  const mu0 = $derived(Math.max(0, sun[2]));

  // ── A craft held there on her engines, with a line let down (HL1) ─
  let seat = $state<HeldSeat>("beside");
  const held = $derived(besideOne?.held ? besideOne : null);
  let hangs = $state.raw<LineHangs | null>(null);
  let hangsWhy = $state<string | null>(null);
  let things = $state.raw<HeldThing | null>(null);
  let heldGen = 0;
  const high = $derived(sunHeight(sun));
  $effect(() => {
    const [x, h] = [held, high];
    const g = ++heldGen;
    if (!x) return void ((hangs = null), (things = null), (hangsWhy = null));
    // The slider sweeps through heights: the one it rests on is asked for.
    const wait = setTimeout(async () => {
      const r = await readHeld(session, body, x, h, palette);
      if (g !== heldGen) return;
      if (typeof r === "string") return void ((hangsWhy = r), (hangs = null), (things = null));
      hangsWhy = null;
      hangs = r.hangs;
      things = r.thing;
    }, hangs ? 250 : 0);
    return () => clearTimeout(wait);
  });
  // A ride down the line, from beside her to beside its end (HL1): the clock second it began, and how far it has come.
  let rode = $state<number | null>(null);
  let along = $state<number | null>(null);
  function ride() {
    if (!held || !things) return;
    if (reduced) return sit("end");
    sit("beside");
    [flying, target, station] = [false, null, held.p_bar];
    rode = clockS();
    along = 0;
  }
  /** The line as it lies now, told a few times a second to the chart of it. */
  let lies = $state.raw<[number, number, number][] | null>(null);
  let toldAt = 0;
  function sit(to: HeldSeat) {
    [rode, along] = [null, null];
    seat = to;
    if (!held) return;
    if (things) ({ yaw, pitch } = heldEye(things, to));
    flyTo(to === "end" ? held.held!.end_bar : held.p_bar);
  }
  // Once she is worked out the eye turns to her.
  let turnedTo: string | null = null;
  $effect(() => {
    if (!things || !held || turnedTo === held.id) return;
    turnedTo = held.id;
    untrack(() => {
      const from = held?.id === startAt ? startFrom : null;
      if (from) (sit(from.seat.seat), (hour = from.seat.hour_deg), ({ yaw, pitch } = poseLook(from.pose)), (exposure = from.pose.exposure.mode === "long" ? "long" : "as-lit"));
      else ({ yaw, pitch } = heldEye(things!, seat));
    });
  });
  /** Anywhere in the air, beside something there or with nothing by, as a card keeps it. A film is of a way not flown yet, or of no one moment, so it has none. */
  const plainSeat = $derived.by((): { pose: Pose; seat: () => AirSeat } | null => {
    if (!fh || station === null || flying || film) return null;
    const [f, x, p, la, hr] = [fh, besideOne, station, readLat, hour];
    const hung = x ? cast.beside(f, x, afloat, p, goneS)[0] : undefined;
    if (x && !hung) return null;
    return { pose: airPose(x ? x.id : body, hung ? hung.at : null, yaw, pitch, exposure === "long", AIR_FOV), seat: () => ({ seat: "beside", hour_deg: hr, t_s: clockS(), ...(x?.goes ? {} : { bar: p }), lat_deg: la }) };
  });
  // Told to the page, so a card taken here keeps it.
  $effect(() => {
    const [x, t] = [held, things];
    const at = x && t && !flying && rode === null ? { pose: heldPose(x.id, t, seat, yaw, pitch, exposure === "long"), seat: () => ({ seat, hour_deg: hour, t_s: shaking ? clockS() % t.motion.loop_s : 0 }) } : x ? null : plainSeat;
    untrack(() => onseat?.(at));
  });
  $effect(() => () => onseat?.(null));
  const shaking = $derived(!!things && !reduced && !!hangs?.run);
  const clockS = (): number => ((began ||= performance.now()), (performance.now() - began) / 1000);
  // What it sounds like aboard her: the thin air going by, and her hull as the jolts load it.
  let groundAir = $state.raw<SoundAir | null>(null);
  /** One flying there on its engines, with no line: on its way, or staying at its depth. A film of it is sped up, so it is not heard. */
  const flies = $derived(besideOne?.lander && !film && (besideOne.goes || besideOne.stays) ? besideOne : null);
  $effect(() => {
    const [air, x, f] = [groundAir, flies, fh];
    if (!air || !x || !f) return;
    const l = x.lander!;
    const [w, began_s] = [x.goes, clockS()];
    const deep = w ? Math.min(pressureAt(f, Math.min(...w.path.map((p) => p[2]))), f.ends_bar) : x.p_bar;
    hearHere({
      key: `${x.id}/flies`,
      air,
      falls: null,
      lightning: null,
      craft: landerSound(l as Parameters<typeof landerSound>[0], Math.sqrt(l.area_m2)),
      plants: null,
      now: () => {
        const time_s = clockS();
        // Between two readings of the page's clock it goes on as it was going.
        const t = w ? w.gone_s + (flashing ? time_s - began_s : 0) : 0;
        const z = w ? heightOn(w.path, t) : x.z_m;
        const p_bar = Math.min(pressureAt(f, z), f.ends_bar);
        const v_m_s = w && flashing ? Math.abs(heightOn(w.path, t + 1) - z) : 0;
        const h = heardThere({ fh: f, p_bar, ground_kg_m3: air.density_kg_m3, lander: l, strain: w ? ((w.strain ?? 0) * p_bar) / deep : x.stays!.strain });
        const at = [0, 0, 0] as const;
        return { time_s, wind_m_s: 0, under_cloud: false, rate: 1, flight: { t_s: time_s, at, ear: at, heard: "aboard", burn: [h.burn], mass_kg: l.mass_kg, speed_m_s: v_m_s, thinner: h.thinner, ear_thinner: h.thinner, g: 1, load: h.load } };
      },
    });
    return () => hearHere(null);
  });
  $effect(() => {
    const x = held ?? flies;
    groundAir = null;
    if (!x) return;
    let on = true;
    void session.weather({ want: "sound", system, body, lat: x.lat_deg, lon: 0, day }).then((r) => on && (groundAir = r.ok ? ((r.data as { air?: SoundAir }).air ?? null) : null));
    return () => (on = false);
  });
  $effect(() => {
    const [air, x, h, t] = [groundAir, held, hangs, things];
    if (!air || !x || !h || !t) return;
    const moves = shaking;
    hearHere({
      key: `${x.id}/held`,
      air,
      falls: null,
      lightning: null,
      craft: landerSound({ name: x.name, mass_kg: h.ship.mass_t * 1000, area_m2: (Math.PI / 4) * x.held!.hull.width_m ** 2 }, x.held!.hull.width_m),
      plants: null,
      now: () => {
        const time_s = clockS();
        const thinner = air.density_kg_m3 > 0 ? h.ship.density_kg_m3 / air.density_kg_m3 : 0;
        const at = [0, 0, 0] as const;
        return { time_s, wind_m_s: 0, under_cloud: false, rate: 1, flight: { t_s: time_s, at, ear: at, heard: "aboard", burn: [], mass_kg: h.ship.mass_t * 1000, speed_m_s: h.ship.speed_m_s, thinner, ear_thinner: thinner, g: 1, load: h.ship.hull_load * (moves ? t.motion.at(time_s).bears : 1) } };
      },
    });
    return () => hearHere(null);
  });
  /** How high she is, m: the chart of the line is laid out from there. */
  const overAll = $derived(fh && held ? levelAt(fh, held.p_bar).z_m : 0);
  let heldAir: HeldAir | null = null;
  let heldLayer: HTMLCanvasElement | null = null;
  let began = 0;

  // ── Drawing ───────────────────────────────────────────────────────────────────────────────
  // The air is drawn by the card, in the one picture every level shares where there is one (UR7c), and what floats, falls
  // and flashes goes over it on a clear canvas of its own (`canvas`). With no card the processor marches the same air at
  // 640 by 360 (320 by 180 while flying, so the flight keeps pace) on that canvas itself.
  let canvas = $state<HTMLCanvasElement | undefined>();
  let airCanvas = $state<HTMLCanvasElement | undefined>();
  const shares = untrack(() => !!picture && tier !== "canvas");
  let air: InsideLayer | null = null;
  /** The card draws clouds with depth in it (inside-layer.ts). */
  let deep = false;
  /** The card draws the air. */
  let onCard = false;
  /** The view the card is to draw the air for: the head leans with the hull it is on. */
  let airView: InsideView | null = null;
  let viewEl = $state<HTMLDivElement | undefined>();
  let table: SkyTable | null = null;
  let stage = $state.raw<Stage | null>(null);
  // Its lamps go over the picture kept from the last time it was painted, so a flash costs no march.
  let still: ImageData | null = null;
  let lampsSeen: SeenLamp[] = [];
  let lampsOnly = false;
  let beat: ReturnType<typeof setTimeout> | undefined;
  /** What falls past the eye, and its colour: drawn over the kept picture like the lamps, so it moves without a march. */
  const past = $derived(fh && station !== null ? fallsPast(fh, station) : null);
  const ink = $derived(past && fh && station !== null ? inkOf(dropInk(fh, station, mu0, exposure)) : "");
  const falling = $derived(!!past && !reduced && !held);
  function strokes(g: CanvasRenderingContext2D, w: number, h: number) {
    if (!past) return;
    drawFalls(g, past, ink, { yaw, pitch, fov: FOV }, reduced ? 0 : clockS(), w, h);
  }
  function flash(g: CanvasRenderingContext2D, h: number) {
    // While something falls the kept picture serves every frame, until something else changes.
    lampsOnly = falling;
    g.putImageData(still!, 0, 0);
    strokes(g, still!.width, h);
    const left_s = drawGlares(g, lampsSeen, h, flashing && !reduced ? pictureNow() / 1000 : null);
    clearTimeout(beat);
    if (Number.isFinite(left_s) && !flying) beat = setTimeout(() => ((lampsOnly = true), stage?.invalidate()), 1000 * left_s + 5);
  }
  $effect(() => () => clearTimeout(beat));
  /** How many points across what goes over the air is drawn with: what floats is drawn by the processor. */
  const across = (own: number) => (flying && !onCard ? 320 : filming ? (onCard ? 960 : 480) : besideOne && !turning ? (shaking ? 960 : 1280) : onCard ? own : 640);
  /** A frame by the card: the air, and over it whatever there is. False: not drawn yet. */
  function drawAir(f: StageFrame, rest: RestStep | null): boolean | "part" {
    if (!air || !canvas || !fh || station === null) return false;
    onCard = true;
    const w = across(f.width);
    const h = Math.round((w * f.css_h) / Math.max(1, f.css_w));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    [canvas.style.width, canvas.style.height] = [`${f.css_w}px`, `${f.css_h}px`];
    airView = null;
    paint(canvas.getContext("2d")!, { now: f.now, width: w, height: h });
    if (!table || !airView) return false;
    const so = air.draw(fh, table, airView, f.width, f.height, rest === null);
    deep = so.deep;
    canvas.dataset.insideAir = so.deep ? "deep" : "flat";
    // The picture the wheel came down from stands over this one until now.
    if (picture?.held === "ground") picture.reached();
    return so.late ? "part" : true;
  }
  /** A frame by the processor: as many points as it keeps pace with, spread over the page's own. */
  let few: HTMLCanvasElement | null = null;
  function drawPlain(g: CanvasRenderingContext2D, f: StageFrame) {
    // What the card's frames left over the air, if it has just gone.
    if (onCard && canvas && canvas !== g.canvas) canvas.width = canvas.width;
    onCard = deep = false;
    const w = across(f.width);
    const h = Math.round((w * f.height) / Math.max(1, f.width));
    few ??= document.createElement("canvas");
    if (few.width !== w) few.width = w;
    if (few.height !== h) few.height = h;
    paint(few.getContext("2d")!, { now: f.now, width: w, height: h });
    g.drawImage(few, 0, 0, f.width, f.height);
    if (fh && station !== null && picture?.held === "ground") picture.reached();
  }
  function paint(g: CanvasRenderingContext2D, f: Pick<StageFrame, "now" | "width" | "height">) {
    if (flying) step(f.now);
    if (filming) filmStep(f.now);
    if (!fh || station === null) return;
    if (!table || table.p_bar !== station || table.mu0 !== mu0) table = skyTableWhenRead(fh, station, mu0);
    const view: InsideView = { yaw, pitch, fov: FOV, sun, sun_radius: sunRadius, exposure };
    airView = view;
    if (lampsOnly && still?.width === f.width && still.height === f.height && !flying) return void flash(g, f.height);
    if (things && held && !flying) {
      const t = shaking ? clockS() : null;
      const now = things.motion.at(t);
      if (Math.abs(performance.now() - toldAt) > 90 || t === null) [toldAt, lies] = [performance.now(), now.line];
      let riding: [number, number, number] | undefined;
      let look = { yaw, pitch };
      if (rode !== null) {
        const u = (clockS() - rode) / RIDE_S;
        if (u >= 1) return void sit("end");
        const r = rideEye(things, now, u);
        [riding, look, along] = [r.eye, r, r.along];
        // The air at the eye's own height, coming to the end's own level at the last.
        const z = levelAt(fh, held.p_bar).z_m + r.eye[2];
        const k = Math.max(0, (u - 0.75) / 0.25);
        station = Math.min(fh.ends_bar, pressureAt(fh, z) * (1 - k) + held.held!.end_bar * k);
        table = skyTableWhenRead(fh, station, mu0);
      }
      const drawn = paintHeld(g, { fh, table, mu0, view: { yaw: look.yaw, pitch: look.pitch, fov: FOV, sun, sun_radius: sunRadius, exposure, ...(riding ? { at: [riding[0], riding[1]] as const } : {}) }, station, x: things, seat, now, riding, t_s: t ?? 0, air: heldAir, layer: (heldLayer ??= document.createElement("canvas")), clear: onCard }, f.width, f.height);
      [heldAir, airView] = [drawn.air, drawn.seen];
      canvas!.dataset.afloatPixels = String(drawn.pixels);
      canvas!.dataset.heldRock = String(Math.round((now.lean * 180e3) / Math.PI) / 1e3);
      still = null;
      lampsSeen = [];
      return;
    }
    const img = g.createImageData(f.width, f.height);
    if (!onCard) drawInside(fh, table, view, f.width, f.height, img.data);
    const hung = besideOne && !besideOne.held ? cast.beside(fh, goes ? { ...besideOne, goes } : besideOne, afloat, station, goneS) : [];
    if (hung.length) {
      const drawn = drawHung(fh, station, mu0, view, hung, f.width, f.height, img.data);
      canvas!.dataset.afloatPixels = String(drawn.pixels);
      canvas!.dataset.afloatLamps = String(drawn.lamps.length);
      lampsSeen = drawn.lamps;
    } else {
      delete canvas!.dataset.afloatPixels;
      lampsSeen = [];
    }
    still = img;
    flash(g, f.height);
  }
  $effect(() => {
    if (!canvas || !viewEl || (!shares && !airCanvas)) return;
    const seat = shares ? picture!.sit(viewEl, { level: "ground", frame: () => null, arrive: () => undefined }) : null;
    const s = createStage({
      host: viewEl,
      ...(seat ? { shared: seat } : { canvas: airCanvas!, canvas2d: canvas }),
      layer: {},
      backend: tier === "canvas" ? "canvas2d" : "auto",
      pixelRatio: "rest",
      drawLayer: drawAir,
      // At rest the deep clouds are the mean of a few looks, and as sharp as the screen: one look more, as the first at a
      // new size is a moving one.
      sharpens: () => deep,
      rest: INSIDE_LOOKS + 1,
      animate: () => flying || filming || shaking || rode !== null || falling,
      paintPlain: drawPlain,
      // The one camera controller on the canvas: looking about from where the line hangs is the controller's look
      // around (the picture follows the hand, the field across the height), its arrows too; the wheel is the
      // depth's (`wheel`). The depth is the line's, not the camera's, so the port reports no pose yet and says why.
      camera: {
        target: canvas,
        get: camNow,
        set: camTake,
        limits: () => ({ pitch: 1.45, near: 1, far: 1 }),
        fovY: () => FOV,
        wheel: false,
        toPose: () => null,
        fromPose: () => "the way down is placed by its depth on the line, not by a pose yet",
      },
    });
    stage = s;
    void s.setLayer((d) => insideAirLayer(d, () => stage === s && s.invalidate())).then((a) => {
      if (stage !== s) return;
      air = a;
      s.invalidate();
    });
    return () => {
      s.dispose();
      stage = null;
      air = null;
      onCard = deep = false;
    };
  });
  $effect(() => {
    void [fh, station, mu0, exposure, sun, flying, filming, goneS, besideOne, turning, flashing, things, seat];
    lampsOnly = false;
    untrack(() => stage)?.invalidate();
  });
  /** The view is being turned: drawn coarser until it rests. */
  let turning = $state(false);
  $effect(() => {
    void [yaw, pitch];
    lampsOnly = false;
    untrack(() => stage)?.moved();
    turning = true;
    const rest = setTimeout(() => (turning = false), 250);
    return () => clearTimeout(rest);
  });
  // The look about as the one controller sees it (renderer stage/control.ts): the eye held where the line hangs, the
  // head turned (its yaw the other way round from this view's, which turns clockwise), the march's field.
  const FOV = AIR_FOV;
  const camNow = (): OrbitCam => ({ yaw: 0, pitch: 0, dist: 1, pan: [0, 0], held: { eye: [0, 0, 0], head: { yaw: -yaw, pitch } }, fov: FOV });
  function camTake(o: OrbitCam) {
    if (!o.held) return;
    yaw = -o.held.head.yaw;
    pitch = Math.max(-1.45, Math.min(1.45, o.held.head.pitch));
  }

  // ── The sounding line ─────────────────────────────────────────────────────────────────────
  const LINE_H = 360;
  const yOf = (p: number) => {
    if (!fh) return 0;
    const lo = Math.log10(fh.levels[0]!.p_bar);
    const hi = Math.log10(fh.levels[fh.levels.length - 1]!.p_bar);
    return 8 + ((Math.log10(p) - lo) / (hi - lo)) * (LINE_H - 16);
  };
  /** Where each named level's words go: at its tick, pushed apart so no two overlap (a deck's top and base are close). */
  const LABEL_GAP = 11;
  const labelY = $derived.by(() => {
    const ys = named.map((n) => yOf(n.p_bar));
    for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i]!, ys[i - 1]! + LABEL_GAP);
    const last = LINE_H - 4;
    if (ys.length && ys[ys.length - 1]! > last) {
      ys[ys.length - 1] = last;
      for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i]!, ys[i + 1]! - LABEL_GAP);
    }
    return ys;
  });
  const pOf = (y: number) => {
    if (!fh) return 1;
    const lo = Math.log10(fh.levels[0]!.p_bar);
    const hi = Math.log10(fh.levels[fh.levels.length - 1]!.p_bar);
    return 10 ** (lo + ((y - 8) / (LINE_H - 16)) * (hi - lo));
  };
  let lineDrag = false;
  function lineAt(e: PointerEvent, svg: SVGSVGElement) {
    const r = svg.getBoundingClientRect();
    const y = ((e.clientY - r.top) / r.height) * LINE_H;
    // Dragging moves the eye through every level between, at the speed of the drag.
    if (fh) station = Math.min(Math.max(pOf(y), fh.levels[0]!.p_bar), fh.ends_bar);
  }

  const floats = $derived(afloat.filter((x) => !x.goes));

  // ── Words ─────────────────────────────────────────────────────────────────────────────────
  const here = $derived(fh && station !== null ? levelAt(fh, station) : null);
  const inDeck = $derived(fh && station !== null ? deckAround(fh, station) : null);
  const light = $derived(fh && station !== null ? lightHere(fh, station, mu0) : 0);
  const fmtP = (p: number) => sayNumber(p, 3);
  const fmtZ = (z: number) => say(z, "length", { class: "planet", what: "height" }).text;
  const fmtT = (t: number) => `${say(t, "temperature", { class: "planet" }, { reading: "kelvin" }).text} (${say(t, "temperature", { class: "planet" }, { reading: "celsius" }).text})`;
  const overGround = $derived(!!fh?.named.some((n) => n.id === "ground"));
  const beyondMeasured = $derived(fh && station !== null && fh.stretched_bar !== null && station > fh.stretched_bar);
</script>

<div class="godown" data-godown data-station={station ?? ""} data-exposure={exposure} data-flying={flying || undefined} data-riding={rode !== null || undefined}>
  {#if failed}
    <p class="quiet" data-godown-failed>{failed}</p>
  {:else if !fh || station === null}
    <p class="quiet">Reading the air of {label} from top to bottom…</p>
  {:else}
    <div class="stage">
      <div class="view" bind:this={viewEl}>
        {#if !shares}<canvas class="air" bind:this={airCanvas} aria-hidden="true"></canvas>{/if}
        <canvas bind:this={canvas} class="over" aria-label="The view from {fmtP(station)} bar inside {label}; drag to look about" data-godown-canvas></canvas>
        <div class="hud">
          {#if depth}<p data-godown-depth><strong>{fmtP(station)} bar</strong> · {here ? fmtT(here.t_k) : ""} · {here ? fmtZ(here.z_m) : ""} {overGround ? "above the ground" : "from the 1 bar level"}</p>{/if}
          <p data-godown-light>{mu0 > 0 ? lightWords(light) : "Night: only the air's own glow"}{inDeck ? ` · inside the ${inDeck.condensate.replace(/ cloud$/, "")} cloud` : ""}</p>
          {#if past}<p data-godown-falls>{fallingName(past.kind, past.of)}, from about {sayNumber(past.deck.falls!.share * 100, 1)}% of the cloud above{past.deck.falls!.way.dries_m !== undefined ? `; all dried up ${fmtZ(past.deck.base_z_m - past.deck.falls!.way.dries_m)} below it` : ""}</p>{/if}
          {#if flying}<p class="sped" data-godown-sped>{target !== null && station !== null && target < station ? "Rising" : "Sinking"}, sped up</p>{/if}
          {#if goes && besideOne}<p data-godown-goes={goes.way}>{besideOne.name} {filming || !film ? (goes.way === "down" ? "going down" : "climbing out") : "is there"}{filming && times > 1 ? ` · ×${sayNumber(times, 2)}` : ""}</p>{/if}
          {#if besideOne?.stays}<p data-godown-stays>{besideOne.name} holds itself up on its engines{besideOne.stays.strain > 1 ? `. Its hull creaks: ${sayNumber(besideOne.stays.strain, 2)} times what its makers say it stands` : ""}</p>{/if}
          {#if beyondMeasured}<p class="mark" title={fh.stretched_why.join("; ")} data-godown-stretched>Below measured data</p>{/if}
        </div>
      </div>
      <div class="line">
        <button type="button" onclick={() => stepLevel(-1)} aria-label="Up to the level above" data-godown-up>▲</button>
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <svg viewBox="0 0 180 {LINE_H}" role="slider" tabindex="0" aria-label="Depth" aria-valuemin={fh.levels[0]!.p_bar} aria-valuemax={fh.ends_bar} aria-valuenow={station}
          onpointerdown={(e) => { lineDrag = true; (e.currentTarget as Element).setPointerCapture(e.pointerId); lineAt(e, e.currentTarget as SVGSVGElement); }}
          onpointermove={(e) => lineDrag && lineAt(e, e.currentTarget as SVGSVGElement)}
          onpointerup={() => (lineDrag = false)}
          onkeydown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); stepLevel(1); } if (e.key === "ArrowUp") { e.preventDefault(); stepLevel(-1); } }}
          data-sounding-line>
          <defs>
            <pattern id="deck-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" class="hatch" /></pattern>
          </defs>
          <line x1="20" x2="20" y1={yOf(fh.levels[0]!.p_bar)} y2={yOf(fh.ends_bar)} class="axis" />
          {#each fh.decks.filter((d) => !d.haze) as d (d.condensate + d.top_bar)}
            <rect x="10" width="20" y={yOf(d.top_bar)} height={Math.max(2, yOf(d.base_bar) - yOf(d.top_bar))} fill="url(#deck-hatch)" class="deck"><title>{d.condensate} cloud, {fmtP(d.top_bar)} to {fmtP(d.base_bar)} bar</title></rect>
          {/each}
          {#each named as n, i (n.id + n.p_bar)}
            <g class="tick" class:end={n.id === "checked-ends" || n.id === "ground"} role="button" tabindex="-1" onpointerdown={(e) => e.stopPropagation()} onclick={() => flyTo(n.p_bar)} onkeydown={() => {}} data-level={n.id}>
              <line x1="14" x2="26" y1={yOf(n.p_bar)} y2={yOf(n.p_bar)} />
              <polyline points="26,{yOf(n.p_bar)} 30,{labelY[i]} 31,{labelY[i]}" class="leader" />
              <text x="32" y={(labelY[i] ?? 0) + 3}>{n.label}</text>
              <title>{n.why}</title>
            </g>
          {/each}
          {#each floats as x (x.id)}
            <g class="tick afloat" class:on={x.id === beside} role="button" tabindex="-1" aria-label="Go beside {x.name}" onpointerdown={(e) => e.stopPropagation()} onclick={() => goBeside(x)} onkeydown={() => {}} data-afloat={x.id}>
              <path d="M8 {yOf(x.p_bar) - 5} a4 4 0 1 1 0.01 0 M8 {yOf(x.p_bar) - 5} v5" />
              <title>{x.name}, {x.stays ? "on its engines" : "afloat"} at {fmtP(x.p_bar)} bar: press to go beside it</title>
            </g>
          {/each}
          <circle cx="20" cy={yOf(station)} r="6" class="handle" data-handle />
        </svg>
        <button type="button" onclick={() => stepLevel(1)} aria-label="Down to the level below" data-godown-down>▼</button>
      </div>
    </div>
    <div class="controls">
      {#if onground}<button type="button" onclick={onground} data-godown-ground>‹ The ground</button>{/if}
      <span class="seg" role="group" aria-label="Exposure">
        <button type="button" aria-pressed={exposure === "long"} onclick={() => (exposure = "long")} data-exposure-stop="long">Long exposure</button>
        <button type="button" aria-pressed={exposure === "as-lit"} onclick={() => (exposure = "as-lit")} data-exposure-stop="as-lit">As lit</button>
      </span>
      <label>Time of day <input type="range" min="-180" max="180" step="5" bind:value={hour} data-godown-hour /> {Math.abs(hour) < 3 ? "noon" : `${sayNumber(Math.abs(hour) / 15, 2)} h ${hour < 0 ? "before" : "after"} noon`}</label>
      <label>Latitude <input type="range" min="-80" max="80" step="5" bind:value={lat} onchange={() => (readLat = lat)} data-godown-lat /> {lat}°</label>
    </div>
    {#if held}<HeldPanel name={held.name} {hangs} why={hangsWhy} {seat} sit={sit} ride={ride} riding={rode !== null} {along} {lies} decks={fh.decks.map((d) => ({ name: d.condensate, from_m: d.top_z_m - overAll, to_m: d.base_z_m - overAll }))} />{/if}
    <p class="quiet ends">{fh.ends_why}.</p>
    {#each afloat.filter((x) => x.goes) as x (x.id)}
      <p class="floats" data-godown-going={x.id}>{x.name} is {x.goes!.way === "down" ? "on its way down" : "on its way up"}: <button type="button" class="link" onclick={() => watchGo(x)} data-godown-watch>{film?.x.id === x.id && !filming ? "watch it again" : "watch it go"}</button>{#if !startWay}, or <button type="button" class="link" onclick={() => goBeside(x)} data-godown-ride>go beside it now</button>{/if}.</p>
    {/each}
    {#if floats.length}
      <p class="quiet floats" data-godown-afloat>In the air here: {#each floats as x, i (x.id)}{i ? ", " : ""}<button type="button" class="link" aria-pressed={x.id === beside} onclick={() => goBeside(x)}>{x.name}</button> at {fmtP(x.p_bar)} bar{/each}.</p>
    {/if}
    {#if fh.said.length}
      <details class="said"><summary>What the kernel stood in for</summary><ul>{#each fh.said as s}<li>{s}</li>{/each}</ul></details>
    {/if}
  {/if}
</div>

<style>
  .godown {
    display: grid;
    gap: var(--sse-space-2, 8px);
  }
  .stage {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 170px;
    gap: var(--sse-space-2, 8px);
    align-items: start;
  }
  @media (max-width: 640px) {
    .stage {
      grid-template-columns: minmax(0, 1fr) 120px;
    }
  }
  .view {
    position: relative;
    line-height: 0;
    width: 100%;
    aspect-ratio: 16 / 9;
  }
  .view canvas {
    display: block;
    cursor: grab;
    touch-action: none;
  }
  .view {
    background: var(--sse-ink);
  }
  .view canvas.over,
  .view canvas.air {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .hud {
    position: absolute;
    left: 8px;
    top: 8px;
    line-height: 1.3;
    color: var(--sse-ink);
    background: color-mix(in srgb, var(--sse-ground) 70%, transparent);
    padding: 4px 8px;
    font-size: 0.85rem;
    pointer-events: none;
  }
  .hud p {
    margin: 0 0 2px;
  }
  .sped,
  .mark {
    font-style: italic;
    opacity: 0.85;
  }
  .line {
    display: grid;
    gap: 4px;
    justify-items: stretch;
  }
  .line svg {
    width: 100%;
    height: auto;
    touch-action: none;
    cursor: ns-resize;
    font-size: 9px;
  }
  .axis {
    stroke: var(--sse-ink);
    stroke-width: 1.5;
  }
  .hatch {
    stroke: var(--sse-ink);
    stroke-width: 1.4;
    opacity: 0.55;
  }
  .deck {
    stroke: var(--sse-ink);
    stroke-width: 0.6;
  }
  .tick {
    cursor: pointer;
  }
  .tick line {
    stroke: var(--sse-ink);
  }
  .tick text {
    fill: var(--sse-ink);
  }
  .tick .leader {
    fill: none;
    stroke: var(--sse-ink);
    stroke-width: 0.5;
  }
  .afloat path {
    fill: var(--sse-ground);
    stroke: var(--sse-accent);
    stroke-width: 1.2;
  }
  .afloat.on path {
    fill: var(--sse-accent);
  }
  .link {
    background: none;
    border: 0;
    padding: 0;
    color: var(--sse-accent);
    font: inherit;
    cursor: pointer;
    text-decoration: underline;
  }
  .tick.end line {
    stroke-dasharray: 2 2;
  }
  .handle {
    fill: var(--sse-accent);
    stroke: var(--sse-ink);
  }
  .controls {
    display: flex;
    flex-wrap: wrap;
    gap: var(--sse-space-3, 12px);
    align-items: center;
  }
  .seg button[aria-pressed="true"] {
    font-weight: 600;
    text-decoration: underline;
  }
  .quiet {
    opacity: 0.75;
    margin: 0;
  }
  .ends {
    font-size: 0.85rem;
  }
  .said {
    font-size: 0.85rem;
  }
</style>
