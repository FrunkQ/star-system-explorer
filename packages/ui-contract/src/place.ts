// The place line (top-level design 2.1): where the GM is, from the largest
// scale down to the one in view. One ladder serves every scale: going up is a
// breadcrumb, going down is the list of what is nested below the current step,
// and the steps below the current one that the GM came from stay on the line
// (quietly) so "back to where I was" is one press. A place is also a deep link
// (the address bar's hash), and the last few places are kept as "Recent".
// Presentation only: none of this reaches the kernel or the state hash.

/** The scales of the ladder, largest first. "world" is any body; "site" is a place on one (later). */
export const PLACE_SCALES = ["web", "cluster", "galaxy", "system", "world"] as const;
export type PlaceScale = (typeof PLACE_SCALES)[number];

/** The words for a scale when it has no name of its own. */
export const PLACE_WORDS: Record<PlaceScale, string> = {
  web: "Cosmic web",
  cluster: "Galaxies nearby",
  galaxy: "Whole galaxy",
  system: "System",
  world: "World",
};

/**
 * The Local galaxy (Alex, 1 Dec 2026: "local galaxy - whole galaxy is a better approach"): the stars around home, a
 * zoomed-in galaxy view, for flybys, nearby supernovae and stars moving over time. It is a step of the line between the
 * whole galaxy and the system, drawn today by the galaxy scale's "Your systems" screen (the campaign's systems on one
 * map, and the home 10 pc cell's drawn stars). It is not a scale of its own: the grand zoom's
 * Local stars rung (GZ7) flies through the same stars in 3D, in the galaxy's own picture (way-stars.ts).
 */
export const LOCAL_GALAXY_SCREEN = "systems";
export const LOCAL_GALAXY_WORDS = "Local galaxy";
/** Is a place the Local galaxy (the galaxy scale on its Local galaxy screen)? */
export function isLocalGalaxy(p: Place | null | undefined): boolean {
  return !!p && p.scale === "galaxy" && p.screen === LOCAL_GALAXY_SCREEN;
}

/** The rocket stood at a site to leave from it (LP6): which one of those the packs hold, its pad, and the way it goes. */
export interface SiteLaunch {
  /** As the launch panel lists it: `design:<id>` or `rocket:<id>`. */
  rocket: string;
  /** Which pad it stands on (renderer launch-pad.ts); missing: the one the panel would choose. */
  pad?: string;
  /** Degrees from north; missing: east, with the world's own spin. */
  heading_deg?: number;
}
/** One read from a link, a card or a pack; null when it names no rocket. */
export function siteLaunchOf(raw: unknown): SiteLaunch | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  if (typeof o.rocket !== "string" || !/^(design|rocket):[\w.:-]{1,96}$/.test(o.rocket)) return null;
  const h = o.heading_deg;
  return { rocket: o.rocket, ...(typeof o.pad === "string" && /^[a-z]{1,24}$/.test(o.pad) ? { pad: o.pad } : {}), ...(typeof h === "number" && h >= 0 && h < 360 ? { heading_deg: h } : {}) };
}

/** Where the GM is: the scale in view, the system on the chart, the world (when at world scale) and the screen. */
export interface Place {
  scale: PlaceScale;
  /** The system's address ("" for the base system). */
  system: string;
  /** The world's address, at world scale. */
  world?: string;
  /** The screen in front, when it is not the scale's first. */
  screen?: string;
  /** Above a system: which one at that scale, in the scale view's own id ("cell:0.0.0", a halo address, "web:200"). */
  id?: string;
  /**
   * A site on the world to land at (the Land screen; Voyages' "Land here"): `~surface?site=lat,lon` in the link, with
   * the hour (`&time=dawn|midday|dusk|night`, on the world's own clock) and the lander (`&lander=party` or a design's id)
   * when they were chosen, so a bookmark or a Playbook preset brings back the whole landing (LR5). With `arrive`
   * (`&over=<m>` in the link) there is no descent: the eye is put over the site at once (DN5, `groundPlace`).
   */
  site?: { lat_deg: number; lon_deg: number; time?: LandingTime; lander?: string; launch?: SiteLaunch; arrive?: Arrive };
  /** Its name, or a world's name, when the place was visited, for the Recent list (not part of the link). */
  label?: string;
}

/**
 * DN5, the one way onto a world's ground without landing: over the site at `height_m` above the ground (0: standing
 * at eye height), looking toward `heading_deg` (clockwise from north) and `pitch_deg` (negative is down). The zoom down
 * from System True and a press on a map both arrive this way; who may is `mayScout` (scout.ts).
 */
export interface Arrive {
  height_m: number;
  heading_deg?: number;
  pitch_deg?: number;
  /** The star's hour there, degrees from its noon, as it was lit from above: for a world with no ground to keep a clock on. */
  hour_deg?: number;
  /** Where the zoom came down from, to go back up to past the top of the hover (never in a link). */
  back?: { place: Place; camera?: import("./pose.ts").Pose; /** Something was chosen there, its card open. */ chosen?: boolean };
}

/** The place that puts the eye over a site on a world's ground (Land), without the descent: see `Arrive`. */
export function groundPlace(system: string, world: string, lat_deg: number, lon_deg: number, arrive: Arrive): Place {
  return { scale: "world", system, world, screen: "surface", site: { lat_deg, lon_deg, arrive } };
}

/** The hours a landing can be set at with one press (the Land screen's Dawn, Midday, Dusk and Night). */
export type LandingTime = "dawn" | "midday" | "dusk" | "night";
export const LANDING_TIMES: readonly LandingTime[] = ["dawn", "midday", "dusk", "night"];

/** One step of the line. `current` is the scale in view; `below` marks a step under it that the GM came from. */
export interface PlaceStep {
  scale: PlaceScale;
  label: string;
  place: Place;
  current: boolean;
  below: boolean;
  /** The Local galaxy step (scale "galaxy", on its own screen), between the whole galaxy and the system. */
  local?: true;
}

export function placeRank(s: PlaceScale): number {
  return PLACE_SCALES.indexOf(s);
}
export function isPlaceScale(s: unknown): s is PlaceScale {
  return typeof s === "string" && (PLACE_SCALES as readonly string[]).includes(s);
}

/**
 * The line for a place. Every scale above it is a step. The trail is the deepest
 * place the GM has been on this line: while the place in view is above it (same
 * system), the trail's steps below show too, marked `below`.
 */
export function placeSteps(here: Place, trail: Place | null, names: { system: string; world?: string | null; above?: Partial<Record<PlaceScale, { id: string; name: string }>> }): PlaceStep[] {
  const deepest = trail && trail.system === here.system && placeRank(trail.scale) > placeRank(here.scale) ? trail : here;
  const out: PlaceStep[] = [];
  for (const scale of PLACE_SCALES) {
    if (placeRank(scale) > placeRank(deepest.scale)) break;
    const known = names.above?.[scale];
    const place: Place = scale === "world" ? { scale, system: here.system, world: deepest.world! } : { scale, system: here.system, ...(known ? { id: known.id } : {}) };
    const label = scale === "system" ? names.system : scale === "world" ? (names.world ?? PLACE_WORDS.world) : (known?.name ?? PLACE_WORDS[scale]);
    const local = isLocalGalaxy(here);
    out.push({ scale, label, place, current: scale === here.scale && !(scale === "galaxy" && local), below: placeRank(scale) > placeRank(here.scale) });
    if (scale === "galaxy") {
      const at: Place = { scale, system: here.system, ...(known ? { id: known.id } : {}), screen: LOCAL_GALAXY_SCREEN };
      out.push({ scale, label: LOCAL_GALAXY_WORDS, place: at, current: local, below: placeRank(here.scale) < placeRank("galaxy") || (here.scale === "galaxy" && !local), local: true });
    }
  }
  return out;
}

/** The same place? (The screen does not count: a place is where, not how.) */
export function samePlace(a: Place | null | undefined, b: Place | null | undefined): boolean {
  return !!a && !!b && a.scale === b.scale && a.system === b.system && (a.scale !== "world" || a.world === b.world) && (a.id ?? "") === (b.id ?? "");
}

/** The trail after moving to `next`: going down replaces it; going up keeps it while the system is the same. */
export function nextTrail(trail: Place | null, next: Place): Place {
  if (!trail || trail.system !== next.system || placeRank(next.scale) >= placeRank(trail.scale)) return next;
  return trail;
}

/** Recent places, newest first, without repeats, at most `max`. */
export function rememberPlace(recent: readonly Place[], p: Place, max = 6): Place[] {
  return [p, ...recent.filter((r) => !samePlace(r, p))].slice(0, max);
}

/**
 * A place as the address bar's hash: `#chart/<scale>[/<system>[/<world or id>]][~<screen>[?site=<lat>,<lon>]]`.
 * `#chart` alone is the base system (it also skips the start sheet).
 */
export function placeHash(p: Place): string {
  const parts = ["chart"];
  if (p.scale !== "system" || p.system || p.world) {
    parts.push(p.scale);
    const third = p.scale === "world" ? p.world : p.id;
    if (p.system || third) parts.push(encodeURIComponent(p.system));
    if (third) parts.push(encodeURIComponent(third));
  }
  const s = p.site;
  const site = p.screen && s ? `?site=${+s.lat_deg.toFixed(4)},${+s.lon_deg.toFixed(4)}${s.time ? `&time=${s.time}` : ""}${s.lander ? `&lander=${encodeURIComponent(s.lander)}` : ""}${s.launch ? `&rocket=${encodeURIComponent(s.launch.rocket)}${s.launch.pad ? `&pad=${s.launch.pad}` : ""}${s.launch.heading_deg !== undefined ? `&heading=${Math.round(s.launch.heading_deg * 10) / 10}` : ""}` : ""}${s.arrive ? `&over=${Math.round(Math.max(0, s.arrive.height_m))}` : ""}` : "";
  return `#${parts.join("/")}${p.screen ? `~${encodeURIComponent(p.screen)}${site}` : ""}`;
}

/** The place a hash names, or null when it names none (a bad scale, or not `#chart`). */
export function parsePlaceHash(hash: string): Place | null {
  const m = /^#chart(?:\/([^/~]*))?(?:\/([^/~]*))?(?:\/([^/~]*))?(?:~(.*))?$/.exec(hash);
  if (!m) return null;
  const scale = m[1] === undefined || m[1] === "" ? "system" : m[1];
  if (!isPlaceScale(scale)) return null;
  const dec = (s: string | undefined) => {
    try {
      return s ? decodeURIComponent(s) : "";
    } catch {
      return "";
    }
  };
  const p: Place = { scale, system: dec(m[2]) };
  if (scale === "world") {
    const w = dec(m[3]);
    if (!w) return null;
    p.world = w;
  } else if (scale !== "system" && m[3]) {
    const id = dec(m[3]);
    if (id) p.id = id;
  }
  // The screen, then its own settings after "?" (`site=lat,lon`, with `time` and `lander`; others are ignored).
  const [scr, query] = (m[4] ?? "").split("?", 2) as [string, string | undefined];
  const screen = dec(scr);
  if (screen) p.screen = screen;
  const at = /(?:^|&)site=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:&|$)/.exec(query ?? "");
  if (at && screen) {
    const lat = Number(at[1]);
    const lon = Number(at[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 360) {
      p.site = { lat_deg: lat, lon_deg: lon > 180 ? lon - 360 : lon };
      const time = /(?:^|&)time=([a-z]+)(?:&|$)/.exec(query ?? "")?.[1];
      if (time && (LANDING_TIMES as readonly string[]).includes(time)) p.site.time = time as LandingTime;
      const lander = dec(/(?:^|&)lander=([^&]+)/.exec(query ?? "")?.[1]);
      if (/^[\w.-]{1,64}$/.test(lander)) p.site.lander = lander;
      const launch = siteLaunchOf({ rocket: dec(/(?:^|&)rocket=([^&]+)/.exec(query ?? "")?.[1]), pad: /(?:^|&)pad=([a-z]+)(?:&|$)/.exec(query ?? "")?.[1], heading_deg: Number(/(?:^|&)heading=(\d+(?:\.\d+)?)(?:&|$)/.exec(query ?? "")?.[1] ?? Number.NaN) });
      if (launch) p.site.launch = launch;
      const over = /(?:^|&)over=(\d+(?:\.\d+)?)(?:&|$)/.exec(query ?? "")?.[1];
      if (over !== undefined && Number.isFinite(Number(over))) p.site.arrive = { height_m: Number(over) };
    }
  }
  return p;
}

/** Recent places as kept on this device (a per-viewer convenience: bad entries are dropped). */
export function readRecent(json: string | null): Place[] {
  try {
    const v = JSON.parse(json ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.filter((p): p is Place => !!p && typeof p === "object" && isPlaceScale(p.scale) && typeof p.system === "string" && (p.scale !== "world" || typeof p.world === "string")).slice(0, 6);
  } catch {
    return [];
  }
}
