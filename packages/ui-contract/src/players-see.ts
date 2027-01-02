// What one role is really told by a send (Alex's table test, 27 Dec 2026). The board routes the GM's own view; before it
// leaves the GM's machine everything in it that names a thing is checked against what that role knows (the kernel's
// `scene` for its audience, the one knowledge system), and a thing it does not know is left out. The same reads say in
// words when a role would get next to nothing, so the Switchboard never says "Showing Samsa" of an empty picture.
import { fact, isName, type PlayerScene } from "./player-scene.ts";
import { landingTitle, ORBIT_SCREEN, type LandingShow } from "./landing.ts";
import { toldDams, type Groundwork } from "./groundworks.ts";
import type { PartyShip } from "./party.ts";
import type { Shown, ShownPlace } from "./seat.ts";
import { EVERYONE, membersOf } from "./access.ts";

/** A scene as one audience is given it, or null while it is being read. */
export type Look = (audience: string, scope: string) => PlayerScene | null;

/** What a thing was called before the game master renamed it: words written then may still say so. */
export type Formerly = (address: string) => readonly string[];

/** The ground worked on a world as one audience is told of it (kernel `groundworks_on`), or null while it is being read. */
export type WorksOf = (audience: string, world: string, at_s?: number) => Groundwork[] | null;

const has = (s: PlayerScene, address: string) => s.subjects.some((x) => x.address === address);

/**
 * Is this a thing `audience` may hear of: true, false when only the GM knows of it, null while it is being asked. What
 * the GM's own scene does not hold either (a galaxy, a place on no list) is nobody's secret.
 */
export function maySee(look: Look, audience: string, scope: string, address: string): boolean | null {
  if (audience === "gm" || !address.startsWith("u:")) return true;
  const here = look(audience, scope);
  if (!here) return null;
  if (has(here, address)) return true;
  const gm = look("gm", address);
  const own = look(audience, address);
  if (!gm || !own) return null;
  return !has(gm, address) || has(own, address);
}

/**
 * Does the name a landing's site goes by, or do the words sent with it (`said`: its title, its photograph's), speak of
 * something on that world this audience has not been shown? A site takes the name of what was picked there ("Sallow
 * Wreck", "Beside Sallow Wreck", the set a pad is part of), so any name holding the other counts, and so does a name the
 * thing went by before it was renamed. Null while it is being asked.
 */
function siteTells(look: Look, audience: string, land: LandingShow, said: readonly (string | undefined)[], formerly: Formerly): boolean | null {
  const label = (land.site?.label ?? "").toLowerCase();
  const words = [label, ...said.map((w) => (w ?? "").toLowerCase())].filter(Boolean);
  if (!words.length) return false;
  const gm = look("gm", land.body);
  const own = look(audience, land.body);
  if (!gm || !own) return null;
  return gm.subjects.some(
    (s) =>
      !has(own, s.address) &&
      [...s.facts.map((f) => (isName(f.field) && typeof f.value === "string" ? f.value : "")), ...formerly(s.address)].some((called) => {
        const name = called.toLowerCase();
        return !!name && (words.some((w) => w.includes(name)) || (!!label && name.includes(label)));
      }),
  );
}

/**
 * A send as one audience may have it: null while what it knows is being asked. The worked ground a landing carries is
 * what the table was told of when it was made up; `works` reads what this audience is told of now, so a thing shown or
 * hidden since takes its ground with it. Without `works` they have the ground as it was.
 */
export function forAudience(s: Shown, audience: string, look: Look, works: WorksOf = () => [], formerly: Formerly = () => []): Shown | null {
  if ("off" in s || audience === "gm") return s;
  let asking = false;
  const ok = (address: string | null | undefined) => {
    if (!address) return true;
    const r = maySee(look, audience, s.scope, address);
    if (r === null) asking = true;
    return r !== false;
  };
  // A place they know nothing in shows nothing at all, and does not say why. One they have found something in, but not
  // the place itself (fog of war: a world, not yet its star), is shown without its name.
  const placeOk = ok(s.scope);
  const landing = s.landing as unknown as LandingShow | undefined;
  const built = landing?.built?.filter((b) => ok(b.id));
  const worldOk = [s.selected, s.world, landing?.body].map(ok).every(Boolean);
  const cameraOk = ok(s.pose?.about);
  const table = landing?.works ?? [];
  const told = landing && worldOk ? works(audience, landing.body, landing.works_at_s) : table;
  const tells = landing && worldOk ? siteTells(look, audience, landing, [s.title, s.photo?.what], formerly) : false;
  if (!told || tells === null) asking = true;
  if (asking) return null;
  if (!placeOk && !look(audience, s.scope)?.subjects.length) return { off: true };
  let out: ShownPlace = s;
  if (!placeOk) {
    const { title: _title, photo: _photo, ...rest } = s;
    out = rest;
  }
  if (!worldOk || !cameraOk) {
    // The words, the camera and whatever was said of the thing go with it; the place round it stays.
    const { title: _title, pose: _pose, world: _world, site: _site, air: _air, ship: _ship, landing: _landing, screen: _screen, photo: _photo, ...rest } = out;
    out = { ...rest, selected: null };
  } else if (landing) {
    if (tells) {
      // Named by where it is; the photograph's words may name it too.
      const { photo: _photo, ...bare } = out;
      const site = { ...landing.site, label: "" };
      out = { ...bare, title: landingTitle({ ...landing, site }), landing: { ...(landing as object), site } as unknown as ShownPlace["landing"] };
    }
    const sameWorks = JSON.stringify(told) === JSON.stringify(table);
    if ((built && built.length !== landing.built!.length) || !sameWorks) {
      const { works: _works, dams, ...rest } = out.landing as unknown as LandingShow;
      const theirs = sameWorks ? dams : dams && toldDams(table, told!, dams);
      // Someone in a hollow this audience is not told of is over it, on the ground they have.
      const hollows = (w: readonly Groundwork[]) => w.filter((g) => g.shape.under).length;
      if (rest.pose?.below_m !== undefined && hollows(told!) < hollows(table)) {
        const { below_m: _below, ...pose } = rest.pose;
        rest.pose = pose;
      }
      out = { ...out, landing: { ...rest, ...(built ? { built } : {}), ...(told!.length ? { works: told } : {}), ...(theirs && Object.keys(theirs).length ? { dams: theirs } : {}) } as unknown as ShownPlace["landing"] };
    }
  }
  return out;
}

/**
 * The party's ship as one audience may have it: undefined while what they know is being asked. It is the table's own
 * ship, so its name goes; a place they have not been told of is told as the nearest place round it they have, and a
 * voyage or a flight that ends at one goes unsaid. Only what a players' screen reads goes, never the flight's sums.
 */
export function partyFor(p: PartyShip | null, audience: string, look: Look): PartyShip | null | undefined {
  if (!p || audience === "gm") return p;
  let asking = false;
  const ok = (address: string) => {
    const r = maySee(look, audience, address, address);
    if (r === null) asking = true;
    return r === true;
  };
  let at = p.at;
  while (at && !ok(at) && !asking) at = at.includes("/") ? at.slice(0, at.lastIndexOf("/")) : "";
  const { voyage: v, flight: f } = p;
  const voyage = !!v && [v.from, v.to].map(ok).every(Boolean);
  const flight = !!f && [f.from, ...f.stops].map(ok).every(Boolean);
  if (asking) return undefined;
  return {
    ship: p.ship,
    name: p.name,
    nav: p.nav,
    at,
    ...(voyage ? { voyage: { ...v! } } : {}),
    ...(flight ? { flight: { id: f!.id, ship: f!.ship, from: f!.from, stops: [...f!.stops], depart_s: f!.depart_s, arrive_s: f!.arrive_s, legs: [] } } : {}),
    ...(p.flight_controls ? { flight_controls: true } : {}),
  };
}

/** Nothing a send named reaches this audience? Used to say so to the GM. */
const leftOut = (sent: ShownPlace, got: Shown) => "off" in got || (!!sent.selected && !got.selected) || (!!sent.pose && !got.pose);

/** The fact that places a world on a players' chart. */
export const AXIS = "orbit.semi_major_axis";

/** Whether an audience can place anything round the star on the chart it is sent (PlayerChart reads the same fact). */
export function canPlaceWorlds(scene: PlayerScene): boolean {
  return scene.subjects.some((s) => {
    if (s.address === scene.scope) return false;
    const f = fact(s, AXIS);
    return typeof f?.value === "number" || !!f?.band;
  });
}

/**
 * What an audience gets of a send when it is less than the GM would think: one short clause for after its name, or null
 * when the picture arrives. `sent` is the send as the wire has it (its part and screen named).
 */
export function playersGet(sent: Shown, audience: string, look: Look, works?: WorksOf, formerly?: Formerly): string | null {
  if ("off" in sent || audience === "gm") return null;
  const got = forAudience(sent, audience, look, works, formerly);
  if (!got) return null;
  if (leftOut(sent, got)) return "they do not know what you picked, so it is left out";
  if ("off" in got || got.photo) return null;
  if (got.photo_withheld) return "the photograph is kept from them";
  if (got.landing) return null;
  if (got.screen === ORBIT_SCREEN) return got.selected ? null : "no world is picked, so they see none";
  if (got.screen || !got.part || !/\.(chart|system-3d)$/.test(got.part)) return null;
  const scene = look(audience, got.scope);
  if (!scene || canPlaceWorlds(scene)) return null;
  return scene.subjects.length > 1 ? "they know no orbits here yet, so they see the star alone" : "they know nothing here but the star";
}

/**
 * The one press that puts right what `playersGet` says: share with them what everyone has been shown, where that holds
 * all they lack; tell them of the things the send names; or tell them the orbits of what they know of already.
 */
export type SendFix = { do: "share" } | { do: "tell" | "orbits"; things: string[] };

/** Things whose orbit the GM's scene gives and this audience can't place, of those they know of. */
function unplaced(look: Look, audience: string, scope: string): string[] {
  const gm = look("gm", scope);
  const own = look(audience, scope);
  if (!gm || !own) return [];
  return gm.subjects.filter((s) => s.address !== scope && fact(s, AXIS) && has(own, s.address)).map((s) => s.address);
}

export function sendFix(sent: Shown, audience: string, look: Look): SendFix | null {
  if ("off" in sent || audience === "gm") return null;
  const landing = sent.landing as unknown as LandingShow | undefined;
  const named = [sent.scope, sent.selected, sent.world, landing?.body, sent.pose?.about].filter((a): a is string => !!a);
  const lacks = [...new Set(named)].filter((a) => maySee(look, audience, sent.scope, a) === false);
  const apart = !membersOf(audience).includes(EVERYONE);
  if (lacks.length) return apart && lacks.every((a) => maySee(look, EVERYONE, sent.scope, a)) ? { do: "share" } : { do: "tell", things: lacks };
  const scene = look(audience, sent.scope);
  if (!scene || canPlaceWorlds(scene)) return null;
  const table = apart && look(EVERYONE, sent.scope);
  if (table && canPlaceWorlds(table)) return { do: "share" };
  const things = unplaced(look, audience, sent.scope);
  return things.length ? { do: "orbits", things } : null;
}

/** Has this audience been told of everything a GM set down on a world? A picture taken on its ground may show any of it. */
export function knowsAllPlaced(look: Look, audience: string, world: string): boolean | null {
  if (audience === "gm") return true;
  const gm = look("gm", world);
  const own = look(audience, world);
  if (!gm || !own) return null;
  return gm.subjects.every((s) => has(own, s.address) || /^body:/.test(s.address.slice(s.address.lastIndexOf("/") + 1)));
}
