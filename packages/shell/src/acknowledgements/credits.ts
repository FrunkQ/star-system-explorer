// What the acknowledgements page reads: acknowledgements.json, written at every build by
// scripts/build-acknowledgements.mjs from the packs, NOTICE and the reference check's list.
export type Checked = "unchecked" | "confirmed" | "wrong citation" | "says something else" | "not found";

export interface Source {
  id: string;
  text: string;
  href?: string;
  status: Checked;
  /** The physics blocks that cite it. */
  blocks: string[];
  /** The other parts of SSE4 that rest on it. */
  parts: string[];
}
export interface BlockName { name: string; shown: string | null; /** A flow it sits in, so the app can open it. */ flow: string | null }
export interface Software { name: string; licence: string; url: string | null; text?: string; kernel?: boolean }
export interface Credits {
  papers: Source[];
  blocks: Record<string, BlockName>;
  notice: { text: string; licence?: string }[];
  packs: { name: string; licence: string; credits: { text: string; url?: string }[]; notice?: string }[];
  software: Software[];
}

/** Each result of a check, as the page says it. */
export const STATUS: Record<Checked, { label: string; means: string }> = {
  confirmed: { label: "Checked", means: "We found the paper and it says what we use it for." },
  unchecked: { label: "Not checked yet", means: "Cited as we were given it. Nobody has yet read it against what we use it for." },
  "not found": { label: "Could not check", means: "We looked, and could not read enough of it to say." },
  "wrong citation": { label: "Citation at fault", means: "The paper is real and fits, but our year, journal or link for it was wrong." },
  "says something else": { label: "Says otherwise", means: "The paper does not quite say what we used it for. It is on our list to put right." },
};
export const STATUS_ORDER: Checked[] = ["confirmed", "unchecked", "not found", "wrong citation", "says something else"];

const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The sources holding every word asked for (in the citation, or the name of a part or block it serves), in one state or any. */
export function find(credits: Credits, words: string, status: Checked | null, block: string | null = null): Source[] {
  const asked = fold(words).split(/\s+/).filter(Boolean);
  return credits.papers.filter((p) => {
    if (block && !p.blocks.includes(block)) return false;
    if (status && p.status !== status) return false;
    if (!asked.length) return true;
    const hay = fold([p.text, ...p.parts, ...p.blocks.map((b) => `${credits.blocks[b]?.name ?? ""} ${b}`)].join(" "));
    return asked.every((w) => hay.includes(w));
  });
}
