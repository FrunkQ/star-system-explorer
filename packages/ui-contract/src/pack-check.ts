// One way to check a pack and see its listing before it is published (store packs design 9.4, SP9). Pure: the caller
// reads the files. `scripts/pack.mjs` runs it on a folder under `store-packs/`, and `tests/ui/store-packs.test.ts`
// runs it on every one, so a folder with a missing file, or a pack the store would refuse, fails the checks.
// The store's own reader (Explorers `src/lib/v4/read.ts`) refuses the same things, in the same words where it can.
import { bundlePack, namedFiles } from "./pack-bundle.ts";
import { aboutOf, contentsKeys, isNeutralKey, labelOf, shelfWords, type PackAbout, type PackLabel } from "./pack-label.ts";
import type { PackDoc } from "./physics.ts";
import { outsideNamespace } from "./pack-layering.ts";

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

export interface PackFile {
  /** The document that goes on the store: the bundled folder, or the pack itself when it names no files. */
  pack: Json;
  /** The exact text that is uploaded (its sha256 is the store's fingerprint). */
  text: string;
  /** Files held, when it is a folder pack. */
  paths: string[];
  problems: string[];
}

/** The one file a pack folder gives: bundled when its `pack.json` names files, else `pack.json`'s own text. */
export function packFile(packText: string, read: (path: string) => Json | null, list: (dir: string) => string[]): PackFile {
  let pack: unknown;
  try {
    pack = JSON.parse(packText);
  } catch (e) {
    return { pack: null, text: "", paths: [], problems: [`pack.json is not JSON: ${(e as Error).message}`] };
  }
  if (!namedFiles(pack).length) return { pack: pack as Json, text: packText, paths: [], problems: [] };
  const b = bundlePack(pack, read, list);
  return { pack: b.pack, text: JSON.stringify(b.pack), paths: b.paths, problems: b.problems };
}

const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/;
const KINDS = ["base-physics", "physics", "universe", "game-system", "presentation", "suite"];
/** The pack contract version (crates/sse-pack PACK_FORMAT; handover/design/SSE4-pack-contract.md). */
export const PACK_FORMAT = "sse.pack/2";
/** The one pack id grammar, the kernel's `valid_id`: lowercase `a-z 0-9 -` segments joined by dots, two at least. */
export const validPackId = (id: unknown): id is string => typeof id === "string" && id.split(".").length >= 2 && id.split(".").every((p) => /^[a-z0-9-]+$/.test(p));
const validId = validPackId;
/** The top-level manifest fields the contract allows; anything else is refused (the kernel's deny_unknown_fields). */
export const MANIFEST_FIELDS = ["format", "id", "version", "kind", "requires", "suggests", "about", "kernel_range", "fictional", "replaces", "provides", "seed_namespace", "licence", "sources", "fudges", "reproduction"];

export interface PackCheck {
  /** What stops it loading or being listed. */
  problems: string[];
  /** What it would be better with; never stops it. */
  warnings: string[];
}

/** The checks the kernel and the store make on a manifest's shape (not the stack: `sse pack-info` resolves that). */
export function checkPack(pack: unknown): PackCheck {
  const problems: string[] = [];
  const warnings: string[] = [];
  const p = (pack ?? {}) as PackDoc;
  if (p.format !== PACK_FORMAT) problems.push(`its format is not "${PACK_FORMAT}"`);
  for (const k of Object.keys(p)) if (!MANIFEST_FIELDS.includes(k)) problems.push(`it has a field the pack contract does not know: ${k}`);
  if (!validId(p.id)) problems.push(`its id ${JSON.stringify(p.id)} is not a pack id (two or more parts like "maker.name", lower case)`);
  if (typeof p.version !== "string" || !SEMVER.test(p.version)) problems.push(`its version ${JSON.stringify(p.version)} is not a version number like 1.0.0`);
  if (!Array.isArray(p.kind) || !p.kind.length) problems.push("it says no kind");
  else for (const k of p.kind) if (!KINDS.includes(k)) problems.push(`it has a kind SSE4 does not know: ${k}`);
  if (typeof p.licence !== "string" || !p.licence.trim()) problems.push("it names no licence");
  for (const r of (p.requires ?? []) as unknown[]) {
    const x = r as { id?: unknown; range?: unknown };
    if (!validId(x?.id) || typeof x?.range !== "string") problems.push("a requirement is not an id and a version range");
  }
  if (!problems.length) {
    const outside = outsideNamespace(p);
    if (outside.length) problems.push(`it names entries outside its own namespace (${p.id.split(".")[0]}.): ${outside.slice(0, 5).join(", ")}${outside.length > 5 ? ` and ${outside.length - 5} more` : ""}`);
  }
  if (!problems.length) {
    const a = aboutOf(p);
    if (!a.title) warnings.push("it has no title, so the store shows its id (add about.title)");
    if (!a.summary) warnings.push("it has no summary (add about.summary)");
    const l = labelOf(p);
    if (l.added.length) warnings.push(`its contents also make it ${l.added.join(" and ")}; the card and the store say so`);
  }
  return { problems, warnings };
}

export interface Listing {
  id: string;
  version: string;
  title: string;
  summary?: string;
  maker?: PackAbout["maker"];
  licence: string;
  fictional: boolean;
  label: PackLabel;
  /** Shelves in words, main first. */
  shelves: string[];
  /** What it carries, by contents key. */
  contains: string[];
  requires: { id: string; range: string }[];
  suggests: { id: string; range: string }[];
  credits: PackAbout["credits"];
  /** Size of the uploaded file, bytes. */
  bytes: number;
}

/** The listing as the store would show it, from the file that would be uploaded. */
export function listingOf(pack: unknown, text: string): Listing {
  const p = pack as PackDoc;
  const a = aboutOf(p);
  const label = labelOf(p);
  const l: Listing = {
    id: p.id,
    version: p.version,
    title: a.title ?? p.id,
    licence: p.licence,
    fictional: !!p.fictional,
    label,
    shelves: label.shelves.map(shelfWords),
    contains: contentsKeys(p).filter((k) => !isNeutralKey(k)),
    requires: (p.requires ?? []) as Listing["requires"],
    suggests: (p.suggests ?? []) as Listing["suggests"],
    credits: a.credits,
    bytes: new TextEncoder().encode(text).length,
  };
  if (a.summary) l.summary = a.summary;
  if (a.maker) l.maker = a.maker;
  return l;
}
