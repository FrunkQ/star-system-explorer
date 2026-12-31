<!--
  Galaxies nearby in 3D (grand zoom GZ5 part 1, design section 7.2 and 7.3): a sphere of space centred on our own
  galaxy, every galaxy the kernel's sky knows within the reach at its real place (its direction from home times its
  distance), with stalks to our disc's plane. Two reaches: the group (1.5 Mpc) and the neighbourhood (12 Mpc). Seen
  from above, tilted or edge-on; Real draws true sizes (most are points of light), Readable one stated factor larger.
  Each galaxy is drawn by the kernel's own facts: its type, half-light size, axis ratio, tilt on the sky and colour.
  HUD: names, dark-halo rings, bound pairs (from halo_cell), the group's edge and the scale bar. Pressing one opens its card.
  GZ6: a third reach, our own satellites, each on the orbit the kernel followed it along since it fell in; Play runs
  them from the first infall to the campaign's date (dwarfs falling in, stripped, torn into streams, or reaching our
  centre); torn-apart satellites are drawn as faint streams along their own paths under HUD. Read only, GM only.
  GZ5 part 2: True draws each galaxy in its own light against black, a type picture made by rule from its facts
  (renderer galaxy-types.ts) once it is a few pixels across, a glowing point below that, and our own galaxy as its
  real face from the kernel's galaxy chart. Free turns the sphere by dragging.
  GZ6 part 3: the biggest three neighbours in the reach have their real charts read in the background, and in True
  each swaps its type picture for its real face as the read finishes ("Histories read: 2 of 3"). Under HUD, the web's
  threads through the neighbourhood lie on our disc's plane, from the kernel's web slice through home.
-->
<script lang="ts">
  import { onDestroy, untrack } from "svelte";
  import { InfoPanel, onPhone } from "../../../chart-grammar/src/index.ts";
  import { galaxyLightCloud, lightFacePicture, SPACE_CSS } from "../../../renderer/src/index.ts";
  import { galaxyTypePicture } from "../../../renderer/src/galaxy-types.ts";
  import GalaxyName from "../../galaxy-chart/src/GalaxyName.svelte";
  import { wireInk, wireSvg, type WireLook } from "../../galaxy-chart/src/wire.ts";
  import { longerWords, constant, pictureFrame, pictureNow, FREE_START, NEARBY_REACHES, biggestNeighbours, markedNeighbours, foamCells, turnOf, firstInfall, pathAt, satelliteStateWords, streamArc, boundPairs, meetWords, cellHalo, galaxyLabel, type GalaxyNames, type GalaxyAftermath, galaxyDistanceWords, colourOutside, galaxyColour, galaxyTypeWords, haloR200, lightTravelWords, nearbyAt, nearbyRadius, nearbyScaleBar, passingLight, projectNearby, readableFactor, sci, withinReach, type HaloCell, type NearGalaxy, type NearbyRead, type NearbyReach, type NearbySeen, type NearbyTurn, type SatellitePath, type GalaxyChart, type FrameMark, type FrameTime, type ViewSession } from "../../../ui-contract/src/index.ts";

  let {
    session,
    seen,
    scale,
    hud,
    look = "3d",
    wire = "lines",
    onchart,
    aim = null,
    onread,
    coarse = false,
    oncoarse,
    picture = "proper",
    handed = 0,
    names,
    lines,
    paths,
    framed = false,
    onframe,
    readOnly = false,
    homeAt = 0,
    first = null,
    given = {},
    home: ours = null,
    onname,
  }: {
    session: ViewSession;
    seen: NearbySeen;
    scale: "real" | "readable";
    hud: boolean;
    look?: "3d" | "true" | "wireframe";
    /** Wireframe's look (the shared Wireframe looks), when look is "wireframe". */
    wire?: WireLook;
    onchart: (address: string) => void;
    /**
     * The journey port (grand zoom GZ8): while a journey travels through the galaxies nearby, the reach and turn it
     * puts the drawing at, and how far off the middle (journey-play.ts `nearbyAim`). Set: only the picture is drawn (no reach buttons, no card),
     * at that reach and turn, and every galaxy the catalogue holds out to the drawing's corners is on it.
     */
    aim?: { reach_mpc: number; turn: NearbyTurn; pan?: [number, number] } | null;
    /** Told once the kernel's sky is read and everything here can draw (the journey port's "ready"). */
    onread?: (ok: boolean) => void;
    /**
     * The journey's coarse picture (visual flourish FL5): read the galaxies without their light first (kernel
     * `galaxy_light: false`, GZ15b), every galaxy the lit sky can show at the same place, type and masses, drawn
     * plainly (no colour, one brightness), then the lit sky. Told through `oncoarse` with how many it holds.
     */
    coarse?: boolean;
    oncoarse?: (galaxies: number) => void;
    /** Which picture to draw once both are in: the journey keeps the coarse one until it rests (design 6). */
    picture?: "proper" | "coarse";
    /**
     * On a journey, how far our own galaxy has been handed to the level below (grand zoom blends, GZB1), 0 to 1: that
     * level draws it at its own size and light, so here it goes as it comes there. One thing, one drawing, by address.
     */
    handed?: number;
    /** The HUD's elements one by one (hud.ts): Names; Grid and scale rings (the disc's plane and stalks, the dark haloes,
     * the group's edge, the web's threads, the scale bar); Paths of motion (our satellites' orbits and streams, the bound
     * pairs). Each left out: with `hud`. */
    names?: boolean;
    lines?: boolean;
    paths?: boolean;
    /**
     * In the one frame (UF2): the picture fills the frame; the reach, the chips and the galaxy's card are in the info
     * panel; the words, the scale and the satellites' time go to the frame through `onframe`, whose time bar plays them.
     */
    framed?: boolean;
    onframe?: (f: { words: string; m_per_px: number | null; time: FrameTime | null; refining: boolean }) => void;
    /** The frame's time bar only shows where now sits (Play, 17.5). */
    readOnly?: boolean;
    /** Bumped by the frame's Home: back to the group, nothing picked, the campaign's date. */
    homeAt?: number;
    /** A galaxy to open with picked (its address), from a link. */
    first?: string | null;
    /** The galaxies' given names, our own galaxy's address, and how to name one (absent where they cannot be named). */
    given?: GalaxyNames;
    home?: string | null;
    onname?: (address: string, text: string) => Promise<string | null>;
  } = $props();
  const N = $derived(names ?? hud);
  const L = $derived(lines ?? hud);
  const P = $derived(paths ?? hud);

  // Free (GZ5 part 2): the turn the viewer has dragged to, starting from Tilted.
  let free = $state<NearbyTurn>({ ...FREE_START });
  const turn = $derived(aim ? turnOf("free", aim.turn) : turnOf(seen, free));
  const cosTilt = $derived(Math.cos((turn.tilt_deg * Math.PI) / 180));
  let drag: { x: number; y: number; at: NearbyTurn } | null = null;
  const down = (e: PointerEvent) => {
    if (seen !== "free") return;
    drag = { x: e.clientX, y: e.clientY, at: { ...free } };
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const moveDrag = (e: PointerEvent) => {
    if (!drag) return;
    free = { yaw_deg: drag.at.yaw_deg + (e.clientX - drag.x) * 0.4, tilt_deg: Math.max(0, Math.min(90, drag.at.tilt_deg + (e.clientY - drag.y) * 0.3)) };
  };
  const up = () => (drag = null);

  let full = $state.raw<NearbyRead | null>(null);
  let plain = $state.raw<NearbyRead | null>(null);
  const read = $derived(picture === "coarse" && plain ? plain : (full ?? plain));
  let failed = $state<string | null>(null);
  let reach = $state<NearbyReach>("group");
  let picked = $state<string | null>(untrack(() => first));
  let hover = $state<string | null>(null);
  // One read of the kernel's sky for galaxies only (no stars): a few seconds, then everything here is drawing.
  $effect(() => {
    const s = session;
    untrack(() => {
      full = null;
      plain = null;
      failed = null;
    });
    const plainFirst = untrack(() => coarse);
    let on = true;
    void (async () => {
      // The kernel keeps the neighbourhood it grew (GZ15c), so the lit read after the plain one costs only the light.
      // Both are kept by the session's node store: coming back, or turning to True, does not read the sky again.
      const lit = await (plainFirst
        ? s.nearby({ light: false }).then((d) => {
            if (on && d.ok) ((plain = d.nearby), oncoarse?.(d.nearby.galaxies.length));
            return s.nearby();
          })
        : s.nearby());
      if (!on) return;
      if (!lit.ok) return void ((failed = lit.message), onread?.(false));
      full = lit.nearby;
      onread?.(true);
    })();
    return () => void (on = false);
  });

  const S = 560;
  // On a cinematic journey our galaxy sits off the picture's middle, right and up, as parts of its width (GZM1).
  const pan = $derived<[number, number]>(aim?.pan ?? [0, 0]);
  const proj = (p: readonly [number, number, number]) => (aim ? projectNearby(p, "free", S, R, 24, aim.turn) : projectNearby(p, seen, S, R, 24, free));
  const R = $derived(aim ? aim.reach_mpc : NEARBY_REACHES.find((x) => x.id === reach)!.mpc);
  const factor = $derived(readableFactor(R));
  // On a journey the drawing is a square in a wider window (up to 16 by 9), so it holds the galaxies out to that
  // window's corners, as far as the catalogue reaches: at the square's own corners they would end in a wall.
  const inReach = $derived(read ? withinReach(read.galaxies, aim ? Math.min(read.reach_mpc, R * (Math.hypot(1, 16 / 9) + 2 * Math.hypot(...pan)) * (S / 2) / (S / 2 - 24)) : R) : []);
  const home = $derived(read && read.home_r200_mpc && read.home_halo_msun ? { r200_mpc: read.home_r200_mpc, mass_msun: read.home_halo_msun } : null);
  // Drawn far side first, so nearer galaxies sit over farther ones.
  const marks = $derived(
    inReach
      .filter((g) => playT === null || !g.satellite)
      .map((g) => ({ g, ...proj(nearbyAt(g)), r: nearbyRadius(g, S, R, scale, factor), colour: galaxyColour(colourOutside(g)) }))
      .sort((a, b) => a.depth - b.depth || (a.g.address < b.g.address ? -1 : 1)),
  );
  // Names under HUD: the biggest first, skipping any that would sit on a name already placed.
  const labels = $derived.by(() => {
    const at = new Map(marks.map((m) => [m.g.address, m]));
    const kept: { address: string; x: number; y: number }[] = [];
    for (const g of [...inReach.filter((g) => g.address === picked), ...inReach]) {
      const m = at.get(g.address);
      // On a journey only the galaxies someone has named: a catalogue's numbers say nothing on the way past.
      if (!m || (aim && !given[g.address]) || kept.some((k) => k.address === g.address)) continue;
      const x = m.x + m.r + 4;
      const y = m.y + 3;
      // Our galaxy's own name keeps its place among its satellites'.
      if (g.address !== picked && Math.abs(y - (centre.y - 6)) < 12 && Math.abs(x - (centre.x + 6)) < 90) continue;
      if (g.address !== picked && kept.some((k) => Math.abs(k.y - y) < 12 && Math.abs(k.x - x) < 90)) continue;
      kept.push({ address: g.address, x, y });
      if (kept.length >= (aim ? 6 : 12)) break;
    }
    return kept;
  });
  // Stalks for the galaxies that matter at this reach: every one in the group; in the neighbourhood the big ones,
  // so a thousand stalks do not hide the galaxies.
  const stalked = (g: NearGalaxy) => R <= 2 || g.stellar_mass_msun >= 1e10 || g.address === picked;
  // Our galaxy's centre (the observer sits about 8 kpc out in its disc; that shows only at the satellites' reach).
  const centre = $derived(proj(read?.centre_mpc ?? [0, 0, 0]));
  const pxPerMpc = $derived((S / 2 - 24) / R);
  const bar = $derived(nearbyScaleBar(S, R));
  // Bound pairs (HUD): the cells holding the galaxies on view, read once each from the kernel's halo_cell, whose
  // haloes carry their nearest big neighbour and whether the two are bound.
  let cells = $state<Record<string, HaloCell>>({});
  let cgen = 0;
  $effect(() => {
    const want = [...new Set(inReach.map((g) => cellHalo(g.address)?.cell.join(".")).filter((k): k is string => !!k))];
    const have = untrack(() => cells);
    const todo = want.filter((k) => !have[k]);
    if (!todo.length) return;
    const g = ++cgen;
    void (async () => {
      for (const k of todo) {
        const r = await session.haloCell({ cell: k.split(".").map(Number) as [number, number, number], min_mass_msun: 1e10 });
        if (g !== cgen) return;
        if (r.ok) cells = { ...cells, [k]: r.cell };
      }
    })();
  });
  const pairs = $derived(boundPairs(Object.values(cells), new Set(inReach.map((g) => g.address))));
  const pairOf = (a: string) => pairs.find((p) => p.a === a || p.b === a) ?? null;

  // GZ6, Play: the satellites from the first infall to the campaign's date, every place read along the kernel's own
  // path. `playT` is the time shown (Gyr after the Big Bang); null is the date the sky was read at.
  const PLAY_S = 24;
  let playT = $state<number | null>(null);
  let playing = $state(false);
  // Played on the picture time (CLK4): a held picture plays a step per step.
  let raf = () => {};
  const t0 = $derived(read ? firstInfall(read.paths) : null);
  const tShown = $derived(playT ?? read?.t_gyr ?? 0);
  function step(prev: number) {
    raf = pictureFrame((now) => {
      if (!playing || !read || t0 === null) return;
      const next = (playT ?? t0) + (((now - prev) / 1000) * (read.t_gyr - t0)) / PLAY_S;
      if (next >= read.t_gyr) {
        playT = null;
        playing = false;
        return;
      }
      playT = next;
      step(now);
    });
  }
  function play() {
    if (playing) return void ((playing = false), raf());
    if (t0 === null) return;
    if (playT === null) playT = t0;
    playing = true;
    step(pictureNow());
  }
  const scrub = (v: number) => {
    playing = false;
    raf();
    // The slider snaps to 0.01 Gyr steps from the first infall, so its last step may fall just short of the date.
    playT = read && v > read.t_gyr - 0.0101 ? null : v;
  };
  onDestroy(() => raf());
  const shownPaths = $derived(read && R <= 2 ? read.paths : []);
  // While playing (or held at a past time) the satellites are drawn from their paths; at the sky's date they are the
  // sky's own galaxies, and the paths give only streams and the picked one's orbit.
  const ghosts = $derived(
    playT === null
      ? []
      : shownPaths
          .map((p) => {
            const at = pathAt(p, playT!);
            const torn = p.disrupted_gyr !== null && playT! >= p.disrupted_gyr;
            if (!at || torn) return null;
            return { p, ...proj(at), r: Math.max(1.4, Math.min(5, 0.9 * Math.log10(Math.max(1, p.infall_stars_msun)) - 4.6)) };
          })
          .filter((x): x is NonNullable<typeof x> => !!x),
  );
  const streams = $derived(
    P || playT !== null
      ? shownPaths
          .map((p) => ({ p, arc: streamArc(p, tShown) }))
          .filter((x): x is { p: SatellitePath; arc: [number, number, number][] } => !!x.arc)
          .map(({ p, arc }) => ({ p, d: arc.map((q, i) => { const m = proj(q); return `${i ? "L" : "M"}${px(m.x)} ${px(m.y)}`; }).join(" ") }))
      : [],
  );
  const pathOf = (a: string | null) => (a && read ? (read.paths.find((p) => p.address === a) ?? null) : null);
  const orbit = $derived.by(() => {
    const p = pathOf(picked);
    if (!p || R > 2) return null;
    const pts = p.t.map((t, i) => [t, p.at[i]!] as const).filter(([t]) => t <= tShown);
    return pts.length >= 2 ? pts.map(([, q], i) => { const m = proj(q); return `${i ? "L" : "M"}${px(m.x)} ${px(m.y)}`; }).join(" ") : null;
  });
  const playCounts = $derived.by(() => {
    let inn = 0;
    let torn = 0;
    let merged = 0;
    for (const p of read?.paths ?? []) {
      if (tShown < p.infall_gyr) continue;
      if (p.merged_gyr !== null && tShown >= p.merged_gyr) merged++;
      else if (p.disrupted_gyr !== null && tShown >= p.disrupted_gyr) torn++;
      else inn++;
    }
    return { inn, torn, merged };
  });
  // The group's edge (HUD): the zero-velocity sphere of the mass inside it, around home, worked out by the kernel.
  const edge = $derived(read?.group_edge ?? null);
  // Drawing coordinates to a tenth of a page unit (an SVG path, not a figure shown).
  const px = (v: number) => Math.round(v * 10) / 10;
  const gyrWords = (t: number) => `${Math.round(t * 10) / 10} Gyr after the Big Bang`;

  const one = $derived(read?.galaxies.find((g) => g.address === picked) ?? null);
  const at = $derived(new Map(marks.map((m) => [m.g.address, m])));
  const said = $derived(read?.galaxies.find((g) => g.address === hover) ?? null);
  const nameOf = (a: string) => galaxyLabel(a, given, ours);
  // True: a type picture per galaxy, made once (a few ms each) and kept as an image; our galaxy's real face.
  const isTrue = $derived(look === "true");
  // Wireframe (LG1): the same space as lines only, in the shared Wireframe looks.
  const isWire = $derived(look === "wireframe");
  let wireEl = $state<SVGSVGElement | null>(null);
  const ink = $derived(wireSvg(wire, (void look, wireInk(wireEl))));
  // GE7: with its collisions' marks, once the kernel has read them, it is drawn again.
  const pictures = new Map<string, string>();
  /** How many times longer a drawn galaxy's torn companions are exposed, by address. */
  let longer = $state.raw<Record<string, number>>({});
  let aftermaths = $state.raw<Record<string, GalaxyAftermath>>({});
  function pictureOf(g: NearGalaxy): string {
    const a = aftermaths[g.address];
    const aftermath = a?.marks.length || a?.torn?.length || a?.tails?.length ? { marks: a.marks, torn: a.torn, tails: a.tails, at_gyr: g.seen_at_gyr ?? read!.t_gyr } : null;
    const key = `${g.address}${aftermath ? " marked" : ""}`;
    let u = pictures.get(key);
    if (u) return u;
    const pic = galaxyTypePicture({ ...g, b_v: colourOutside(g), aftermath }, 48);
    u = toUrl(pic.rgba, pic.width);
    pictures.set(key, u);
    if (pic.longer > 0) queueMicrotask(() => (longer = { ...longer, [g.address]: pic.longer }));
    return u;
  }
  function toUrl(rgba: Uint8ClampedArray, w: number): string {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = w;
    const c = cv.getContext("2d");
    if (!c) return "";
    const img = c.createImageData(w, w);
    img.data.set(rgba);
    c.putImageData(img, 0, 0);
    return cv.toDataURL();
  }
  // Brightness on the page by the galaxy's own absolute magnitude (fudge GZ-F14): a giant at full light, a faint dwarf dimmer, never gone.
  const lightOf = (g: NearGalaxy) => (aim && read ? passingLight(g, read.reach_mpc) : g.abs_v === null ? 0.7 : Math.max(0.55, Math.min(1, 0.55 + (-g.abs_v - 12) / 12)));
  // A real face from a galaxy's own light (the kernel's scene node, the same emitters Galaxy 3D's True draws), bulge
  // and torn satellites' streams included. A chart whose light could not be read has no face and stays a type picture.
  type Face = { url: string; outer_kpc: number };
  const faceOf = (c: GalaxyChart): Face | "failed" => {
    if (!c.light) return "failed";
    const outer = 1.3 * c.light.shape_kpc.outer;
    return { url: toUrl(lightFacePicture(galaxyLightCloud(c, c.light, "visible"), 160, outer), 160), outer_kpc: outer };
  };
  let homeFace = $state<Face | null>(null);
  $effect(() => {
    if (!isTrue || homeFace) return;
    const s = session;
    void s.galaxyChart({}).then((r) => {
      const f = r.ok ? faceOf(r.chart) : "failed";
      if (f !== "failed") homeFace = f;
    });
  });
  const kpcPx = $derived((pxPerMpc / 1000) * (scale === "readable" ? factor : 1));
  const homeW = $derived(homeFace ? 2 * homeFace.outer_kpc * kpcPx : 0);
  // GZ6 part 3: the biggest neighbours' real charts, read one at a time in the background.
  const wanted = $derived(read ? biggestNeighbours(read.galaxies, R) : []);
  let faces = $state<Record<string, Face | "failed">>({});
  // On the session's want list (UR3): the widest on the picture first, one at a time, behind everything a person waits
  // on; a face let go (the reach changed, the map closed) before its turn is not read at all.
  $effect(() => {
    const todo = wanted.filter((g) => !untrack(() => faces)[g.address] && cellHalo(g.address));
    const asks = todo.map((g) => {
      const c = cellHalo(g.address)!;
      const w = session.want(`face ${g.address}`, nearbyRadius(g, S, R, "real", 1), () => session.galaxyChart({ cell: c.cell, halo: c.halo }, { background: true }));
      void w.answer.then((r) => {
        if (r) faces = { ...faces, [g.address]: r.ok ? faceOf(r.chart) : "failed" };
      });
      return w;
    });
    return () => asks.forEach((w) => w.drop());
  });
  const faceFor = (a: string): Face | null => {
    const f = faces[a];
    return f && f !== "failed" ? f : null;
  };
  // GE7: the other wide ones' marks, read the same way after the faces.
  const asked = $derived(read && isTrue ? markedNeighbours(read.galaxies, R, (g) => nearbyRadius(g, S, R, scale, factor)) : []);
  $effect(() => {
    const s = session;
    if (!s.galaxyAftermath) return;
    const asks = asked
      .filter((g) => !untrack(() => aftermaths)[g.address])
      .map((g) => {
        const w = s.want(`marks ${g.address}`, 0.01 * nearbyRadius(g, S, R, "real", 1), () => s.galaxyAftermath!(g.address));
        void w.answer.then((a) => {
          if (a) aftermaths = { ...aftermaths, [g.address]: a };
        });
        return w;
      });
    return () => asks.forEach((w) => w.drop());
  });
  const facesRead = $derived(wanted.filter((g) => faceFor(g.address)).length);
  // Under HUD: the web's threads on our disc's plane, from a web slice through home (the web's axes are the
  // galactic frame's, F37), one read per reach.
  let threads = $state<Record<string, string>>({});
  $effect(() => {
    const at = read?.home_mpc;
    const key = String(R);
    if (!L || R < 1 || !at || untrack(() => threads)[key]) return;
    void session.webSlice({ centre: at, extent_mpc: 2 * R, n: 64 }).then((r) => {
      if (!r.ok) return;
      const sl = r.web.slice;
      const img = new Uint8ClampedArray(sl.n * sl.n * 4);
      for (const c of foamCells(sl)) {
        const p = ((sl.n - 1 - c.j) * sl.n + c.i) * 4;
        // Only the threads and knots (over the mean density), and only inside the reach's circle on the plane.
        const inside = Math.hypot(c.i + 0.5 - sl.n / 2, c.j + 0.5 - sl.n / 2) <= sl.n / 2;
        const a = inside ? Math.round(255 * 0.8 * Math.pow(Math.max(0, (c.shade - 0.4) / 0.6), 1.3)) : 0;
        img[p] = img[p + 1] = img[p + 2] = 235;
        img[p + 3] = a;
      }
      threads = { ...threads, [key]: toUrl(img, sl.n) };
    });
  });
  const planeT = $derived(`translate(${px(centre.x)} ${px(centre.fy)}) scale(1 ${Math.max(0.001, cosTilt)}) rotate(${px(-turn.yaw_deg)})`);
  const choose = (g: NearGalaxy) => {
    picked = picked === g.address ? null : g.address;
    if (picked) cardOpen = true;
  };

  // The one frame (UF2): the card opens on a pick and closes to a tab; the words, the scale and the satellites' time go
  // to the frame. The scale is the page's only where it is seen from straight above (a tilted page has no one scale).
  let cardOpen = $state(!onPhone());
  // The card opens on a pick. On a phone it is a sheet over the picture, so only a press opens it, never the level's own
  // first pick.
  $effect(() => {
    void picked;
    if (!onPhone()) cardOpen = true;
  });
  let mapW = $state(0);
  let mapH = $state(0);
  const MPC_M = constant("pc") * 1e6;
  const mPerPx = $derived(turn.tilt_deg < 0.5 && mapW > 0 && mapH > 0 ? MPC_M / pxPerMpc / (Math.min(mapW, mapH) / S) : null);
  // Home (the frame's tool): back to the group, nothing picked, the campaign's date.
  let homed = untrack(() => homeAt);
  $effect(() => {
    if (homeAt === homed) return;
    homed = homeAt;
    untrack(() => {
      reach = "group";
      picked = null;
      scrub(read?.t_gyr ?? 0);
      if (seen === "free") free = { ...FREE_START };
    });
  });
  const frameWords = $derived.by(() => {
    if (failed) return `The galaxies around home could not be read: ${failed}`;
    if (!read) return "Reading the galaxies around home from the kernel's sky.";
    if (playT !== null) return `${gyrWords(playT)}: ${playCounts.inn} satellites on their orbits, ${playCounts.torn} torn into streams, ${playCounts.merged} merged into ours. Every place is the kernel's own orbit.`;
    const lost = read.remains ? ` ${read.remains} satellite${read.remains === 1 ? "" : "s"} torn into streams and ${read.merged} merged into ours are counted, not drawn.` : "";
    const edgeWords = L && edge && R > 0.5 ? ` The dashed sphere is the edge of our group, ${Math.round(edge.radius_mpc * 100) / 100} Mpc out, holding ${edge.members} galaxies besides ours: inside it gravity has stopped the expansion.` : "";
    return `${inReach.length} galaxies within ${R} Mpc of ours, each where the sky sees it, as it is at the campaign's date, shapes as seen from home.${lost}${edgeWords}`;
  });
  const frameMarks = $derived.by((): FrameMark[] => {
    if (!read || t0 === null) return [];
    const ms: FrameMark[] = [{ t: t0, label: "First infall", kind: "era" }];
    for (const p of read.paths) if (p.infall_gyr > t0 + 1e-6) ms.push({ t: p.infall_gyr, label: `${nameOf(p.address)} falls in`, kind: "event" });
    ms.push({ t: read.t_gyr, label: "Now", kind: "now" });
    return ms;
  });
  const frameTime = $derived.by((): FrameTime | null => {
    // Our satellites' time: from the first infall to the campaign's date, at the reaches that draw them.
    if (!read || t0 === null || R > 2) return null;
    const r = read;
    const span = r.t_gyr - t0;
    return {
      at: tShown,
      min: t0,
      max: r.t_gyr,
      unit: "gyr",
      marks: frameMarks,
      rates: [span / 120, span / 40, span / 10],
      run: span / PLAY_S,
      readOnly,
      go: (t: number) => scrub(Math.max(t0, Math.min(r.t_gyr, t))),
    };
  });
  $effect(() => {
    if (!framed || aim) return;
    onframe?.({ words: frameWords, m_per_px: mPerPx, time: frameTime, refining: !read && !failed });
  });
</script>

<div class="near" class:journey={!!aim} class:framed data-nearby={read ? inReach.length : ""} data-nearby-reach={aim ? "journey" : reach}>
  {#if !aim && !framed}
  <div class="bar">
    <div class="seg" role="group" aria-label="How far out">
      {#each NEARBY_REACHES as x (x.id)}
        <button type="button" class:on={reach === x.id} aria-pressed={reach === x.id} onclick={() => (reach = x.id)} data-reach={x.id}>{x.label} · {x.mpc} Mpc</button>
      {/each}
    </div>
    <span class="chip" data-nearby-scale={scale}>{scale === "readable" ? `galaxies drawn ${factor} times size` : "true sizes: most are points of light"}</span>
    <span class="chip">as it is at the campaign's date, shapes as seen from home</span>
    {#if isTrue}<span class="chip" data-true-chip>True: each galaxy a picture made by rule from its type, size, tilt, colour and star formation{homeFace ? "; ours its real face from the galaxy chart" : ""}; visible light only</span>{/if}
          {#if isTrue && Object.keys(longer).length}<span class="chip" data-torn-exposed={one && longer[one.address] ? longer[one.address] : ""}>The stars of torn companions and of tails are exposed longer than their galaxies, so they show{one && longer[one.address] ? `: here ${longerWords(longer[one.address]!)}` : ""}</span>{/if}
    {#if seen === "free"}<span class="chip">drag the map to turn it</span>{/if}
    {#if read && wanted.length}<span class="chip" data-histories-read={facesRead}>Histories read: {facesRead} of {wanted.length}{isTrue ? "" : " (their real faces show in True)"}</span>{/if}
  </div>
  {#if read && R <= 2 && t0 !== null}
    <div class="bar play" data-nearby-play={playT === null ? "now" : String(Math.round(playT * 100) / 100)}>
      <button type="button" class="go" onclick={play} aria-pressed={playing} data-play-satellites>{playing ? "Pause" : playT === null ? "Play our satellites" : "Go on"}</button>
      <input type="range" min={t0} max={read.t_gyr} step="0.01" value={tShown} oninput={(e) => scrub(Number((e.currentTarget as HTMLInputElement).value))} aria-label="When" />
      <span class="hint" data-play-when>{gyrWords(tShown)}{playT === null ? " (the campaign's date)" : ""}</span>
    </div>
  {/if}
  {/if}

  {#if failed}
    <p class="note" role="alert">The galaxies around home could not be read: {failed}</p>
  {:else if !read && !aim}
    <p class="hint" data-nearby-reading>Reading the galaxies around home from the kernel's sky…</p>
  {:else if read}
    <div class="split">
      <figure class="map" bind:clientWidth={mapW} bind:clientHeight={mapH}>
        <svg bind:this={wireEl} class:wire={isWire} style={isWire ? `--wire-line: ${ink.line.stroke}; --wire-op: ${ink.line.strokeOpacity}` : undefined} style:background={framed && isTrue ? SPACE_CSS : undefined} data-nearby-look={look} viewBox="{-pan[0] * S} {pan[1] * S} {S} {S}" role="img" aria-label="Galaxies within {R} megaparsecs of home, {seen === 'above' ? 'seen from above our disc' : seen === 'edge' ? 'seen edge-on along our disc' : seen === 'free' ? 'turned freely: drag to turn' : 'seen tilted'}{isTrue ? ', each in its own light' : ''}" onpointerleave={() => (hover = null)} onpointerdown={down} onpointermove={moveDrag} onpointerup={up} onpointercancel={up} class:turning={seen === "free"} data-nearby-turn={seen === "free" ? `${Math.round(turn.yaw_deg)} ${Math.round(turn.tilt_deg)}` : ""}>
          {#if !aim}<rect class="ground" x="0" y="0" width={S} height={S} style:fill={isTrue ? SPACE_CSS : undefined} data-nearby-true={isTrue ? "" : undefined} />{/if}
          {#if !isTrue || L}
            {#if turn.tilt_deg >= 89.5}
              <line class="plane" x1="24" y1={S / 2} x2={S - 24} y2={S / 2} />
            {:else}
              <ellipse class="plane" cx={S / 2} cy={centre.fy} rx={S / 2 - 24} ry={(S / 2 - 24) * cosTilt} />
            {/if}
          {/if}
          {#if L && home}
            {#each marks as m (m.g.address)}
              {@const rr = haloR200(m.g.halo_mass_msun, home) * pxPerMpc}
              {#if m.g.halo_mass_msun >= 1e11 && !m.g.satellite && rr > 3}<circle class="halo" cx={m.x} cy={m.y} r={rr} />{/if}
            {/each}
            <circle class="halo home" cx={centre.x} cy={centre.y} r={home.r200_mpc * pxPerMpc} data-home-halo />
          {/if}
          {#if P}
            {#each pairs as p (p.a + p.b)}
              {@const a = at.get(p.a)}
              {@const b = at.get(p.b)}
              {#if a && b}<line class="pair" x1={a.x} y1={a.y} x2={b.x} y2={b.y} data-bound-pair={p.a + " " + p.b}><title>{nameOf(p.a)} and {nameOf(p.b)}: {meetWords(p.approach_gyr)}</title></line>{/if}
            {/each}
          {/if}
          {#if L && threads[String(R)]}
            {@const w = 2 * R * pxPerMpc}
            <image href={threads[String(R)]} x={-w / 2} y={-w / 2} width={w} height={w} transform={planeT} opacity={isTrue ? 0.5 : 0.35} preserveAspectRatio="none" style="image-rendering: auto" data-web-threads />
          {/if}
          {#if L && edge && R > 0.5}
            <circle class="edge" cx={centre.x} cy={centre.y} r={edge.radius_mpc * pxPerMpc} data-group-edge={Math.round(edge.radius_mpc * 1000) / 1000}><title>The edge of our group: inside, gravity has stopped the expansion ({sci(edge.mass_msun)} suns within {Math.round(edge.radius_mpc * 100) / 100} Mpc)</title></circle>
          {/if}
          {#each streams as s (s.p.address)}
            <path class="stream" d={s.d} data-stream={s.p.address}><title>{nameOf(s.p.address)}: {satelliteStateWords(s.p, tShown)}</title></path>
          {/each}
          {#if orbit}<path class="orbit" d={orbit} data-orbit />{/if}
          {#each ghosts as gh (gh.p.address)}
            <circle class="ghost" class:falling={gh.p.fate === "merged"} cx={gh.x} cy={gh.y} r={gh.r} data-ghost={gh.p.address}><title>{nameOf(gh.p.address)}: {satelliteStateWords(gh.p, tShown)}</title></circle>
          {/each}
          {#each marks as m (m.g.address)}
            {#if (!isTrue || L) && turn.tilt_deg > 0.5 && stalked(m.g) && Math.abs(m.y - m.fy) > 1}<line class="stalk" x1={m.fx} y1={m.fy} x2={m.x} y2={m.y} />{/if}
          {/each}
          <!-- Our own galaxy at the middle: a disc in our own plane. -->
          {#if handed >= 1}
            <!-- Our galaxy is drawn by the level below (the journey's galaxy level). -->
          {:else if isTrue && homeFace && homeW > 4}
            <image href={homeFace.url} x={-homeW / 2} y={-homeW / 2} width={homeW} height={homeW} transform="translate({centre.x} {centre.y}) scale(1 {Math.max(0.06, cosTilt)}) rotate({-turn.yaw_deg})" opacity={1 - handed} style="mix-blend-mode: screen" data-home-galaxy data-home-face />
            
          {:else}
            <ellipse class="us" class:glow={isTrue} opacity={1 - handed} cx={centre.x} cy={centre.y} rx={Math.max(2.5, 0.015 * pxPerMpc * (scale === "readable" ? factor : 1))} ry={Math.max(1.2, 0.015 * pxPerMpc * (scale === "readable" ? factor : 1) * Math.max(0.12, cosTilt))} data-home-galaxy />
          {/if}
          {#each marks as m (m.g.address)}
            <g
              class="gal"
              class:on={m.g.address === picked}
              role="button"
              tabindex="0"
              aria-label="{nameOf(m.g.address)}: {galaxyTypeWords(m.g.morphology)}, {galaxyDistanceWords(m.g.distance_mpc)} away"
              onclick={() => choose(m.g)}
              onkeydown={(e) => (e.key === "Enter" || e.key === " ") && choose(m.g)}
              onpointerenter={() => (hover = m.g.address)}
              data-galaxy={m.g.address}
              data-morphology={m.g.morphology}
            >
              {#if isTrue && faceFor(m.g.address) && m.r > 2}
                {@const f = faceFor(m.g.address)!}
                {@const fw = 2 * f.outer_kpc * kpcPx}
                <image href={f.url} x={-fw / 2} y={-fw / 2} width={fw} height={fw} transform="translate({m.x} {m.y}) rotate({-m.g.position_angle_deg}) scale({Math.max(0.06, m.g.axis_ratio)} 1)" style="mix-blend-mode: screen" data-real-face={m.g.address} />
                
              {:else if isTrue && m.r > 2}
                <image href={pictureOf(m.g)} x={m.x - 4 * m.r} y={m.y - 4 * m.r} width={8 * m.r} height={8 * m.r} opacity={lightOf(m.g)} style="mix-blend-mode: screen" data-type-picture data-aftermath={aftermaths[m.g.address]?.label} />
              {:else if isTrue}
                <!-- Its soft edge; not on a journey, where thousands are drawn and a crowd's discs added up to solid orange. -->
                {#if !aim}<circle cx={m.x} cy={m.y} r={Math.max(3, 2.5 * m.r + 1)} fill={m.colour} opacity={0.22 * lightOf(m.g)} />{/if}
                <circle cx={m.x} cy={m.y} r={Math.max(aim ? 0.7 : 1.1, m.r)} fill={m.colour} opacity={lightOf(m.g)} data-galaxy-light />
              {:else if isWire && m.r > 2.5}
                <ellipse cx={m.x} cy={m.y} rx={m.r} ry={Math.max(1, m.r * m.g.axis_ratio)} transform="rotate({-m.g.position_angle_deg} {m.x} {m.y})" style="fill: {ink.face(0.8).fill}; fill-opacity: {ink.face(0.8).fillOpacity}; stroke: {ink.line.stroke}; stroke-width: {ink.line.strokeWidth}" data-wire-galaxy />
              {:else if isWire}
                <circle cx={m.x} cy={m.y} r={ink.dot.r + 0.4 * m.r} fill={ink.dot.fill} style:filter={ink.dot.filter} data-wire-galaxy />
              {:else if m.r > 2.5}
                <ellipse cx={m.x} cy={m.y} rx={m.r} ry={Math.max(1, m.r * m.g.axis_ratio)} transform="rotate({-m.g.position_angle_deg} {m.x} {m.y})" fill={m.colour} />
              {:else}
                <circle cx={m.x} cy={m.y} r={m.r + 0.6} fill={m.colour} />
              {/if}
              {#if m.g.address === picked}<circle class="ring" cx={m.x} cy={m.y} r={m.r + 5} />{/if}
            </g>
          {/each}
          {#if N}
            {#each labels as l (l.address)}<text class="lbl" class:passed={!!aim} x={l.x} y={l.y} data-nearby-name>{nameOf(l.address)}</text>{/each}
            <!-- A journey marks its own destination by name. -->
            {#if !aim}<text class="lbl us-lbl" x={centre.x + 6} y={centre.y - 6} data-home-name>{ours ? nameOf(ours) : "Our galaxy"}</text>{/if}
          {/if}
          {#if L}
            {#if N && edge && R > 0.5 && edge.radius_mpc * pxPerMpc < S / 2}<text class="lbl edge-lbl" x={centre.x} y={centre.y - edge.radius_mpc * pxPerMpc - 4} text-anchor="middle">edge of our group</text>{/if}
            <!-- In the frame the scale bar is the frame's own. -->
            {#if !framed}<line class="scale" x1="24" y1={S - 18} x2={24 + bar.px} y2={S - 18} data-nearby-bar />
            <text class="lbl" x="24" y={S - 24}>{bar.words}</text>{/if}
          {/if}
        </svg>
        {#if !aim && !framed}<figcaption class="hint" data-nearby-said>
          {#if playT !== null}{gyrWords(playT)}: {playCounts.inn} satellites on their orbits, {playCounts.torn} torn into streams, {playCounts.merged} merged into ours. Every place is the kernel's own orbit.
          {:else if said}<b>{nameOf(said.address)}</b>: {galaxyTypeWords(said.morphology)}, {sci(said.stellar_mass_msun)} suns of stars, {galaxyDistanceWords(said.distance_mpc)} away.
          {:else}{inReach.length} galaxies within {R} Mpc of ours, each where the sky sees it. {read.remains ? `${read.remains} satellite${read.remains === 1 ? "" : "s"} torn into streams and ${read.merged} merged into ours are counted, not drawn. ` : ""}Galaxies whose halo is under the catalogue's floor are not placed.{#if L && edge && R > 0.5} The dashed sphere is the edge of our group, {Math.round(edge.radius_mpc * 100) / 100} Mpc out, holding {edge.members} galaxies besides ours: inside it gravity has stopped the expansion.{/if}{/if}
        </figcaption>{/if}
      </figure>

      {#if !aim && !framed}<aside class="card" data-galaxy-card={one?.address ?? ""}>{@render galaxyCard()}</aside>{/if}
    </div>
  {/if}

  {#snippet galaxyCard()}
        {#if one}
          <h3>{nameOf(one.address)}</h3>
          <GalaxyName name={nameOf(one.address)} given={!!given[one.address]} onname={onname ? (t) => onname(one!.address, t) : undefined} />
          <p class="type">{galaxyTypeWords(one.morphology)[0]!.toUpperCase() + galaxyTypeWords(one.morphology).slice(1)}{one.satellite ? ", one of our own satellites" : ""}</p>
          <dl>
            <dt>Stars</dt><dd>{sci(one.stellar_mass_msun)} suns, forming {sci(one.sfr_msun_yr)} a year</dd>
            <dt>Dark halo</dt><dd>{sci(one.halo_mass_msun)} suns</dd>
            <dt>Distance</dt><dd>{galaxyDistanceWords(one.distance_mpc)}; its light takes {lightTravelWords(one.distance_mpc)} to reach us</dd>
            <dt>Half its light within</dt><dd>{Math.round(one.half_light_kpc * 10) / 10} kpc</dd>
            {#if pairOf(one.address)}
              {@const p = pairOf(one.address)!}
              <dt>Bound to</dt><dd data-card-bound>{nameOf(p.a === one.address ? p.b : p.a)}, {Math.round(p.distance_mpc * 100) / 100} Mpc away: they {meetWords(p.approach_gyr)}</dd>
            {/if}
            {#if one.orbit_words.length}<dt>Its orbit</dt><dd>{one.orbit_words.join(", ")}</dd>{/if}
            {#if wanted.some((g) => g.address === one!.address)}<dt>History</dt><dd data-card-history>{faceFor(one.address) ? "read: drawn in True as its real face" : faces[one.address] === "failed" ? "could not be read" : "being read in the background"}</dd>{/if}
            {#if pathOf(one.address)}<dt>Fell in</dt><dd data-card-infall>{gyrWords(pathOf(one.address)!.infall_gyr)}</dd>{/if}
          </dl>
          {#if cellHalo(one.address)}
            <button type="button" class="go" onclick={() => onchart(one!.address)} data-chart-nearby>Chart this galaxy</button>
          {/if}
        {:else}
          <p class="hint">Press a galaxy for its card.</p>
        {/if}
  {/snippet}

  {#if framed && !aim}
    <!-- The one frame (UF2): the reach and the galaxy's card in the info panel over the right of the picture. -->
    <div class="card-at">
      <InfoPanel kind={one ? "Galaxy" : "Galaxies nearby"} name={one ? nameOf(one.address) : (NEARBY_REACHES.find((x) => x.id === reach)?.label ?? "Round home")} open={cardOpen} onopen={(o) => (cardOpen = o)}>
        <div class="seg" role="group" aria-label="How far out">
          {#each NEARBY_REACHES as x (x.id)}
            <button type="button" class:on={reach === x.id} aria-pressed={reach === x.id} onclick={() => (reach = x.id)} data-reach={x.id}>{x.label} · {x.mpc} Mpc</button>
          {/each}
        </div>
        <p class="chips">
          <span class="chip" data-nearby-scale={scale}>{scale === "readable" ? `galaxies drawn ${factor} times size` : "true sizes: most are points of light"}</span>
          {#if isTrue}<span class="chip" data-true-chip>True: each galaxy a picture made by rule from its type, size, tilt, colour and star formation{homeFace ? "; ours its real face from the galaxy chart" : ""}; visible light only</span>{/if}
          {#if isTrue && Object.keys(longer).length}<span class="chip" data-torn-exposed={one && longer[one.address] ? longer[one.address] : ""}>The stars of torn companions and of tails are exposed longer than their galaxies, so they show{one && longer[one.address] ? `: here ${longerWords(longer[one.address]!)}` : ""}</span>{/if}
          {#if seen === "free"}<span class="chip">drag the map to turn it</span>{/if}
          {#if read && wanted.length}<span class="chip" data-histories-read={facesRead}>Histories read: {facesRead} of {wanted.length}{isTrue ? "" : " (their real faces show in True)"}</span>{/if}
        </p>
        <div class="card" data-galaxy-card={one?.address ?? ""}>{@render galaxyCard()}</div>
      </InfoPanel>
    </div>
  {/if}
</div>

<style>
  svg.wire :global(.plane),
  svg.wire :global(.stalk),
  svg.wire :global(.halo),
  svg.wire :global(.edge),
  svg.wire :global(.pair),
  svg.wire :global(.orbit),
  svg.wire :global(.stream) {
    stroke: var(--wire-line);
    stroke-opacity: var(--wire-op);
    fill: none;
  }
  .near {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 12px;
    align-items: center;
  }
  .seg {
    display: inline-flex;
    flex-wrap: wrap;
  }
  .seg button,
  .go {
    font: inherit;
    min-height: 34px;
    padding: 0 10px;
    border: 1px solid var(--sse-ink);
    background: transparent;
    color: var(--sse-ink);
    margin-right: -1px;
    cursor: pointer;
  }
  .seg button.on,
  .go {
    background: var(--sse-ink);
    color: var(--sse-ground);
  }
  .go {
    margin-top: 10px;
  }
  .chip {
    font-size: 12px;
    color: var(--sse-ink-muted);
    border: 1px solid var(--sse-rule);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .split {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(220px, 300px);
    gap: 16px;
  }
  @media (max-width: 760px) {
    .split {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .map {
    margin: 0;
  }
  /* In the one frame (UF2): the picture fills the frame, the card lies over its right edge. */
  .near.framed {
    position: absolute;
    inset: 0;
    display: block;
  }
  .near.framed .split,
  .near.framed .map {
    position: absolute;
    inset: 0;
    display: block;
    margin: 0;
  }
  .near.framed svg {
    max-width: none;
    width: 100%;
    height: 100%;
  }
  .near.framed > .hint,
  .near.framed > .note {
    padding: 24px 24px 24px 80px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 8px 0;
  }
  /* On a journey: only the picture, filling the square the player gives it. */
  .near.journey,
  .near.journey .split,
  .near.journey .map {
    display: block;
    width: 100%;
    height: 100%;
  }
  .near.journey svg {
    max-width: none;
    width: 100%;
    height: 100%;
  }
  svg {
    width: 100%;
    max-width: 560px;
    aspect-ratio: 1;
    display: block;
  }
  /* Space is drawn as an inverted panel (ink ground), so the galaxies read as lights in the chart room. */
  .ground {
    fill: var(--sse-ink);
  }
  .plane {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ground) 25%, transparent);
    stroke-dasharray: 3 5;
  }
  .stalk {
    stroke: color-mix(in srgb, var(--sse-ground) 30%, transparent);
  }
  .halo {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ground) 22%, transparent);
    stroke-dasharray: 2 4;
  }
  .pair {
    stroke: color-mix(in srgb, var(--sse-ground) 55%, transparent);
    stroke-dasharray: 5 4;
  }
  .edge {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-accent) 45%, transparent);
    stroke-dasharray: 8 6;
  }
  .edge-lbl {
    fill: color-mix(in srgb, var(--sse-accent) 80%, transparent);
  }
  .stream {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ground) 55%, transparent);
    stroke-width: 3;
    stroke-linecap: round;
  }
  .orbit {
    fill: none;
    stroke: color-mix(in srgb, var(--sse-ground) 50%, transparent);
    stroke-dasharray: 1 3;
  }
  .ghost {
    fill: color-mix(in srgb, var(--sse-ground) 80%, transparent);
  }
  .ghost.falling {
    fill: color-mix(in srgb, var(--sse-accent) 70%, transparent);
  }
  .play input {
    flex: 1 1 160px;
  }
  .halo.home {
    stroke: color-mix(in srgb, var(--sse-accent) 60%, transparent);
  }
  .us {
    fill: var(--sse-accent);
  }
  .us.glow {
    fill: color-mix(in srgb, var(--sse-ground) 90%, var(--sse-accent));
    opacity: 0.85;
  }
  svg.turning {
    cursor: grab;
    touch-action: none;
  }
  .gal {
    cursor: pointer;
  }
  .gal:hover ellipse,
  .gal:hover circle:not(.ring) {
    stroke: var(--sse-ground);
    stroke-width: 0.8;
  }
  .ring {
    fill: none;
    stroke: var(--sse-ground);
  }
  .lbl {
    fill: color-mix(in srgb, var(--sse-ground) 85%, transparent);
    font-size: 10px;
    pointer-events: none;
  }
  /* On a journey, over black space whatever the page's own ground: the player says in what (Journey.svelte). */
  .lbl.passed {
    fill: var(--sse-on-space, var(--sse-ground));
    font-size: 9px;
    opacity: 0.85;
  }
  .us-lbl {
    fill: var(--sse-accent);
  }
  .scale {
    stroke: color-mix(in srgb, var(--sse-ground) 85%, transparent);
    stroke-width: 2;
  }
  .hint,
  .type {
    color: var(--sse-ink-muted);
    font-size: 12px;
  }
  .note {
    color: var(--sse-accent);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 4px 10px;
    margin: 8px 0;
  }
  dt {
    color: var(--sse-ink-muted);
  }
  dd {
    margin: 0;
  }
</style>
