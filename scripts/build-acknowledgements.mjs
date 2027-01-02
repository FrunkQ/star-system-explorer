#!/usr/bin/env node
// What the acknowledgements page shows (packages/shell/acknowledgements.html), gathered at every build from what SSE4
// already keeps, so nobody writes a credit twice (Alex, 24 Dec 2026: "Yes build an acknowledgements page"):
//
//   NOTICE                         other people's work the app carries, with its licences
//   the packs                      each block's references, the parameters sheet's sources, each pack's credits
//   handover/citations/papers/     the reference check's list: which papers the code cites, and what checking each found
//   node_modules, third-party.json the fonts and libraries the app is built with
//
//   node scripts/build-acknowledgements.mjs OUT.json      write the page's data (scripts/build-shell.sh)
//   node scripts/build-acknowledgements.mjs --crates      list the kernel's Rust libraries again (needs cargo) into
//                                                         packages/shell/src/acknowledgements/third-party.json
//
// The status of a paper is the list's own and is never raised here: a citation joins the list by DOI or arXiv id, or by
// first author and year when neither side's ids disagree; anything not on the list is "unchecked".
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (p) => path.join(ROOT, p);
const read = (p) => fs.readFileSync(at(p), "utf8");
const json = (p) => JSON.parse(read(p));
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const CRATES = "packages/shell/src/acknowledgements/third-party.json";

// ---- Reading a citation -------------------------------------------------------------------------------------------

const DOI = /\b(10\.\d{4,9}\/(?:<[^\s<>"]{1,40}>|[^\s"<>\]\[{}|])+)/;
const ARXIV = /(?:arxiv\.org\/(?:abs|pdf)\/|arxiv[:\s]\s?)(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z]{2})?\/\d{7})/i;
const URL_ = /https?:\/\/[^\s"<>]+/;
const PARTICLE = /^(van der|van den|van|von|de la|de|del|le|du|da|dos|di|ten|ter) /;

export function cleanDoi(d) {
  d = d.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, "").replace(/[.,;:]+$/, "");
  while (d.endsWith(")") && d.split("(").length < d.split(")").length) d = d.slice(0, -1).replace(/[.,;:]+$/, "");
  return d.toLowerCase();
}

const fold = (s) => s.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[øØ]/g, "o").toLowerCase();

/** The list's name for a citation: first author's surname and the year (as scripts/citations.py makes it), or null. */
export function keyOf(text) {
  const m = /^(.{2,}?)(?:,?\s+et al\.?|,| and | & | \(?(?=1[6-9]\d\d|20[0-2]\d))/.exec(text.trim());
  const year = /(?<![\d-])(1[6-9]\d\d|20[0-2]\d)(?![\d-])/.exec(text.replace(/https?:\S+|10\.\d{4,9}\/\S+/g, ""));
  if (!m || !year) return null;
  const name = fold(m[1]).replace(PARTICLE, "").replace(/[^a-z]/g, "");
  return name ? name + year[1] : null;
}

/** One reference as `{ text, doi, arxiv, url }`, its ids lifted out of the words. */
export function readRef(r) {
  const o = typeof r === "string" ? { text: r } : r;
  const words = String(o.text ?? o.citation ?? o.label ?? o.title ?? "");
  const said = o.doi ?? DOI.exec(words)?.[1] ?? DOI.exec(String(o.url ?? ""))?.[1];
  const url = o.url ?? URL_.exec(words)?.[0].replace(/[.,;:)]+$/, "");
  const doi = said ? cleanDoi(said) : null;
  const arxiv = (ARXIV.exec(words) ?? ARXIV.exec(String(o.url ?? "")))?.[1]?.toLowerCase() ?? null;
  const text = tidy(words);
  return { text: /\p{L}{2}/u.test(text) && !/^10\.\d{4}/.test(text) ? text : "", doi, arxiv, url: url && !/doi\.org\//i.test(url) ? url : null };
}

/** One written reference can name several works ("Shakura and Sunyaev 1973; Poutanen et al. 2007, doi:..."): each apart,
 *  each keeping only the ids written beside it. An id given separately goes with the work `isOf` says it is; with none,
 *  nobody's, since a link to the wrong paper is worse than no link. */
export function readRefs(r, isOf = () => false) {
  const o = typeof r === "string" ? { text: r } : r;
  const words = String(o.text ?? "").split(/;\s+(?=\p{Lu}[\p{L}'’-]+(?:,| et al| and | \d{4})[^;]{0,160}?\b(?:1[6-9]|20)\d\d\b)/u);
  if (words.length < 2) return [readRef(o)];
  const works = words.filter((w) => !OWN.test(w));
  return works.map((text) => {
    const apart = readRef({ text });
    const given = !apart.doi && o.doi && (works.length === 1 || isOf(cleanDoi(o.doi), keyOf(apart.text)));
    return given ? { ...apart, doi: cleanDoi(o.doi) } : apart;
  });
}

/** SSE4's own words where a source would stand (a design note, a derivation, a stand-in): nobody's work to thank. */
const OWN = /\bSSE4\b|^A value recalled from textbooks/;

/** The citation's own words: links and ids go (the page links them), and so do the checker's marks. */
export function tidy(s) {
  return s
    .replace(/\[([^\]]+)\]\(https?:[^)]*\)/g, "$1")
    .replace(/\[v\/p[^\]]*\]/g, "")
    .replace(/[([]?\b(?:doi:?\s*|https?:\/\/(?:dx\.)?doi\.org\/)10\.\d{4,9}\/(?:<[^\s<>"]{1,40}>|[^\s"<>\]])+[)\]]?/gi, "")
    .replace(/\(?https?:\/\/[^\s"<>)]+\)?/g, "")
    .replace(/\s*\((?:handover|docs|scripts)\/[^)]*\)/g, "")
    .replace(/[([]?\barXiv:\s?[\w.\-/]+[)\]]?/gi, "")
    .replace(/,[^,;]*\bnot shown\b.*$|, no DOI shown.*$/s, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,;:.)])/g, "$1")
    .replace(/([,;:])[\s,;:.]*(?=[,;:.]|$)/g, "")
    .replace(/[\s,;:(]+$/, "")
    .trim();
}

/** Whether a check's "found" names the paper at all (some say only "none", or where it was looked for). */
const nameIn = (found, key) => fold(found).replace(/[^a-z0-9]/g, "").includes(/^[a-z]+/.exec(key)?.[0] ?? "\0") && /\d{4}/.test(found);

/** A list row's words when only prose was found beside it: the author and year stay, a sentence that follows goes. */
export function citeOnly(s) {
  const m = /^(.*?(?<!\d)(?:1[6-9]|20)\d\d[a-z]?\)?(?:\s*\([^()]*\))?)(.*)$/s.exec(s);
  return m && !/^\s*([,.;:]|doi|arXiv|https?)/i.test(m[2]) ? m[1] : s;
}

// ---- Where a paper is used ----------------------------------------------------------------------------------------

/** Words for the parts of the program and the packs, as the page names them. A part missing here is named by its folder. */
const PARTS = {
  "crates/sse-activity": "Magnetic fields and star activity", "crates/sse-atoms": "Physics blocks kept in code", "crates/sse-climate": "Climate",
  "crates/sse-cosmos": "Galaxies and the cosmic web", "crates/sse-field": "Fields in space", "crates/sse-formation": "How systems form",
  "crates/sse-gravity": "Strong gravity", "crates/sse-hazard": "Hazards", "crates/sse-kernel": "The kernel", "crates/sse-life": "Life",
  "crates/sse-light": "Light", "crates/sse-light-door": "Light", "crates/sse-nav": "Navigation", "crates/sse-nebula": "Nebulae",
  "crates/sse-place": "Placing worlds", "crates/sse-reference": "The data sheet", "crates/sse-sense": "Sensors", "crates/sse-sky": "The night sky",
  "crates/sse-small": "Small bodies", "crates/sse-surface": "The ground", "crates/sse-survey": "Finding planets", "crates/sse-time": "Orbits and ageing stars",
  "crates/sse-weather": "Weather", "crates/sse-codes": "World codes", "crates/sse-core": "The kernel", "crates/sse-logic": "Logic blocks",
  "crates/sse-resolve": "Working out worlds", "packages/renderer": "Drawing", "packages/shell": "The app", "packages/ui-contract": "The app",
  "packages/skins": "Colours", "packages/agents": "The agents", "packages/views": "The screens",
  "packs/base-atlas": "World classes", "packs/base-climate": "Climate", "packs/base-film": "How a landing is filmed", "packs/base-formation": "How systems form", "packs/base-cosmology": "Galaxies and the cosmic web", "packs/base-cosmos": "The home galaxy",
  "packs/base-life": "Life", "packs/base-light": "Light", "packs/base-manifest": "Crew and cargo", "packs/base-names": "Names", "packs/base-nav": "Navigation",
  "packs/base-parts": "Ship parts", "packs/base-physics": "Physics", "packs/base-place": "Placing worlds", "packs/base-reference": "The data sheet",
  "packs/base-ships": "Ships", "packs/base-small-bodies": "Small bodies", "packs/base-sol": "The Solar System", "packs/base-starters": "Measured star pairs",
  "packs/base-surface": "The ground", "packs/base-tech": "Future technology", "packs/base-time": "Orbits and ageing stars", "packs/base-weather": "Weather",
  "packs/traveller": "Traveller",
};
const part = (p) => {
  const k = p.split("/").slice(0, 2).join("/");
  return PARTS[k] ?? k.split("/")[1].replace(/^(sse|base)-/, "").replace(/-/g, " ");
};
/** A place in the shipped program: not a test, a design note, an epoch note, a store pack (those are
 *  not in the app), a quotation (it names its speaker where it shows) or the Traveller pack (its credits have their own part). */
const ships = (place) => /^(crates|packages|packs|worker)\//.test(place) && !/(^|[/_-])tests?([/._]|$)|\/epochs\/|\/fixtures\/|\/atlas\/notes\/|^packs\/traveller\//.test(place.split(" ")[0]);

/** Every block a pack holds, and every other reference in it: `block(atom)`, `other(ref)`. */
function walk(o, block, other) {
  if (Array.isArray(o)) return o.forEach((v) => walk(v, block, other));
  if (!o || typeof o !== "object") return;
  if (typeof o.id === "string" && Array.isArray(o.references) && o.outputs) return block(o);
  for (const [k, v] of Object.entries(o)) {
    if ((k === "references" || k === "sources") && Array.isArray(v)) {
      for (const r of v) if (typeof r === "string" ? k === "references" : r && typeof r.text === "string") other(r);
    } else walk(v, block, other);
  }
}

// ---- Gathering ----------------------------------------------------------------------------------------------------

export const packFiles = () => fs.readdirSync(at("packs")).sort(byText).map((p) => `packs/${p}/pack.json`).filter((f) => fs.existsSync(at(f)));

export function gatherPapers() {
  const list = fs.readdirSync(at("handover/citations/papers")).filter((f) => f.endsWith(".json")).sort(byText).map((f) => json(`handover/citations/papers/${f}`)).filter((p) => !p.gone);
  const byId = new Map();
  const byKey = new Map();
  for (const p of list) {
    for (const d of p.doi) byId.set(cleanDoi(d), p);
    for (const a of p.arxiv) byId.set(a.toLowerCase(), p);
    const base = p.key.replace(/(\d{4})[a-z]$/, "$1");
    byKey.set(base, [...(byKey.get(base) ?? []), p]);
  }
  /** The list's row for a reference, or null when none can be named for certain. */
  function onList(r) {
    const key = keyOf(r.text);
    const hit = (r.doi && byId.get(r.doi)) || (r.arxiv && byId.get(r.arxiv));
    // The list keeps every id written near a citation, so an id alone can name a neighbour: the author and year must agree.
    if (hit && (!key || hit.key.startsWith("doi:") || hit.key.replace(/(\d{4})[a-z]$/, "$1") === key)) return hit;
    const same = byKey.get(key ?? "") ?? [];
    // An id on both sides that differs is another paper by the same author in the same year.
    return same.length === 1 && !(r.doi && same[0].doi.length) ? same[0] : null;
  }

  const isOf = (doi, key) => !!key && byId.get(doi)?.key.replace(/(\d{4})[a-z]$/, "$1") === key;
  const entries = new Map();
  /** The entry a reference belongs to: the paper, or one of the papers a list row holds when it carries several DOIs. */
  function entry(r, p = onList(r)) {
    const doi = r.doi ?? null;
    const several = (p?.doi.length ?? 0) > 1;
    const id = p && !several ? p.key : (doi ?? r.arxiv ?? (p ? p.key : (keyOf(r.text) ? `${keyOf(r.text)}:` : "") + fold(r.text).replace(/[^a-z0-9]+/g, "-").slice(0, 60)));
    let e = entries.get(id);
    if (!e) {
      // A row holding several papers was checked as one of them: only the one its record names keeps the result.
      const mine = p && (!several || (doi && p.found.toLowerCase().includes(doi)));
      e = { id, texts: [], found: mine && p.status !== "not found" && nameIn(p.found, p.key) ? tidy(p.found) : "", doi, arxiv: r.arxiv ?? null, url: null, status: mine ? p.status : "unchecked", blocks: new Set(), parts: new Set() };
      // The DOI the check found wins: a wrong citation's own may be the fault.
      const right = mine && p.status !== "not found" ? DOI.exec(p.found)?.[1] : null;
      if (right) e.doi = cleanDoi(right);
      entries.set(id, e);
    }
    e.doi ??= doi;
    e.url ??= r.url;
    if (r.text) e.texts.push(r.text);
    return e;
  }

  const blocks = {};
  for (const f of packFiles()) {
    const provides = json(f).provides ?? {};
    walk(
      provides,
      (a) => {
        blocks[a.id] ??= { name: nameOf(a.id), shown: a.shown ?? null, flow: null };
        for (const r of [...a.references, ...(a.equation?.source ? [a.equation.source] : [])]) {
          for (const x of readRefs(r, isOf)) if (x.doi || (x.text && !OWN.test(x.text))) entry(x).blocks.add(a.id);
        }
      },
      (r) => {
        if (r.status === "authored") return;
        for (const x of readRefs(r, isOf)) if (x.doi || (x.text && !OWN.test(x.text))) entry(x).parts.add(part(f));
      },
    );
    for (const flow of provides.flows ?? []) for (const n of flow.nodes) if (blocks[n.atom]) blocks[n.atom].flow ??= flow.id;
  }
  // What the program's own code cites, and the packs' prose: only the check's list knows these.
  for (const p of list) {
    const places = p.places.filter(ships);
    if (!p.in_code || !places.length) continue;
    // Only ids written in the citation itself are linked; the row's others may belong to the paper beside it.
    const e = entry({ ...readRef(p.citation), text: readRef(citeOnly(p.citation)).text }, p);
    for (const w of places) {
      const block = w.split(" ")[1];
      if (blocks[block]) e.blocks.add(block);
      else e.parts.add(part(w));
    }
  }

  const papers = joined([...entries.values()], (k) => byKey.has(k)).map((e) => {
    const href = e.doi ? `https://doi.org/${e.doi}` : e.arxiv ? `https://arxiv.org/abs/${e.arxiv}` : e.url;
    return { id: e.id, text: e.found || best(e.texts) || e.doi || e.id, ...(href ? { href } : {}), status: e.status, blocks: [...e.blocks].sort(byText), parts: [...e.parts].sort(byText) };
  });
  // By author; a source that opens with a number, or is known only by its DOI, comes last.
  papers.sort((a, b) => Number(/^\d/.test(a.text)) - Number(/^\d/.test(b.text)) || byText(fold(a.text), fold(b.text)) || byText(a.id, b.id));
  return { papers, blocks };
}

// What a check said, strictest first: a fault found in a paper stands over any other word on it.
const WORDS = ["wrong citation", "says something else", "confirmed", "not found", "unchecked"];
/** One entry for each paper: two that share an author, a year and a DOI (or, with one DOI missing, their opening words) are one. */
function joined(entries, listed) {
  const out = [];
  const seen = new Map();
  // Named papers first, by DOI, so a bare DOI, or a sentence that names the paper late ("Stefan-Boltzmann law, e.g.
  // Rybicki and Lightman 1979"), joins the one it means.
  const named = new Map();
  const nameOfKey = (k) => [/^[a-z]+/.exec(k)?.[0], /\d{4}$/.exec(k)?.[0]];
  const saysName = (text, k) => nameOfKey(k).every((w) => w && fold(text).replace(/[^a-z0-9]/g, "").includes(w));
  for (const e of entries) {
    const text = e.found || best(e.texts);
    const key = keyOf(text);
    if (e.doi && key && listed(key)) named.set(e.doi, [...(named.get(e.doi) ?? []), { e, key }]);
  }
  for (const e of entries) {
    const text = e.found || best(e.texts);
    const key = keyOf(text);
    const names = key ? [e.doi && `${key} ${e.doi}`, `${key} ${fold(text).replace(/[^a-z0-9]/g, "").slice(0, 32)}`].filter(Boolean) : e.doi ? [`? ${e.doi}`] : [];
    const twin =
      names.map((n) => seen.get(n)).find((t) => t && t !== e && (!t.doi || !e.doi || t.doi === e.doi)) ??
      (e.doi && !(named.get(e.doi) ?? []).some((n) => n.e === e) ? (named.get(e.doi) ?? []).find((n) => !text || saysName(text, n.key))?.e : undefined);
    if (!twin) out.push(e);
    else {
      twin.found ||= e.found;
      twin.doi ??= e.doi;
      twin.arxiv ??= e.arxiv;
      twin.url ??= e.url;
      twin.texts.push(...e.texts);
      for (const b of e.blocks) twin.blocks.add(b);
      for (const w of e.parts) twin.parts.add(w);
      twin.status = WORDS.find((w) => w === twin.status || w === e.status) ?? "unchecked";
    }
    for (const n of names) if (!seen.has(n)) seen.set(n, twin ?? e);
  }
  // Two different works under one DOI: one of them was written beside the other's. The fuller citation keeps the link.
  const holds = new Map();
  for (const e of out) {
    if (!e.doi) continue;
    const other = holds.get(e.doi);
    const size = (x) => (x.found || best(x.texts)).length;
    if (!other) holds.set(e.doi, e);
    else if (size(other) >= size(e)) e.doi = null;
    else (holds.set(e.doi, e), (other.doi = null));
  }
  return out;
}

/** The fullest citation written anywhere, short of one that has grown into a paragraph. */
function best(texts) {
  const s = [...new Set(texts)].sort((a, b) => b.length - a.length || byText(a, b));
  return s.find((t) => t.length <= 240) ?? s.at(-1) ?? "";
}

const nameOf = (id) => {
  const w = id.split(".").at(-1).replace(/_/g, " ");
  return w[0].toUpperCase() + w.slice(1);
};

/** NOTICE's third-party part, one entry for each work: a paragraph starts one, an indented licence belongs to it. */
export function gatherNotice() {
  const [, body] = read("NOTICE").split(/Third-party material\n-+\n/);
  const out = [];
  for (const block of body.trim().split(/\n\s*\n/)) {
    const indented = block.startsWith("  ");
    const last = out.at(-1);
    if (indented && last) last.licence = [last.licence, block.replace(/^ {2}/gm, "")].filter(Boolean).join("\n\n");
    else out.push({ text: block.replace(/\s*\n\s*/g, " ") });
  }
  return out;
}

/** The credits each pack carries for work it draws on, and its publisher's notice. */
export function gatherPacks() {
  const out = [];
  for (const f of packFiles()) {
    const d = json(f);
    const o = d.provides?.other ?? {};
    const credits = [...(d.about?.credits ?? []), ...(o.credits ?? []), ...(o.palette?.credits ?? [])].map((c) => (typeof c === "string" ? { text: c } : { text: c.text, ...(c.url ? { url: c.url } : {}) }));
    const notice = o.notice?.text ?? d.about?.notice?.text;
    if (credits.length || notice) out.push({ name: part(f), licence: d.licence, credits, ...(notice ? { notice } : {}) });
  }
  return out;
}

/** The fonts and libraries in the page itself, each with the licence it ships with. */
export function gatherSoftware() {
  const mods = new Set([...Object.keys(json("package.json").dependencies ?? {}), "svelte"]);
  const npm = [...mods].sort(byText).map((m) => {
    const dir = `node_modules/${m}`;
    const p = json(`${dir}/package.json`);
    const file = fs.readdirSync(at(dir)).find((f) => /^licen[cs]e/i.test(f));
    const name = m.startsWith("@fontsource/") ? `${m.slice(12).split("-").map((w) => (w === "ibm" ? "IBM" : w[0].toUpperCase() + w.slice(1))).join(" ")} (font)` : m;
    return { name, licence: p.license, url: p.homepage ?? null, ...(file ? { text: read(`${dir}/${file}`).trim() } : {}) };
  });
  return [...npm, ...json(CRATES).crates.map((c) => ({ ...c, kernel: true }))];
}

export function gather() {
  return { ...gatherPapers(), notice: gatherNotice(), packs: gatherPacks(), software: gatherSoftware() };
}

// ---- The kernel's Rust libraries ----------------------------------------------------------------------------------

function listCrates() {
  const run = (...a) => execFileSync("cargo", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  const tree = run("tree", "--locked", "-p", "sse-wasm", "--target", "wasm32-unknown-unknown", "-e", "normal,no-proc-macro", "--prefix", "none", "-f", "{p}");
  const used = new Set(tree.split("\n").map((l) => l.split(" ").slice(0, 2).join(" ")));
  const meta = JSON.parse(run("metadata", "--locked", "--format-version", "1", "--filter-platform", "wasm32-unknown-unknown"));
  const crates = meta.packages
    .filter((p) => p.source && used.has(`${p.name} v${p.version}`))
    .map((p) => {
      // SSE4 takes the Apache-2.0 choice wherever one is offered; its text is the app's own LICENSE. Any other
      // licence asks for its words to be carried, so they are.
      const file = /Apache-2\.0/.test(p.license) && !/ AND /.test(p.license) ? null : fs.readdirSync(path.dirname(p.manifest_path)).filter((f) => /^(licen[cs]e|unlicense|copying)/i.test(f)).sort((a, b) => Number(/mit|unicode/i.test(b)) - Number(/mit|unicode/i.test(a)) || Number(/unicode/i.test(b)) - Number(/unicode/i.test(a)))[0];
      return { name: p.name, licence: p.license, url: p.repository ?? null, ...(file ? { text: fs.readFileSync(path.join(path.dirname(p.manifest_path), file), "utf8").trim() } : {}) };
    })
    .sort((a, b) => byText(a.name, b.name));
  fs.writeFileSync(at(CRATES), JSON.stringify({ about: "The Rust libraries compiled into the kernel, written by `node scripts/build-acknowledgements.mjs --crates`; run it when Cargo.lock gains or loses one.", crates }, null, 1) + "\n");
  console.log(`${crates.length} libraries in ${CRATES}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (out === "--crates") listCrates();
  else if (out) {
    const d = gather();
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(d));
    console.log(`acknowledgements: ${d.papers.length} sources for ${Object.keys(d.blocks).length} blocks, ${d.papers.filter((p) => p.status === "confirmed").length} checked`);
  } else {
    console.error("usage: node scripts/build-acknowledgements.mjs OUT.json | --crates");
    process.exit(2);
  }
}
