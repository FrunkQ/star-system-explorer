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
