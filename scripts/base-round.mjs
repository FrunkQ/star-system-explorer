// The vehicles and boats the bases of a dated pack keep (WC1): the same rules the app parks by (renderer base-round.ts),
// run for each base as it grows, and written as a list the pack's timeline makes a flight log of. A vehicle is parked clear
// of the base as it will be at its largest, so none has to move when a room is added where it stood.
// Usage: node scripts/base-round.mjs [--check]. Run it after a pack's craft and before its timeline.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { assemblyAt, chooseFleet, everyPart, fleetOfBuild, layRound, planOfBuild } from "../packages/renderer/src/index.ts";
import { metresFrom } from "../packages/renderer/src/settle-set.ts";
import { baseVehicles, spotBeside } from "../packages/ui-contract/src/index.ts";

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), "utf8"));
const other = (p) => json(`${p}/pack.json`).provides.other;
const day = (s) => new Date(Date.UTC(2000, 0, 1, 12) + s * 1000).toISOString().slice(0, 10);

// `people`: how many live there from each day on (the designs' crews, and ours between them). `before`: what they drove
// before anybody built the ones of ours, for which jobs.
const LRV = { until: "1990-01-01", jobs: ["crew", "survey"], vehicle: { id: "lunar-roving-vehicle", jobs: ["crew"], look: "plain", size_m: [3.2, 2.2] } };
const MOON = { radius_m: 1737400, spot: { gravity_m_s2: 1.62, outside_pa: 0 } };
const MARS = { radius_m: 3396200, spot: { gravity_m_s2: 3.71, outside_pa: 600, temperature_k: 210 } };
export const PACKS = [
  {
    timeline: "store-packs/for-all-mankind", craft: "store-packs/for-all-mankind-parts", to: "scripts/for-all-mankind/base-round.json",
    bases: [
      { log: "fam-jamestown", ...MOON, people: [["1974-02-01", 3], ["1978-06-01", 12], ["1983-09-01", 30], ["1992-06-01", 60]], before: LRV },
      { log: "fam-zvezda", ...MOON, people: [["1974-08-15", 3], ["1980-10-07", 24], ["1988-06-01", 30]], look: "soviet" },
      { log: "fam-mine-357-bravo", ...MOON, people: [["1983-05-21", 4]], purpose: "mining", before: LRV },
      { log: "fam-chinese-lunar-base", ...MOON, people: [["1987-07-15", 12]] },
      { log: "fam-happy-valley", ...MARS, people: [["1995-02-18", 5], ["1997-06-01", 60], ["2002-06-01", 300], ["2008-01-01", 5000]] },
      { log: "fam-helios-mars-base", ...MARS, people: [["1995-02-20", 14]] },
      { log: "fam-chollima", ...MARS, people: [["2002-06-01", 20]], look: "soviet" },
      { log: "fam-isn-mars-base", ...MARS, people: [["2008-09-01", 200]] },
      { log: "fam-korolev-outpost-one", ...MARS, people: [["2010-06-01", 6]], purpose: "science" },
    ],
  },
  {
    timeline: "store-packs/starship-to-mars", craft: "store-packs/starship-to-mars-craft", to: "scripts/starship-to-mars/base-round.json",
    bases: [{ log: "stm-arcadia-base", ...MARS, people: [["2031-08-20", 12], ["2034-02-10", 52]] }],
  },
];

export function vehiclesOf(p) {
  const [parts, craft, flown] = [other("packs/base-parts"), other(p.craft), other("store-packs/spaceflight-parts")];
  const packs = [parts, craft, flown].map((o) => ({ provides: { other: o } }));
  const rules = other("packs/base-ships").base_design;
  const palette = everyPart(parts.palette, packs.slice(1));
  const designs = new Map([...parts.designs, ...craft.designs, ...flown.designs].map((d) => [d.id, d]));
  const logs = readdirSync(new URL(`../${p.timeline}/logs/`, import.meta.url)).filter((f) => f !== "index.json" && !f.includes("-drives-")).sort().map((f) => json(`${p.timeline}/logs/${f}`));
  const out = [];
  for (const b of p.bases) {
    const log = logs.find((l) => l.construct === b.log);
    const down = log.pieces.find((x) => x.state.kind === "landed");
    const end = log.pieces.at(-1);
    const { lat_deg, lon_deg, body } = down.state;
    const at = { lat_deg, lon_deg };
    const recipe = (d) => ({ ...assemblyAt(json(`${p.craft}/builds/${b.log.replace(/^\w+?-/, "")}.json`), d).build, name: log.name });
    const last = recipe("2100-01-01");
    const plan = planOfBuild(last, palette);
    if (!plan) throw new Error(`${b.log} is not made of rooms`);
    // What stands near it at any time: ships that land there, and other bases.
    const standing = logs.filter((l) => l !== log).flatMap((l) => l.pieces.filter((x) => x.state.kind === "landed" && x.state.body === body).map((x) => metresFrom(at, x.state, b.radius_m))).filter(([e, n]) => Math.hypot(e, n) < 900).map(([east_m, north_m]) => ({ east_m, north_m, reach_m: 20 }));
    const had = new Set();
    const put = [];
    const named = new Map();
    for (const [from, people] of b.people) {
      const { fleet } = fleetOfBuild({ ...last, crew: Math.min(people, 1e6), drives: { ...(b.purpose ? { purpose: b.purpose } : people >= 60 ? { purpose: "settlement" } : { purpose: "outpost" }), ...(b.look ? { look: b.look } : {}) } }, plan, rules, palette, b.spot);
      const offered = baseVehicles(packs);
      const old = b.before && from < b.before.until ? b.before : null;
      const more = chooseFleet(fleet, people, offered, { pieces: [] }).filter((v) => !had.has(v.id)).map((v) => (old?.jobs.includes(v.job.id) ? { ...v, vehicle: old.vehicle } : v));
      const round = layRound({ plan, pieces: [{ id: "base", name: "", recipe: last, east_m: 0, north_m: 0 }] }, more, { designs, palette }, fleet.seed, { standing: [...standing, ...put.map((v) => ({ east_m: v.east_m, north_m: v.north_m, reach_m: Math.hypot(...v.vehicle.size_m) / 2 }))] });
      for (const v of round.parked) {
        had.add(v.id);
        put.push(v);
        const d = designs.get(v.vehicle.id);
        const short = d.id === "lunar-roving-vehicle" ? "rover" : d.name.replace(/ .*$/, "");
        const n = (named.get(short) ?? 0) + 1;
        named.set(short, n);
        const s = spotBeside(at, b.radius_m, v.east_m, v.north_m);
        out.push({ base: b.log, id: `${b.log.replace(/^\w+?-/, "")}-drives-${had.size}`, name: `${log.name} ${short}${n > 1 ? ` ${n}` : ""}`, kind: d.name, design: d.id, size_m: v.vehicle.size_m, from: from < day(down.from_s) ? day(down.from_s) : from, body, lat_deg: +s.lat_deg.toFixed(7), lon_deg: +s.lon_deg.toFixed(7), faces_deg: v.faces_deg, ...(end.state.wrecked ? { wrecked: { from: day(end.from_s), by: end.state.wrecked } } : {}) });
      }
    }
  }
  return out;
}

if (import.meta.url === new URL(process.argv[1], "file:").href) {
  for (const p of PACKS) {
    const text = `[\n${vehiclesOf(p).map((v) => ` ${JSON.stringify(v)}`).join(",\n")}\n]\n`;
    const to = new URL(`../${p.to}`, import.meta.url);
    if (process.argv.includes("--check")) {
      if (readFileSync(to, "utf8") !== text) throw new Error(`stale: run node scripts/base-round.mjs, then ${p.timeline}'s timeline`);
    } else writeFileSync(to, text);
  }
}
