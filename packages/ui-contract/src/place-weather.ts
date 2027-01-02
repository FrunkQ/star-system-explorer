// The weather where someone presses (WX0; audioscope and ground weather design, section 25): the kernel's one answer
// for a spot (`weather { want: "place" }`) as the words the info panel's Weather section shows. One reader for every
// style and both the World and the Ground levels. Nothing here works weather out: the kernel says what it is like
// there, what is on its way and whether a person can stand in it; this file asks for it and says it.

import { say, sayNumber } from "./figures.ts";
import { COVERS, sampleAt, type Globe } from "./globe.ts";
import { constant, sheetUnitFactor } from "./sheet.ts";
import type { Json } from "./json.ts";

/** One storm heading for the place, or over it. */
export interface StormComing {
  id: string;
  kind: string;
  here: boolean;
  in_days: number;
  /** Absent: still here at the end of the days looked at. */
  until_days?: number;
  closest_km: number;
  reach_km: number;
  strength: number;
  why: string;
}

/** What a person needs to step outside there: the easiest class of the atlas's habitability scheme the spot allows. */
export interface OutsideHere {
  class: string | null;
  name: string | null;
  summary: string | null;
  steps_from_easiest: number;
  steps: number;
  /** What rules out the next easier class. `needs` is the nearest value that would do. */
  why: { axis: string; label: string; unit: string; value: number | null; needs: number | null }[];
  not_counted: string[];
  /** On bare ground whose hours differ: each different answer once, and which one each part of the day has, evenly from
   * local midnight. The answer above is then the hardest hour's, which holds all day. */
  by_hour?: OutsideHere[];
  hour?: number[];
}

/** What falls at one height on its way down (the kernel's way_down.rs): metres and seconds. */
export interface FallsRow {
  height_m: number;
  width_m: number;
  fall_m_s: number;
  extinction_m: number;
  /** Share of it still ice, 1 to 0. */
  flake: number;
  /** Share of it that has not dried up. */
  left: number;
}
/** What falls on its way down from its cloud, highest row first. */
export interface WayDown {
  base_m: number;
  /** Where its snow has all melted, and where it has all dried up; absent where neither happens. */
  melts_m?: number;
  dries_m?: number;
  rows: FallsRow[];
}

/** The drops of what falls at a place, for the ground view's picture and sound: metres and seconds. */
export interface Falls {
  /** `virga` all dries up over the ground: its numbers are those it leaves its cloud with. */
  kind: "rain" | "drizzle" | "snow" | "virga";
  of: string;
  /** Depth of liquid while it falls, mm an hour. */
  rate_mm_h: number;
  width_m: number;
  largest_m: number;
  fall_m_s: number;
  /** Falling drops in a cubic metre of air. */
  count_m3: number;
  /** Share of a sightline's light they take out each metre. */
  extinction_m: number;
  /** Above 1 a drop breaks up where it lands; below, it spreads. */
  splash: number;
  splash_height_m: number;
  density_kg_m3: number;
  viscosity_pa_s: number;
  refractive_index?: number;
  /** Lightning flashes on a square metre each second while it falls. */
  flashes_m2_s?: number;
  /** Share of the land round here it falls on at any one time. */
  share?: number;
  /** Heights over this ground. */
  way?: WayDown;
}

/** One of the star's ejections on its way to the world (the kernel's `read_activity`, dated and aimed). */
export interface StarStorm {
  /** Days until it gets there; below 0 it has. */
  in_days: number;
  speed_m_s: number;
  /** The light of its flare gets there this long before it, s. */
  warning_s: number;
  /** The energy of that flare, J. */
  flare_j: number;
}

/** A world with no air worth the name: its bare ground's day, and what reaches it from space (the kernel's star_weather.rs). */
export interface AirlessHere {
  /** The ground's own temperature evenly through the local day, midnight first, and the sunlight on it. */
  ground_k: number[];
  sun_w_m2: number[];
  /** The coolest and hottest the day's hottest hour gets through the year. */
  hottest_through_year_k?: [number, number];
  /** Cosmic rays on open ground, Sv a second. */
  dose_sv_s?: number;
  /** The planet whose radiation belts it moves in; their dose is not worked out, so none is given. */
  belts_of?: string;
  /** `kept_off_by`: whose magnetic field turns it aside ("its own", or a planet's name). */
  wind?: { speed_m_s: number; density_kg_m3: number; kept_off_by?: string };
  dust?: { kg_m2_s: number; speed_m_s: number };
  craters?: { from_m: number; per_km2_s: number };
  /** Soonest first, up to a year ahead. Absent until the star is read, or where it cannot be. */
  storms?: StarStorm[];
}

/** The kernel's `place` answer. */
export interface PlaceWeather {
  lat_deg: number;
  lon_deg: number;
  day: number;
  /** The day under the star here, in days of 86,400 s; absent where one face keeps to it. */
  solar_day_days?: number;
  year_days: number;
  now: {
    temperature_k: number;
    pressure_bar: number;
    wind_m_s: number;
    wind_from_deg: number;
    gustiness: number;
    clouds: { kind: string; of: string; cover: number; base_m: number; top_m: number; optical_depth?: number }[];
    cloud_cover: number;
    falling: string;
    falling_of: string;
    falling_mm_day: number;
    visibility_km: number;
    flashes_m2_s: number;
    in_the_air: { kind: string; optical_depth: number }[];
    /** What falls, drop by drop, of whatever liquid it is (WX1, the kernel's falling.rs); absent when nothing does. */
    falls?: Falls;
  };
  /** Absent on a player's copy until the game master shows it. */
  coming?: StormComing[];
  ahead_days?: number;
  /** Where the next storm is, on a world where it seldom rains anywhere. */
  storm_away?: { lat_deg: number; lon_deg: number; in_days: number; away_km: number };
  year?: { temperature_k: number; falling_mm_day: number }[];
  season?: number;
  sea?: { liquid?: string | null; wave_m: number; period_s: number; tides?: { by?: { range_m?: number; period_h?: number }[] } };
  outside?: OutsideHere;
  /** Only where the world's own pressure leaves no air to have weather in. */
  airless?: AirlessHere;
}

/** A storm or standing pattern of the world, as the `systems` read lists it. */
export interface StormMark {
  id: string;
  kind: string;
  lat_deg: number;
  lon_deg: number;
  track?: [number, number, number][];
  size_km: number;
  strength: number;
  born: number;
  ends: number;
  why: string;
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** The kernel's answer, or null when it is not one (also a player's copy off the wire). */
export function placeWeatherOf(x: unknown): PlaceWeather | null {
  const p = x as Partial<PlaceWeather> | null;
  if (!p || typeof p !== "object" || !num(p.lat_deg) || !num(p.lon_deg) || !p.now || !num(p.now.temperature_k) || !num(p.now.pressure_bar) || !Array.isArray(p.now.clouds) || !Array.isArray(p.now.in_the_air)) return null;
  return p as PlaceWeather;
}

/** What the players may see of it: what it is like there and outside; the forecast and the year when `all` is shown. */
export function placeWeatherForPlayers(p: PlaceWeather, all: boolean): PlaceWeather {
  if (all) return p;
  const { coming: _c, ahead_days: _a, storm_away: _w, year: _y, season: _s, airless, ...rest } = p;
  if (!airless) return rest;
  const { storms: _t, hottest_through_year_k: _h, ...bare } = airless;
  return { ...rest, airless: bare };
}

/** Latitude and longitude of a direction, degrees, east positive, -180 to 180. */
export function latLonOf(d: readonly number[]): { lat: number; lon: number } {
  const k = 180 / Math.PI;
  return { lat: Math.asin(Math.max(-1, Math.min(1, d[2]!))) * k, lon: Math.atan2(d[1]!, d[0]!) * k };
}

const dirOf = (lat: number, lon: number): [number, number, number] => {
  const k = Math.PI / 180;
  return [Math.cos(lat * k) * Math.cos(lon * k), Math.cos(lat * k) * Math.sin(lon * k), Math.sin(lat * k)];
};

/**
 * Where a place is on the globe's picture, in globe radii from its middle (right, up), or null when it is on the far
 * side: the way back from `viewToWorld`.
 */
export function placeOnGlobe(lat: number, lon: number, seen_lon: number, seen_lat: number): { x: number; y: number } | null {
  const k = Math.PI / 180;
  const dl = (lon - seen_lon) * k;
  const [s, c, s0, c0] = [Math.sin(lat * k), Math.cos(lat * k), Math.sin(seen_lat * k), Math.cos(seen_lat * k)];
  if (s0 * s + c0 * c * Math.cos(dl) <= 0) return null;
  return { x: c * Math.sin(dl), y: c0 * s - s0 * c * Math.cos(dl) };
}

/**
 * The ground under a place: how high it stands, whether it is under a sea and whether ice covers it. Under a sea, open
 * or frozen, the height is the sea's floor; the kernel puts the air at the sea's top.
 */
export interface GroundUnder {
  height_m: number;
  sea: boolean;
  ice?: boolean;
}

/** What `GroundUnder` says of a place on the world's level-0 tiles. Null without tiles there. */
export function groundUnder(globe: Globe, lat: number, lon: number): GroundUnder | null {
  const s = sampleAt(globe, dirOf(lat, lon));
  if (!s) return null;
  const cover = COVERS[s.tile.cover[s.i]!];
  return { height_m: s.tile.elevation_dm[s.i]! / 10, sea: cover === "water" || cover === "hydrocarbon", ...(cover === "ice" ? { ice: true } : {}) };
}

/** What asking needs of a session. */
export interface PlaceWeatherReads {
  weather(ask: import("./session.ts").WeatherAsk): Promise<{ ok: true; data: Json } | { ok: false; message: string }>;
}

/** The weather at a place on a day, or why there is none. `ground` null: a world with no ground, or none read yet. */
export async function readPlaceWeather(
  reads: PlaceWeatherReads,
  at: { system: string; body: string; lat: number; lon: number; day: number; ground: GroundUnder | null },
): Promise<{ ok: true; weather: PlaceWeather } | { ok: false; message: string }> {
  const { system, body, lat, lon, day, ground } = at;
  const r = await reads.weather({ want: "place", system, body, lat, lon, day, ...(ground ? { height_m: ground.height_m, sea: ground.sea, ...(ground.ice ? { ice: true } : {}) } : {}) });
  if (!r.ok) return r;
  const weather = placeWeatherOf(r.data);
  return weather ? { ok: true, weather } : { ok: false, message: "the kernel's answer could not be read" };
}

// ------------------------------------------------------------------------------------------------------- the words

/** One line of the card: what it is, how it is, and more behind a hover. */
export interface WeatherLine {
  id: string;
  label: string;
  says: string;
  more?: string;
}

/** How safe the outside is, for the line's look. */
export type OutsideLevel = "safe" | "gear" | "suit" | "deadly";

export interface WeatherWords {
  /** What the section is called: weather, or star weather where there is no air to have any. */
  title: string;
  now: WeatherLine[];
  sea: WeatherLine[];
  outside: { level: OutsideLevel; says: string; why: string; more?: string } | null;
  coming: (WeatherLine & { here: boolean })[] | null;
  /** What the forecast says when nothing is on its way. */
  calm: string;
  year: { id: string; label: string; says: string; now: boolean }[] | null;
}

/** What the plain word for a kind of storm is. A kind a pack adds later reads as its own name. */
const STORM_WORDS: Readonly<Record<string, string>> = {
  cyclone: "Storm",
  "tropical-cyclone": "Tropical cyclone",
  oval: "Great oval storm",
  "dark-spot": "Dark spot storm",
  outbreak: "Storm outbreak",
  string: "Storm in a string",
  "polar-vortex": "Polar vortex",
  "cyclone-ring": "Ring of polar storms",
  "polygon-jet": "Polar jet",
  "diffuse-cap": "Polar cap haze",
  plume: "Plume",
  "dust-storm": "Dust storm",
  "substellar-storm": "Standing storm under the star",
  gyre: "Standing gyre",
};
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const stormName = (kind: string): string => STORM_WORDS[kind] ?? upper(kind.replace(/-/g, " "));

/** Kinds whose strength is a peak wind, m/s (`WeatherSystem::strength`). */
const WINDY = ["cyclone", "tropical-cyclone", "oval", "dark-spot", "string", "outbreak", "cyclone-ring", "polygon-jet"];
/** Kinds sized from the centre out; every other world's storm is sized across. */
export const stormWidthKm = (s: Pick<StormMark, "size_km">, giant: boolean): number => (giant ? s.size_km : 2 * s.size_km);

const POINTS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;
/** "from the north-west" of a bearing the wind comes from. */
export const fromWords = (deg: number): string => `from the ${POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]}`;

const ZERO_C = constant("T0C");
const length = (m: number) => say(m, "length", undefined, { sig: 2, source: "typed" }).text;
const speed = (v: number) => say(v, "speed", { class: "site" }, { sig: 2, source: "typed" }).text;
/** Rain and snow, in millimetres as every rain gauge has it. */
const depth = (m: number) => say(m, "length", { what: "fall" }, { sig: 2, source: "typed" }).text;
/** To the degree: the air at a spot is no steadier than that. */
const warmth = (k: number) => {
  const c = Math.round(k - ZERO_C);
  return say(c + ZERO_C, "temperature", { class: "site" }, { sig: Math.max(1, String(Math.abs(c)).length), source: "typed" }).text;
};
const share = (x: number) => say(x, "share", undefined, { sig: 2, source: "typed" }).text;
const DAY_S = constant("day");

/**
 * A wait in the world's own days, or in plain hours and days where its day is longer than the wait or never ends.
 */
export function waitWords(days: number, solar_day_days: number | undefined): string {
  const own = solar_day_days && solar_day_days > 0 ? days / solar_day_days : 0;
  if (own >= 1) {
    const n = Math.round(own * 2) / 2;
    // A day within a hundredth of a standard one needs no "local".
    const local = Math.abs(solar_day_days! - 1) < 0.01 ? "" : "local ";
    return `${sayNumber(n, 2)} ${local}${n === 1 ? "day" : "days"}`;
  }
  return say(days * DAY_S, "time", undefined, { sig: 2, source: "typed" }).text;
}

/** "Methane rain", "Snow": what falls by its own name; water needs none. */
export function fallingName(falling: string, of: string): string {
  const what = falling.replace(/-/g, " ");
  return upper(!of || of === "water" ? what : `${of} ${what}`);
}

/** The kernel's cloud and haze kinds that do not read as words by themselves. */
const CLOUD_WORDS: Readonly<Record<string, string>> = { cap: "Cap cloud", deck: "Cloud deck" };
const AIR_WORDS: Readonly<Record<string, string>> = { chromophore: "coloured haze", "titan-tholin": "tholin haze", spray: "sea spray" };

/** Near enough to hear and to matter, km. */
const NEAR_KM = 10;

/** What a share of cloud over one place looks like from under it. */
function overheadWords(over: number): string {
  if (over < 0.05) return "open sky";
  if (over > 0.95) return "covered";
  return `about ${share(Math.max(0.1, Math.min(0.9, Math.round(over * 10) / 10)))} cloud`;
}

function nowLines(p: PlaceWeather, over: number | null): WeatherLine[] {
  const n = p.now;
  const air = n.pressure_bar > 0;
  const out: WeatherLine[] = [
    { id: "temperature", label: "Temperature", says: warmth(n.temperature_k), more: "At this height, day and night together, with today's weather on it." },
    { id: "pressure", label: "Air", says: air ? say(n.pressure_bar * sheetUnitFactor("bar"), "pressure").text : "none" },
  ];
  if (!air) return out;
  const gusts = n.gustiness >= 0.6 ? ", gusting hard" : n.gustiness >= 0.3 ? ", gusty" : "";
  out.push({ id: "wind", label: "Wind", says: n.wind_m_s < 0.5 ? "still" : `${speed(n.wind_m_s)} ${fromWords(n.wind_from_deg)}${gusts}` });
  const gone = n.falls?.kind === "virga" ? n.falls.way?.dries_m : undefined;
  const left_as = gone !== undefined && (n.falls!.way!.rows[0]?.flake ?? 0) > 0.5 && n.falls!.way!.melts_m === undefined ? "snow" : "rain";
  if (gone !== undefined) out.push({ id: "falling", label: "Falling", says: `Virga: ${fallingName(left_as, n.falling_of).toLowerCase()} that dries up ${length(gone)} above the ground`, more: "It falls out of the cloud in streaks and is gone before it lands: the air under the cloud is too dry, and the way down too long." });
  else if (n.falling !== "none" && n.falling_mm_day > 0) out.push({ id: "falling", label: "Falling", says: `${fallingName(n.falling, n.falling_of)}, ${depth(n.falling_mm_day / 1000)} a day`, more: "As depth of liquid." });
  if (!n.clouds.length) out.push({ id: "cloud", label: "Cloud", says: "clear sky" });
  for (const [i, c] of n.clouds.entries()) {
    const deck = `${c.base_m > 1 ? length(c.base_m) : "the ground"} to ${length(c.top_m)} up`;
    out.push({ id: `cloud-${i}`, label: i ? "" : "Cloud", says: `${CLOUD_WORDS[c.kind] ?? upper(c.kind.replace(/-/g, " "))} over ${share(c.cover)} of the area, from ${deck}`, more: `Made of ${c.of}. The share is the average over the wide area round here; one place in it may stand under a gap or under a bank.` });
  }
  // The sky as drawn over this very place, where a picture of it is laid.
  if (over !== null && (n.clouds.length || over >= 0.05)) out.push({ id: "overhead", label: "Overhead", says: overheadWords(over), more: "The cloud over this very place now, as the picture draws it. Thin cloud high over thicker cloud is not counted." });
  const air_of = new Map<string, number>();
  for (const a of n.in_the_air) {
    const k = AIR_WORDS[a.kind] ?? a.kind.replace(/-/g, " ");
    air_of.set(k, (air_of.get(k) ?? 0) + a.optical_depth);
  }
  // Thinner than a twentieth of the light and nobody would notice it.
  const airborne = [...air_of].filter(([, tau]) => tau >= 0.05).sort((a, b) => b[1] - a[1]);
  if (airborne.length) {
    const words = airborne.map(([kind, tau]) => `${tau >= 1 ? "thick" : tau >= 0.3 ? "some" : "a little"} ${kind}`).join(", ");
    out.push({ id: "airborne", label: "In the air", says: words[0]!.toUpperCase() + words.slice(1), more: `Optical depth: ${airborne.map(([kind, tau]) => `${kind} ${sayNumber(tau, 2)}`).join(", ")}.` });
  }
  out.push({ id: "visibility", label: "You can see", says: length(n.visibility_km * 1000) });
  const flashes = n.flashes_m2_s * Math.PI * (NEAR_KM * 1000) ** 2;
  // Rarer than one a day nearby is no weather to speak of.
  if (flashes * DAY_S >= 1) out.push({ id: "lightning", label: "Lightning", says: `a flash within ${length(NEAR_KM * 1000)} about every ${say(1 / flashes, "time", undefined, { sig: 2, source: "typed" }).text}` });
  return out;
}

function seaLines(p: PlaceWeather): WeatherLine[] {
  const s = p.sea;
  if (!s || !num(s.wave_m)) return [];
  // A bulge that stands still (a moon that keeps one face to its planet) has no period, and is no tide.
  const tide = (s.tides?.by ?? []).reduce((a, b) => a + (num(b.range_m) && num(b.period_h) ? b.range_m : 0), 0);
  return [
    { id: "waves", label: "Waves", says: `${length(s.wave_m)} high, one every ${say(s.period_s, "time", undefined, { sig: 2, source: "typed" }).text}`, ...(s.liquid ? { more: `A sea of ${s.liquid}, under this wind.` } : {}) },
    ...(tide >= 0.01 ? [{ id: "tide", label: "Tide", says: `${length(tide)} between high and low`, more: "When every pull lines up." }] : []),
  ];
}

const AXIS_WORDS: Readonly<Record<string, readonly [string, string]>> = {
  tsurf: ["too cold", "too hot"],
  pressure: ["too little air", "too much pressure"],
  pp_o2: ["too little oxygen", "too much oxygen"],
  pp_co2: ["too little carbon dioxide", "too much carbon dioxide"],
  gravity: ["too light", "too heavy"],
  dose: ["", "too much radiation"],
};

/** Why the outside is no easier: "too cold and too little air". */
function whyWords(why: OutsideHere["why"]): string {
  const said = why.map((w) => (w.axis === "gas" ? "nothing to stand on" : w.value !== null && w.needs !== null ? (AXIS_WORDS[w.axis]?.[w.value < w.needs ? 0 : 1] ?? w.label) : w.label)).filter(Boolean);
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said[said.length - 1]}` : (said[0] ?? "");
}

/** `hour`: the local hour in view, or null for an answer that holds all day. */
function outsideWords(all: OutsideHere | undefined, hour: number | null): WeatherWords["outside"] {
  const o = (hour !== null && all?.hour?.length ? all.by_hour?.[atHour(all.hour, hour)] : null) ?? all;
  if (!o || !num(o.steps)) return null;
  const why = whyWords(o.why ?? []);
  // The scheme's own order: the easiest class needs no gear, the last people can go out in is a suit, then a habitat.
  const left = o.steps - o.steps_from_easiest;
  const level: OutsideLevel = o.steps_from_easiest === 0 ? "safe" : left <= 1 ? "deadly" : left === 2 ? "suit" : "gear";
  const head = level === "safe" ? "Safe outside" : level === "gear" ? `Safe with ${/^[aeiou]/.test(o.name ?? "") ? "an " : /apparatus/.test(o.name ?? "") ? "" : "a "}${o.name}` : level === "suit" ? "Safe in a suit" : "Not survivable outside, even in a suit";
  const not = o.not_counted?.length ? ` Not counted: ${o.not_counted.join(", ")}, wind.` : " Not counted: wind.";
  const when = !all?.hour ? "" : o === all ? " Judged at the hardest hour of the day." : " Judged at this hour: the ground's heat changes it through the day.";
  return { level, says: head, why, more: `${o.summary ?? "Nowhere to stand, inside a habitat or out."}${when}${not}` };
}

/** A storm's own figures: how wide it is and its winds. */
export function stormSays(s: Pick<StormMark, "kind" | "size_km" | "strength">, giant: boolean): string {
  const wide = `${length(stormWidthKm(s, giant) * 1000)} across`;
  if (WINDY.includes(s.kind) && s.strength > 0) return `${wide}, winds to ${speed(s.strength)}`;
  if (s.kind === "plume" && s.strength > 0) return `${wide}, ${length(s.strength * 1000)} high`;
  return wide;
}

function comingLines(p: PlaceWeather): WeatherWords["coming"] {
  if (!p.coming) return null;
  const wait = (d: number) => waitWords(d, p.solar_day_days);
  return p.coming.map((s) => {
    const wind = WINDY.includes(s.kind) && s.strength > 0 ? `, adding up to ${speed(s.strength)} of wind` : "";
    const gone = s.until_days;
    const when = s.here ? (gone === undefined ? "here now, and staying" : `here now, gone in ${wait(gone)}`) : `arrives in ${wait(s.in_days)}${gone === undefined ? "" : `, stays ${wait(gone - s.in_days)}`}`;
    return { id: s.id, here: s.here, label: stormName(s.kind), says: `${when}${wind}`, more: s.why };
  });
}

const SEASONS = ["Spring", "Summer", "Autumn", "Winter"] as const;

/** The usual year in its four quarters, named for the hemisphere the place is in. */
function yearLines(p: PlaceWeather): WeatherWords["year"] {
  const y = p.year;
  if (!y?.length) return null;
  const t = y.map((s) => s.temperature_k);
  const range = (v: number[]) => {
    const [lo, hi] = [Math.round(Math.min(...v)), Math.round(Math.max(...v))];
    return lo === hi ? warmth(lo) : `${warmth(lo)} to ${warmth(hi)}`;
  };
  const wet = (v: { falling_mm_day: number }[]) => {
    const mm = v.reduce((a, s) => a + s.falling_mm_day, 0) / v.length;
    return mm >= 0.05 ? `, ${depth(mm / 1000)} a day` : "";
  };
  if (Math.max(...t) - Math.min(...t) < 1) return [{ id: "all", label: "All year", says: `about ${warmth(t[0]!)}${wet(y)}`, now: true }];
  const q = Math.max(1, y.length / 4);
  return SEASONS.map((_, k) => {
    const part = y.slice(Math.floor(k * q), Math.max(Math.floor(k * q) + 1, Math.floor((k + 1) * q)));
    const name = SEASONS[(k + (p.lat_deg < 0 ? 2 : 0)) % 4]!;
    return { id: name.toLowerCase(), label: name, says: `${range(part.map((s) => s.temperature_k))}${wet(part)}`, now: p.season !== undefined && Math.floor(p.season / q) === k };
  });
}

/** Near enough for a new crater to matter, km. */
const IMPACT_NEAR_KM = 100;
const YEAR_S = constant("yr_julian");
const long = (s: number) => say(s, "time", undefined, { sig: 2, source: "typed" }).text;

/** Speeds in space, where a metre a second is no use. */
const fast = (v: number) => `${sayNumber(v / 1000, 2)} km/s`;

/** The entry of an evenly told day at a local hour (0 to 24). */
const atHour = (v: readonly number[], hour: number): number => v[Math.round((hour / 24) * v.length) % v.length]!;

/** The bare ground's temperature where there is no air, K: at a local hour, or its mean over the day and night. Null where there is air. */
export function bareGroundK(p: PlaceWeather | null | undefined, hour: number | null = null): number | null {
  const t = p?.airless?.ground_k;
  if (!t?.length) return null;
  return hour !== null ? atHour(t, hour) : t.reduce((a, x) => a + x, 0) / t.length;
}

/** What it is like on bare ground: its heat and light at this hour (`hour` null: no hour is in view), and what falls on it. */
function bareLines(p: PlaceWeather, a: AirlessHere, hour: number | null): WeatherLine[] {
  const [low, high] = [Math.min(...a.ground_k), Math.max(...a.ground_k)];
  const turns = !!p.solar_day_days;
  const out: WeatherLine[] = [];
  const why = "The ground itself: with no air there is nothing else to take the temperature of. Worked out from the sunlight on it, the heat it soaks up and what it glows back.";
  if (hour !== null || !turns) out.push({ id: "ground", label: "Ground", says: `${warmth(atHour(a.ground_k, hour ?? 0))}${turns ? " at this hour" : ", always"}`, more: why });
  if (turns) out.push({ id: "ground-day", label: "Its day", says: `${warmth(low)} at its coldest, ${warmth(high)} at its hottest, over ${long(p.solar_day_days! * DAY_S)}`, more: why });
  const sun = hour !== null || !turns ? atHour(a.sun_w_m2, hour ?? 0) : Math.max(...a.sun_w_m2);
  const bright = say(sun, "light", undefined, { reading: "si", sig: 2, source: "typed" }).text;
  out.push({ id: "sunlight", label: "Sunlight", says: sun < 1 ? "none now" : hour === null && turns ? `${bright} on level ground at its brightest` : `${bright} on level ground` });
  out.push({ id: "pressure", label: "Air", says: p.now.pressure_bar > 0 ? `an exosphere: ${say(p.now.pressure_bar * sheetUnitFactor("bar"), "pressure").text}` : "none" });
  if (a.belts_of) out.push({ id: "dose", label: "Radiation", says: `inside ${a.belts_of}'s radiation belts`, more: "The dose they give on the ground is not worked out here yet." });
  else if (num(a.dose_sv_s)) out.push({ id: "dose", label: "Radiation", says: `${sayNumber(a.dose_sv_s * DAY_S * 1000, 2)} mSv a day on open ground`, more: "Cosmic rays, all the time. The star's storms come on top; how much they add is not worked out yet." });
  if (a.wind) {
    const by = a.wind.kept_off_by;
    out.push({ id: "star-wind", label: "Star's wind", says: `${fast(a.wind.speed_m_s)}, ${by ? `held off by ${by === "its own" ? "the world's own" : `${by}'s`} magnetic field` : "straight onto the ground"}` });
  }
  if (a.dust) out.push({ id: "dust", label: "Falling", says: `dust from space at ${fast(a.dust.speed_m_s)}, ${sayNumber(a.dust.kg_m2_s * YEAR_S * 1e9, 2)} g a year on each square kilometre` });
  if (a.craters && a.craters.per_km2_s > 0) {
    const every = 1 / (a.craters.per_km2_s * Math.PI * IMPACT_NEAR_KM ** 2);
    out.push({ id: "impacts", label: "Impacts", says: `a new crater ${length(a.craters.from_m)} or more across within ${length(IMPACT_NEAR_KM * 1000)}, about every ${long(every)}`, more: "The rate its own impact history runs at now, the one its craters were drawn from." });
  }
  return out;
}

/** The star's storms on their way within the days looked ahead, and what each does to this ground. */
function starStormLines(p: PlaceWeather, a: AirlessHere): { coming: WeatherWords["coming"]; calm: string } {
  if (!a.storms) return { coming: null, calm: "" };
  const ahead = p.ahead_days ?? 0;
  const wait = (d: number) => waitWords(d, p.solar_day_days);
  const by = a.wind?.kept_off_by;
  const does = by
    ? `${by === "its own" ? "The world's own" : `${by}'s`} magnetic field takes the brunt of it.`
    : "Radiation warning: nothing shields this ground. It strikes the bare ground and knocks atoms loose into the exosphere.";
  const coming = a.storms
    .filter((s) => s.in_days <= ahead)
    .map((s, i) => ({
      id: `star-storm-${i}`,
      here: s.in_days <= 0,
      label: "Storm from the star",
      says: `${s.in_days <= 0 ? "here now" : `arrives in ${wait(s.in_days)}`}, at ${fast(s.speed_m_s)}. ${does}`,
      more: `Gas thrown out with a flare of ${sayNumber(s.flare_j, 2)} J, whose light gets here ${long(s.warning_s)} before it.`,
    }));
  const next = a.storms.find((s) => s.in_days > ahead);
  return { coming, calm: `No storm from the star in the next ${wait(ahead)}${next ? `; the next arrives in ${wait(next.in_days)}` : " or the year after"}.` };
}

/** What the card says when no storm is on its way; on a world where it seldom rains, also where the next one is. */
function calmWords(p: PlaceWeather): string {
  const none = `No storm in the next ${waitWords(p.ahead_days ?? 0, p.solar_day_days)}.`;
  const s = p.storm_away;
  if (!s) return none;
  if (s.in_days <= 0 && p.now.falls) return "It seldom rains on this world, and then hard. The storm here is today's.";
  const at = `${Math.abs(s.lat_deg)}° ${s.lat_deg < 0 ? "south" : "north"}, ${Math.abs(s.lon_deg)}° ${s.lon_deg < 0 ? "west" : "east"}`;
  const when = s.in_days <= 0 ? "is today" : `comes in ${waitWords(s.in_days, p.solar_day_days)}`;
  return `It seldom rains on this world, and then hard. The nearest storm ${when}, ${length(s.away_km * 1000)} away at ${at}.`;
}

/** The card's words for a place. `hour`: the local hour in view, 0 to 24, where the screen has one (bare ground's heat follows it). `over`: the share of the sky over the place that the cloud drawn hides, where one is drawn. */
export function weatherWords(p: PlaceWeather, hour: number | null = null, over: number | null = null): WeatherWords {
  const outside = outsideWords(p.outside, hour);
  const a = p.airless;
  if (a?.ground_k?.length) {
    const h = a.hottest_through_year_k;
    const year = h && h[1] - h[0] >= 1 ? [{ id: "hottest", label: "Hottest hour", says: `${warmth(h[0])} to ${warmth(h[1])}`, now: false }] : null;
    return { title: "Star weather", now: bareLines(p, a, hour), sea: [], outside, ...starStormLines(p, a), year };
  }
  return { title: "Weather", now: nowLines(p, over), sea: seaLines(p), outside, coming: comingLines(p), calm: calmWords(p), year: yearLines(p) };
}

/**
 * The air (or, with none, the bare ground) outside, for the box over the picture: this place's own as its card says it,
 * else the whole world's, said to be its average. The box said the world's mean as if it were the air at the door.
 */
export function outsideFigures(p: PlaceWeather | null, world: { t_k: number; pressure_bar: number }, hour: number | null = null): string {
  const ground = bareGroundK(p, hour);
  if (ground !== null) return `no air, ground ${warmth(ground)}`;
  const bar = p ? p.now.pressure_bar : world.pressure_bar;
  const air = bar > 0 ? say(bar * sheetUnitFactor("bar"), "pressure").text : "no air";
  const k = p ? p.now.temperature_k : world.t_k;
  return k > 0 ? `${air}, ${warmth(k)}${p ? "" : " on average over the world"}` : air;
}

/** "12.3° N, 45.6° W". */
export function latLonWords(lat: number, lon: number): string {
  const d = (x: number) => sayNumber(Math.abs(x), 3, { decimals: 1 });
  const l = ((((lon + 180) % 360) + 360) % 360) - 180;
  return `${d(lat)}° ${lat < 0 ? "S" : "N"}, ${d(l)}° ${l < 0 ? "W" : "E"}`;
}

/** Where a storm is on a day: between its track's points, or where the kernel read a giant's (its track is coarse). */
export function stormAt(s: StormMark, day: number, giant: boolean): { lat: number; lon: number } {
  const t = s.track ?? [];
  if (giant || !t.length) return { lat: s.lat_deg, lon: s.lon_deg };
  const wrap = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
  const i = t.findIndex((p) => p[0] >= day);
  if (i === 0) return { lat: t[0]![1], lon: t[0]![2] };
  if (i < 0) return { lat: t[t.length - 1]![1], lon: t[t.length - 1]![2] };
  const [a, b] = [t[i - 1]!, t[i]!];
  const f = (day - a[0]) / Math.max(1e-12, b[0] - a[0]);
  return { lat: a[1] + (b[1] - a[1]) * f, lon: wrap(a[2] + wrap(b[2] - a[2]) * f) };
}

/** The storms worth a mark: named weather, not a GM's order nor a feature centred on the pole itself. */
export const stormMarks = (systems: readonly StormMark[]): StormMark[] => systems.filter((s) => !s.kind.startsWith("order-") && Math.abs(s.lat_deg) < 89.9);

/** The pressed storm for the card: its size and winds, and where it is heading. */
export function stormCard(s: StormMark, day: number, giant: boolean, solar_day_days?: number): { name: string; says: string; track: string; why: string } {
  const now = stormAt(s, day, giant);
  const next = giant ? now : stormAt(s, Math.min(day + 1, s.ends), giant);
  const k = Math.PI / 180;
  const east = ((((next.lon - now.lon + 180) % 360) + 360) % 360 - 180) * Math.cos(now.lat * k);
  const north = next.lat - now.lat;
  const heads = Math.hypot(east, north) > 0.5 ? `Heading ${fromWords(Math.atan2(east, north) / k).slice("from the ".length)}` : "Keeping its place";
  const left = s.ends - day;
  // One that outlasts anything a table plays through has no end worth saying.
  const ends = left > 0 && left < 3650 ? `, over in ${waitWords(left, solar_day_days)}` : "";
  return { name: stormName(s.kind), says: stormSays(s, giant), track: `${giant && !ends ? "Long lived" : `${heads}${ends}`}.`, why: s.why };
}
