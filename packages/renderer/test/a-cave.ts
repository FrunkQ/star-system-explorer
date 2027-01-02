// A small record cave, made by hand, for the tests of what is drawn from one: a shaft in from the ground, a gallery, a
// deep pit with a fall, a hall under it, and a river passage that ends in a great hall.
import type { RecordCave } from "../../ui-contract/src/index.ts";

const p = (x_m: number, y_m: number, floor_m: number) => ({ x_m, y_m, floor_m });
export const GROUND_M = 500;
export const CAVE: RecordCave = {
  id: "deepest-cave@solution-cave",
  record: "deepest-cave",
  name: "Deepest cave",
  rock: "carbonate",
  lat_deg: 0,
  lon_deg: 0,
  ground_m: GROUND_M,
  depth_m: 300,
  length_m: 500,
  deepest_pit_m: 180,
  widest_hall_m: 90,
  one_in: 41234,
  stream_m3_s: 0.3,
  liquid: "water",
  beds: { seed: 7, bed_m: 3, contrast: 0.5, hard_share: 0.5, soluble_share: 0.8, dip_deg: 12, dip_dir_rad: 1 },
  parts: [
    { id: "c.0", kind: "way-in", points: [p(0, 0, 440)], half_m: 7, high_m: 60, open: true },
    { id: "c.1", kind: "gallery", points: [p(0, 0, 440), p(40, 10, 438), p(80, 0, 436)], half_m: 4, high_m: 7, open: false },
    { id: "c.2", kind: "great-pit", points: [p(80, 0, 256)], half_m: 12, high_m: 196, open: false },
    { id: "c.3", kind: "hall", points: [p(80, 0, 256)], half_m: 24, high_m: 26, open: false },
    { id: "c.4", kind: "river-passage", points: [p(80, 0, 256), p(150, 20, 254), p(220, 0, 252)], half_m: 7, high_m: 11, open: false },
    { id: "c.5", kind: "great-hall", points: [p(220, 0, 252)], half_m: 45, high_m: 50, open: false },
  ],
  falls: [{ part: "c.2", x_m: 72, y_m: 3, top_m: 436, foot_m: 256 }],
  lamp_lux: 6,
  lamp_k: 4300,
  cause: "Water sinks into soluble rock",
};
