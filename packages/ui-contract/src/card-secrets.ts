// What a postcard gives away. A card is made on the game master's machine and opened by anyone, so before one is saved or
// sent it is held against what the table knows, with the same answers every other send is checked by (the kernel's
// `known_to`). While the campaign is shared the card goes as the players know it; before that it goes as the game
// master sees it, and they are told what in it only they know.
import { fieldLandmark, tableOf, type KnownTo } from "./known.ts";

/** Is this a thing players have not been told of, or, with a field, a fact kept from them on a thing they know? */
export type Hides = (address: string, field?: string) => Promise<boolean>;

/** What the table is not told, each thing asked once. A campaign that keeps no record of what players know hides nothing; any other question that fails is taken as hidden. */
export function tableHides(session: { knownTo(address: string, field?: string, at_s?: bigint): Promise<{ ok: true; value: KnownTo } | { ok: false; code: string; message: string }> }, at_s?: bigint): Hides {
  const asked = new Map<string, ReturnType<typeof session.knownTo>>();
  return async (address, field) => {
    if (!address.startsWith("u:")) return false;
    if (!asked.has(address)) asked.set(address, session.knownTo(address, undefined, at_s));
    const r = await asked.get(address)!;
    if (!r.ok) return r.code !== "no_data_views";
    const table = tableOf(r.value);
    if (!table) return false;
    // Being called it is less than being shown it: a card draws the thing, so only one they know in full goes.
    return field ? fieldLandmark(table, field) === "gm_only" : table.landmark !== "known";
  };
}

/** "Hail Mary, Blip-A and 3 more". */
export function someNames(names: readonly string[], most = 3): string {
  const all = [...new Set(names)];
  const said = all.length > most + 1 ? [...all.slice(0, most), `${all.length - most} more`] : all;
  return said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : (said[0] ?? "");
}

/** Does any of the card's own words speak of one of these? */
export function speaksOf(words: readonly (string | undefined)[], names: readonly string[]): string | null {
  const said = words.join("\n").toLowerCase();
  return names.find((n) => n.trim() && said.includes(n.trim().toLowerCase())) ?? null;
}
