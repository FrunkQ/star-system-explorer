// Who may see and do what: the one permission check (architecture review row 14, 6 Dec 2026).
//
// The twin of the kernel's `crates/sse-core/src/access.rs`; both run the same cases (`tests/access/cases.json`), so
// they cannot drift. Every ask comes from a caller (the seat the session opened as), never from what a request names:
//   - an op needs "gm" (the game master only), "seat" (anyone at the table, shown through their own audience) or a
//     role ("fly", "plot", "scan", ...). The GM holds every role; a player holds the roles their seat lists. Crew roles
//     are new values, never new checks;
//   - `audienceFor` is the one rule for which audience a read is shown to;
//   - `sees` is the one rule for whether a note, holding or link is shown to a viewer.

/** The game master's audience and seat id: sees everything. */
export const GM = "gm";
/** The shared table's audience. An item for `everyone` is seen by every audience. */
export const EVERYONE = "everyone";
/** In a rule (a tag grant): every audience except the GM's. Never a seat's audience. */
export const PLAYERS = "players";
/**
 * Joins audiences into one (CN2): a screen that plays several roles sees as "cartographer+pilot" and knows whatever any
 * of them knows. Only a seat or a read names a joined audience; a view, a grant or a reveal is given to one member.
 */
export const JOIN = "+";
/** The audiences `audience` sees as: itself, or each one it joins. */
export const membersOf = (audience: string): string[] => audience.split(JOIN);
/** One audience that knows what any of these knows, each named once, in an order of its own. */
export const joinAudiences = (of: readonly string[]): string => [...new Set(of.flatMap(membersOf))].sort().join(JOIN);

/** The need any seat meets. */
export const NEED_SEAT = "seat";
/** The need only the GM meets. */
export const NEED_GM = "gm";

export type Authority = "gm" | "player";

/** Who is asking: the seat the session opened as. */
export interface Caller {
  seat: string;
  authority: Authority;
  audience: string;
  /** Roles the seat holds beyond "seat" (crew roles, later). */
  roles?: readonly string[];
}

export type Checked<T> = { ok: T } | { refused: string };

/**
 * Does the caller hold `need`? Only its authority and roles count, so a view can ask of its session's seat directly
 * (`holds(session.seat, "scout")`): a screen ability is a role value like any other.
 */
export function holds(caller: Pick<Caller, "authority" | "roles">, need: string): boolean {
  return caller.authority === "gm" || need === NEED_SEAT || (need !== NEED_GM && (caller.roles ?? []).includes(need));
}

/** Why `caller` may not send `op` (which needs `need`), or null. */
export function mayNot(caller: Caller, op: string, need: string): string | null {
  if (holds(caller, need)) return null;
  return need === NEED_GM ? `only the game master may ${op}` : `seat ${caller.seat} does not hold the role ${need} that ${op} needs`;
}

/**
 * The audience a read is shown to. The GM may look as any audience and, naming none, sees as the GM. A player sees
 * only as their own, whatever is named; naming another audience is refused, never widened.
 */
export function audienceFor(caller: Caller, asked?: string | null): Checked<string> {
  if (caller.authority === "gm") return { ok: asked ? asked : GM };
  if (!asked || asked === caller.audience) return { ok: caller.audience };
  return { refused: `seat ${caller.seat} sees as ${caller.audience}, not ${asked}` };
}

/** The writer an ask is recorded under: the GM may name one; a player's writes are always their own seat's. */
export function writerFor(caller: Caller, asked?: string | null): string {
  return caller.authority === "gm" ? asked || GM : caller.seat;
}

/** Why `a` cannot be an audience a view, grant or reveal is given to (one plain word, not the GM's, no dots), or null. */
export function badAudienceName(a: string): string | null {
  if (!a) return "an audience needs a name";
  if (a === GM || a === "all") return "the game master sees everything already";
  if (a === PLAYERS || a === "*") return `"${a}" means every player in a rule, not one audience`;
  if (!/^[a-z0-9_:-]+$/.test(a)) return `audience "${a}": lower-case letters, digits, '_', '-' and ':' only`;
  return null;
}

/** Why a seat with this authority may not see as this audience, or null. */
export function badSeatAudience(authority: Authority, audience: string): string | null {
  if (authority === "gm") return audience === GM ? null : `the game master's seat sees as "gm", not "${audience}"`;
  for (const a of membersOf(audience)) if (a !== EVERYONE && badAudienceName(a)) return badAudienceName(a);
  return null;
}

/** Does a rule written for `rule` (an audience, or "players") apply to `audience`? */
export function ruleApplies(rule: string, audience: string): boolean {
  return rule === audience || (rule === PLAYERS && audience !== GM);
}

/**
 * Is an item for `item` (audience names; ["everyone"] for the whole table, ["gm"] for the GM alone) at `tier` shown to
 * `viewer`, whose data view there shows `shown` tiers (null: no view applies)? The GM sees everything; an untiered item
 * goes wherever its audience does.
 */
export function sees(viewer: string, item: readonly string[], tier?: string | null, shown?: readonly string[] | null): boolean {
  if (viewer === GM) return true;
  if (!item.some((a) => a === EVERYONE || membersOf(viewer).includes(a))) return false;
  return tier == null ? true : !!shown && shown.includes(tier);
}

/** An item's audience as a list: a note's or holding's `audience` field ("everyone", "gm", or a list of names). */
export function audienceList(a: unknown): string[] {
  if (typeof a === "string") return [a];
  if (Array.isArray(a)) return a.filter((x): x is string => typeof x === "string");
  return [GM];
}
