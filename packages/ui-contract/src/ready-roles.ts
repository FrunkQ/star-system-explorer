// Ready-made roles (CN2; Alex, 1 Jan 2027: "pilot, cartographer and all the tools they can potentially get access to").
// A press on one makes an ordinary role: its name, its screen, what it knows, and a tag that fills its console, so a
// thing tagged "Destination" is on the pilot's screen with nothing more to set. All of it can be changed on the role's
// card afterwards. What it does at the table (`does`) is the access word its tools will ask for (access.ts `holds`).
import { sameTag, newTagId, type TagsRead } from "./tags.ts";
import type { SeatPlan } from "./seats.ts";

export interface ReadyRole {
  label: string;
  /** One line for the GM, on the button. */
  says: string;
  does: "fly" | "plot" | "scan";
  /** The shipped layout its screens open (layouts.ts); "" is the players' chart. */
  screen: string;
  /** The tag its console fills from. */
  tag: string;
}

export const READY_ROLES: readonly ReadyRole[] = [
  { label: "Pilot", says: "The system in 3D, and anything tagged Destination", does: "fly", screen: "players.bridge-3d.screen.json", tag: "Destination" },
  { label: "Cartographer", says: "The chart, and anything tagged Charted", does: "plot", screen: "", tag: "Charted" },
  { label: "Sensors", says: "The chart and its card, and anything tagged Contact", does: "scan", screen: "", tag: "Contact" },
];

/** The role at the table that does this job already, if one does, whatever it is called now. */
export const readyMade = (p: Pick<SeatPlan, "seats">, r: ReadyRole) => p.seats.find((s) => s.roles?.includes(r.does));

/** The id of the tag a ready-made role's console fills from: the campaign's own of that name, or the one it will have. */
export const readyTag = (tags: TagsRead | null, r: ReadyRole): string => {
  const t = tags ?? { things: {}, tags: [], groups: [], tiers: [] };
  return sameTag(t, r.tag)?.id ?? newTagId(t, r.tag);
};
