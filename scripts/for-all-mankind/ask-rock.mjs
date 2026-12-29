// What the kernel says of Goldilocks and of the eighty who mine it, written to rock-asked.json beside this file, so the
// pack can be written without a kernel: the asteroid's own lump (`small_shape`, the generator every small body in the
// app comes from), what a mine for so many people digs, keeps and runs on (`base_sums`), and the room and the cooling
// they need in orbit (`station_sums`). `for_all_mankind_tests.rs` asks again and fails when an answer has moved.
// Run after scripts/build-wasm.sh: node scripts/for-all-mankind/ask-rock.mjs
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), "utf8"));
const wasm = new URL("packages/kernel-client/wasm/", root);
const { default: init, Kernel, builtin_missing, provide_builtin } = await import(new URL("sse_wasm.js", wasm).href);
await init({ module_or_path: readFileSync(new URL("sse_wasm_bg.wasm", wasm)) });
for (const f of JSON.parse(builtin_missing())) provide_builtin(f, readFileSync(new URL(f, root), "utf8"));

const UNIVERSE = { op: "open_universe", id: "fam", seed: "for all mankind" };
const PACKS = ["base-physics", "base-time", "base-reference", "base-ships"];
/** The Sun's light at Mars, W/m2: what falls on a rock in orbit round it. */
const LIGHT = 586;
const PEOPLE = 80;
const ASKS = {
  // One of the 24 lumps looked at, picked for its outline. The width is the one that makes it 1.1 km long, which is all the
  // show gives.
  shape: { op: "small_shape", system: "u:fam/sys:sol", address: "u:fam/sys:sol/small:2003lc-10", diameter_km: 0.627, a_au: 3.295 },
  base: { op: "base_sums", population: PEOPLE, pressure_pa: 0, insolation_w_m2: LIGHT, solar_day_s: 36000, power: ["fission"], wares: ["ore"], ships_fuelled: 1 },
  station: { op: "station_sums", population: PEOPLE, living: "post", flux_w_m2: LIGHT },
};

function answers(asks) {
  const k = new Kernel();
  const call = (q) => {
    const r = JSON.parse(k.handle(JSON.stringify(q)));
    if (r.type === "error") throw new Error(`${q.op}: ${r.message}`);
    return r;
  };
  call({ op: "load_stack", packs: PACKS.map((p) => read(`packs/${p}/pack.json`)) });
  call(UNIVERSE);
  const [s, b, t] = [call(asks.shape).body, call(asks.base).sums, call(asks.station).sums];
  if (s.round) throw new Error("that lump is round");
  return { s, b, t };
}

const { s, b, t } = answers(ASKS);
const out = { universe: UNIVERSE, packs: PACKS, asks: ASKS, shape: { ...s.figure, albedo: s.albedo, weathering: s.weathering }, base: b, station: t };
writeFileSync(new URL("rock-asked.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
