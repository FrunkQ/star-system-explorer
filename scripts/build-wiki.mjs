// Fills the generated parts of the public wiki from the packs, so its lists never drift from what ships.
//   git clone https://github.com/FrunkQ/star-system-explorer.wiki.git ../wiki && node scripts/build-wiki.mjs ../wiki
// A page marks a generated part with <!-- gen:NAME --> and <!-- /gen -->; everything outside the marks is written by hand.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("say where the wiki is: node scripts/build-wiki.mjs <wiki folder>");
const other = (/** @type {string} */ file) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")).provides.other;

const forms = other("packs/base-ships/pack.json").built_forms.types;
const parts = other("packs/base-parts/pack.json");
const flown = other("store-packs/spaceflight-parts/pack.json").designs;

const cell = (/** @type {unknown} */ s) => String(s ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
const table = (/** @type {string[]} */ head, /** @type {unknown[][]} */ rows) =>
  [head, head.map(() => "---"), ...rows].map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n");
const said = (/** @type {number} */ v) => {
  if (v !== 0 && (Math.abs(v) >= 1e9 || Math.abs(v) < 1e-3)) {
    const [m, e] = v.toExponential(2).split("e");
    return `${Number(m)} × 10${[...String(Number(e))].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)] ?? "⁻").join("")}`;
  }
  return v.toLocaleString("en-GB", { maximumFractionDigits: 3 });
};
/** A figure in the unit a reader would use: metres past ten thousand as km, and astronomical units for the widest. */
const figure = (/** @type {number} */ v, /** @type {string} */ unit) => {
  if (unit === "1") return said(v);
  if (unit === "deg") return `${said(v)}°`;
  if (unit === "m" && v >= 1e10) return `${said(Number((v / 1.495978707e11).toPrecision(2)))} AU`;
  if (unit === "m" && v >= 1e4) return `${said(v / 1000)} km`;
  return `${said(v)} ${unit.replace("m2", "m²")}`;
};

const form = (/** @type {string} */ id) => {
  const f = forms.find((/** @type {any} */ t) => t.id === id);
  if (!f) throw new Error(`no megastructure called ${id}`);
  return table(["Setting", "What it does", "Slider runs"], f.settings.map((/** @type {any} */ s) => [s.name, s.what, `${figure(s.min, s.unit)} to ${figure(s.max, s.unit)}`]));
};

const JOBS = /** @type {Record<string, string>} */ ({ soil: "digs soil", survey: "explores", haul: "carries loads", crew: "carries crew", guard: "patrols", bus: "carries passengers", fuel: "carries fuel", dig: "carries rock", build: "lifts and builds" });
const NEEDS = /** @type {Record<string, string>} */ ({ airless: "worlds with no air", ice: "ice", heavy: "heavy worlds" });
const LOOKS = /** @type {Record<string, string>} */ ({ plain: "plain", retro: "1950s future", soviet: "Soviet", any: "any" });
const design = (/** @type {string} */ id) => parts.designs.find((/** @type {any} */ d) => d.id === id);
const byYear = (/** @type {any} */ a, /** @type {any} */ b) => a.year - b.year || (a.name < b.name ? -1 : 1);
const FROM_SHAPE = /^Built from the catalogue's shape/;

/** @type {Record<string, () => string>} */
const made = {
  landers: () => table(["Lander", "What it is", "Mass, full", "Its fuel", "Thrust", "Exhaust speed", "Heat it can take", "Safe touchdown"],
    parts.designs.filter((/** @type {any} */ d) => d.lander).map((/** @type {any} */ d) => [`**${d.name}**`, d.about, `${said(d.lander.mass_kg / 1000)} t`, `${said(d.lander.engine.propellant_kg / 1000)} t`,
      `${said(Math.round(d.lander.engine.vacuum_thrust_n / 1000))} kN`, `${said(Math.round(d.lander.engine.vacuum_isp_s * 9.80665 / 10) / 100)} km/s`, `${said(d.lander.heat_limit_w_cm2)} W/cm²`, `${said(d.lander.touchdown_m_s)} m/s`])),
  vehicles: () => table(["Vehicle", "What it is", "Its job", "Made for", "Style", "Size"],
    parts.base_vehicles.map((/** @type {any} */ v) => [`**${design(v.id).name}**`, design(v.id).about, v.jobs.map((/** @type {string} */ j) => JOBS[j] ?? j).join(", "),
      (v.needs ?? []).map((/** @type {string} */ n) => NEEDS[n] ?? n).join(", ") || "anywhere", LOOKS[v.look] ?? v.look, `${v.size_m[0]} × ${v.size_m[1]} m`])),
  sites: () => table(["Piece", "What it is"], parts.designs.filter((/** @type {any} */ d) => d.class === "site").map((/** @type {any} */ d) => [`**${d.name}**`, d.about])),
  crewed: () => table(["Craft", "First flew", "What it is"], flown.filter((/** @type {any} */ d) => d.class === "ship").sort(byYear).map((/** @type {any} */ d) => [`**${d.name}**`, d.year, d.about])),
  stations: () => table(["Station", "First flew", "What it is"], flown.filter((/** @type {any} */ d) => d.class === "station").sort(byYear).map((/** @type {any} */ d) => [`**${d.name}**`, d.year, d.about])),
  rovers: () => table(["Rover", "Launched", "What it is"], flown.filter((/** @type {any} */ d) => d.class === "vehicle").sort(byYear).map((/** @type {any} */ d) => [`**${d.name}**`, d.year, d.about])),
  probes: () => table(["Probe", "First flew", "What it is"], flown.filter((/** @type {any} */ d) => d.class === "probe" && !FROM_SHAPE.test(d.about)).sort(byYear).map((/** @type {any} */ d) => [`**${d.name}**`, d.year, d.about])),
  "simple-probes": () => {
    const rest = flown.filter((/** @type {any} */ d) => d.class === "probe" && FROM_SHAPE.test(d.about)).sort(byYear);
    return `<details><summary>${rest.length} more, each a simple shape at its true size</summary>\n\n${rest.map((/** @type {any} */ d) => `${cell(d.name)} (${d.year})`).join(", ")}.\n\n</details>`;
  },
};

/** A store pack's page: what it is, how to use it, what it holds and who to thank, all in the pack's own words. */
const pack = (/** @type {string} */ folder) => {
  const p = other(`store-packs/${folder}/pack.json`);
  const list = (/** @type {string[]} */ xs) => xs.map((x) => `- ${cell(x)}`).join("\n");
  const own = (p.designs ?? []).filter((/** @type {any} */ d) => !FROM_SHAPE.test(d.about ?? ""));
  return [p.introduction.what, `## How to use it\n\n${list(p.introduction.how)}`,
    own.length && own.length <= 40 ? `## What is in it\n\n${table(["Design", "What it is"], own.map((/** @type {any} */ d) => [`**${d.name}**`, d.about]))}` : "",
    p.credits?.length ? `## Credits\n\n${list(p.credits.map((/** @type {any} */ c) => (typeof c === "string" ? c : c.text)))}` : ""].filter(Boolean).join("\n\n");
};

/** Every liquid a sea can be made of, read off its measured boiling curve. */
const liquids = () => {
  const { substances } = JSON.parse(readFileSync(new URL("../packs/base-reference/pack.json", import.meta.url), "utf8")).provides.reference;
  const c = (/** @type {number} */ k) => `${said(Math.round(k - 273.15))} °C`.replace("-", "−");
  const rows = substances.filter((/** @type {any} */ s) => s.phases?.saturated_liquid).map((/** @type {any} */ s) => {
    const curve = s.phases.saturated_liquid.rows; // t_k, p_pa, density, viscosity, surface tension
    /** Where it boils under a pressure: a straight line in log p against 1/T between two rows. */
    const boils = (/** @type {number} */ p) => {
      if (p < curve[0][1]) return "never liquid";
      const i = curve.findIndex((/** @type {number[]} */ r) => r[1] >= p);
      if (i < 0) return "no boiling point";
      const [a, b] = [curve[Math.max(i - 1, 0)], curve[Math.max(i, 1)]];
      const f = Math.log(p / a[1]) / Math.log(b[1] / a[1]);
      return c(1 / (1 / a[0] + f * (1 / b[0] - 1 / a[0])));
    };
    const top = s.phases.critical_point_k?.v ?? curve[curve.length - 1][0] / 0.95;
    return { cold: curve[0][0], row: [`**${s.names.plain[0].toUpperCase()}${s.names.plain.slice(1)}**`, c(curve[0][0]), boils(1e5), boils(1e6), c(top), `${said(Math.round(curve[0][2]))} kg/m³`, `${said(Number((curve[0][1] / 1e5).toPrecision(2)))} bar`] };
  });
  rows.sort((/** @type {any} */ a, /** @type {any} */ b) => b.cold - a.cold);
  return table(["Liquid", "Coldest it stays liquid", "Boils under 1 bar of air", "Boils under 10 bar", "No liquid above", "Weight when coldest", "Least air it needs"], rows.map((/** @type {any} */ r) => r.row));
};
made.liquids = liquids;

const classes = other("packs/base-atlas/pack.json").classes;
/** The kinds the app sorts worlds and stars into, with real examples of each. A kind inside another is set in under it. */
const kinds = (/** @type {(c: any) => boolean} */ want, /** @type {string[]} */ head) => table(head, classes.filter(want).map((/** @type {any} */ c) => {
  const name = c.names.plain === "sub neptune" ? "Sub-Neptune" : c.names.plain[0].toUpperCase() + c.names.plain.slice(1);
  // A star's stage is shown with the real stars of every letter inside it.
  const from = c.parent || c.scheme !== "star" ? [c] : classes.filter((/** @type {any} */ x) => x.id === c.id || x.parent === c.id);
  const real = from.flatMap((/** @type {any} */ x) => x.examples ?? []).filter((/** @type {any} */ e) => e.expect === "in").map((/** @type {any} */ e) => e.name.replace(/^illustrative: /, "imagined: ")).filter((/** @type {string} */ n) => !/^(imagined: )?a [\d.A-Z]/.test(n));
  return [c.parent && !/\/[OBAFGKMLTY]$/.test(c.id) ? `&nbsp;&nbsp;${name}` : `**${name}**`, c.learn.summary.replace(/ The life line does not make one today[^.]*\./, "").replace("the kernel", "SSE4").replace(/^A L /, "An L "), [...new Set(real)].slice(0, 5).join(", ")];
}));
const WORLDS = ["Kind", "What it is", "Examples"];
made["worlds:body"] = () => kinds((c) => c.scheme === "physical" && c.kind === "base", WORLDS);
made["worlds:also"] = () => kinds((c) => c.scheme === "physical" && c.kind === "modifier", WORLDS);
made["worlds:surface"] = () => kinds((c) => c.scheme === "surface", WORLDS);
made["worlds:air"] = () => kinds((c) => c.scheme === "air" && c.kind === "base", WORLDS);
made["worlds:air-amount"] = () => kinds((c) => c.scheme === "air" && c.kind === "modifier", WORLDS);
made["worlds:people"] = () => kinds((c) => c.scheme === "habitability", WORLDS);
made["stars:stage"] = () => kinds((c) => c.scheme === "star" && (!c.parent || /^star\/(white-dwarf|black-hole)\//.test(c.id)), WORLDS);
made["stars:colour"] = () => kinds((c) => /^star\/(main-sequence|brown-dwarf)\/[OBAFGKMLTY]$/.test(c.id) && c.id !== "star/brown-dwarf/M", WORLDS);

let filled = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
  const was = readFileSync(join(dir, file), "utf8");
  const now = was.replace(/<!-- gen:([\w:-]+) -->[\s\S]*?<!-- \/gen -->/g, (_, /** @type {string} */ name) => {
    const say = name.startsWith("form:") ? () => form(name.slice(5)) : name.startsWith("pack:") ? () => pack(name.slice(5)) : made[name];
    if (!say) throw new Error(`${file} asks for "${name}", which nothing makes`);
    filled++;
    return `<!-- gen:${name} -->\n${say()}\n<!-- /gen -->`;
  });
  if (now !== was) writeFileSync(join(dir, file), now);
}
console.log(`${filled} generated parts filled`);
