// Automatic tags of the GM's own (TG10): what the campaign's own pack keeps for each, and what it is declared as.
// Apart from tags.ts so making.ts, which writes that pack, can read it without a loop.
import type { Json } from "./json.ts";

/** Where the campaign's own pack keeps them: rules any pack may carry, each holding its own tag's words. */
export const OWN_RULES = "tag_rules";
/** An automatic tag of the GM's own: the kernel reads the rule; the words beside it make its declaration. */
export interface OwnRule { id: string; tag: string; label: string; when: Json; applies_to?: string[]; colour?: string; group?: { id: string; label: string; about?: string; colour?: string; applies_to?: string[]; exclusive?: boolean } }
/** What the rules' tags are declared as, in the same pack (`withYours` writes it beside them). */
export function ownDeclarations(rules: readonly OwnRule[]): { groups: Json[]; tags: Json[] } | null {
  if (!rules.length) return null;
  const groups = new Map<string, Json>();
  for (const x of rules) if (x.group) groups.set(x.group.id, x.group as unknown as Json);
  return { groups: [...groups.values()], tags: rules.map((x) => ({ id: x.tag, label: x.label, source: "either", ...(x.group ? { group: x.group.id } : {}), ...(x.colour ? { colour: x.colour } : {}) }) as unknown as Json) };
}
