// The light in a room behind a door a craft can go through (doors.ts), on for a ship whose lights are on (IL1): a strip
// along the room under its ceiling. No lamp of the picture's own is spent on it, and it casts no shadow, so it is worked
// out where it falls: on what is in the room, and through the open way in on what stands in its line. Off the hull's
// outside it is never seen, since that is neither in the room nor facing it.
import { Matrix4, Vector3 } from "three";
import { clamp, dot, float, max, mix, normalize, positionWorld, step, smoothstep, uniform, vec2, vec3, vec4 } from "three/tsl";
import { doored, type DoorRoom } from "./doors.ts";
import { partToBuild, type PlacedPart } from "./ship-build.ts";
import { roomsLit } from "./running-lights.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

// The picture's own numbers (fudge register, IL1-indoor-lights).
/** How bright a white wall is half the room's width from the strip, with every light on, against one in the star's light. */
const BRIGHT = 0.6;
/** The share of that which comes back off the other walls, from every side. */
const ROUND = 0.18;
/** How far up the room from its middle the strip hangs, and the share of the room's length it leaves at each end. */
const [UP, ENDS] = [0.8, 0.2];
/** Rooms lit at most on one craft: each costs every surface of it. */
const MOST = 2;

export interface Bay {
  key: string;
  room: DoorRoom;
  /** From the part's own metres (x from its stern) to the build as its state has it. */
  to: Matrix4;
  /** The section that turns by itself which it is in. */
  section?: number | undefined;
}

/** The rooms behind a build's doors that have light in them: none of what its makers left unlit. The largest first. */
export function litBays(placed: readonly PlacedPart[], pose?: { moved: ReadonlyMap<string, Matrix4>; turnsWith?: ReadonlyMap<string, number> } | null): Bay[] {
  const size = (b: Bay) => (b.room.to_m - b.room.from_m) * middle(b.room).wide ** 2;
  return placed
    .flatMap((q): Bay[] => {
      if (!q.built.door || !q.whole || q.built.unlit) return [];
      const [o, x, y, z] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((p) => new Vector3(...partToBuild(q, p)));
      const to = new Matrix4().makeBasis(x!.sub(o!), y!.sub(o!), z!.sub(o!)).setPosition(o!);
      const moved = pose?.moved.get(q.key);
      if (moved) to.premultiply(moved);
      return [{ key: q.key, room: doored(q.whole, q.built.door).room, to, section: pose?.turnsWith?.get(q.key) }];
    })
    .sort((a, b) => size(b) - size(a))
    .slice(0, MOST);
}

/** The middle of a room across it, and half its width and height. */
function middle(r: DoorRoom): { y: number; z: number; wide: number; high: number } {
  const [ys, zs] = [r.hall.map((p) => p[0]), r.hall.map((p) => p[1])];
  const [y0, y1, z0, z1] = [Math.min(...ys), Math.max(...ys), Math.min(...zs), Math.max(...zs)];
  return { y: (y0 + y1) / 2, z: (z0 + z1) / 2, wide: (y1 - y0) / 2, high: (z1 - z0) / 2 };
}

/** The strip: from where to where along the part, and where across it. */
export function stripOf(r: DoorRoom): { from: number; to: number; y: number; z: number } {
  const [m, L] = [middle(r), r.to_m - r.from_m];
  // Under the ceiling where there is a floor to stand on; else down the middle, since any way may be up.
  const up = r.floor_m !== null && Math.abs(r.v[2]) > 0.5 ? UP * m.high : 0;
  return { from: r.from_m + ENDS * L, to: r.to_m - ENDS * L, y: m.y, z: m.z + up };
}

/** Whether a point in the part's own metres is in the room. */
export function inBay(r: DoorRoom, p: Readonly<Vector3>): boolean {
  if (p.x < r.from_m || p.x > r.to_m) return false;
  return r.hall.every((a, i) => {
    const b = r.hall[(i + 1) % r.hall.length]!;
    return (b[0] - a[0]) * (p.z - a[1]) - (b[1] - a[1]) * (p.y - a[0]) >= -1e-6;
  });
}

/** The light of some rooms on whatever wears it: what falls on a face there, in the drawing's units. */
export interface BayLight {
  /** For `materialMaker`'s `extraLight`. */
  falls(normal: N): N;
  /** Where a room is now, from its own metres to the picture's; how lit its ship is (0 to 1), and what a white face sends back in the star's light. */
  set(i: number, to: Matrix4, indoor: number, white: number): void;
}

export function bayLight(rooms: readonly DoorRoom[]): BayLight {
  const held = rooms.map((room) => ({ room, into: uniform(new Matrix4()), light: uniform(0) }));
  const one = ({ room: r, into, light }: (typeof held)[number], normal: N): N => {
    const p: N = (into as N).mul(vec4(positionWorld, 1)).xyz.toVar();
    const n: N = normalize((into as N).mul(vec4(normal, 0)).xyz);
    const [m, s] = [middle(r), stripOf(r)];
    const lamp: N = vec3(clamp(p.x, s.from, s.to), s.y, s.z);
    const to: N = lamp.sub(p);
    const off: N = max(to.length(), 1e-3);
    const facing: N = dot(n, to.div(off));
    const half = Math.min(m.wide, m.high);
    const far: N = off.div(half);
    const fall: N = float(1).div(far.mul(far).mul(0.7).add(0.3));
    // In the room: how far outside its nearest wall, metres. A round one is a circle with a floor across it.
    const round = r.hall.length > 8;
    const R = Math.max(...r.hall.map(([y, z]) => Math.hypot(y, z)));
    let out: N = max(float(r.from_m).sub(p.x), p.x.sub(r.to_m));
    if (round) out = max(out, vec2(p.y, p.z).length().sub(R));
    r.hall.forEach((a, i) => {
      const b = r.hall[(i + 1) % r.hall.length]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Of a round wall's many sides only the floor is not on the circle.
      if (l < 1e-6 || (round && Math.abs(Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) - R) < 0.02 * R)) return;
      const [ny, nz] = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
      out = max(out, p.y.mul(ny).add(p.z.mul(nz)).sub(ny * a[0] + nz * a[1]));
    });
    const within: N = smoothstep(0.035, 0.015, out);
    // Outside: only what the strip sees through the opening.
    const [o, u, v]: [N, N, N] = [vec3(...r.o), vec3(...r.u), vec3(...r.v)];
    const wall = r.o[0] > 0 ? r.to_m : r.o[0] < 0 ? -r.from_m : Math.max(...r.hall.map(([y, z]) => y * r.o[1] + z * r.o[2]));
    const [pd, ld]: [N, N] = [dot(p, o), dot(lamp, o)];
    const hit: N = mix(lamp, p, clamp(float(wall).sub(ld).div(max(pd.sub(ld), 1e-3)), 0, 1));
    const gap = (at: N, [a, b]: readonly [number, number]): N => smoothstep(-0.03, 0.03, at.sub(a)).mul(smoothstep(-0.03, 0.03, float(b).sub(at)));
    const seen: N = step(wall, pd).mul(gap(dot(hit, u), r.open.u)).mul(gap(dot(hit, v), r.open.v));
    const straight: N = max(facing, 0).mul(fall);
    return straight.mul(max(within, seen)).add(within.mul(ROUND)).mul(light);
  };
  return {
    falls: (normal) => held.map((h) => one(h, normal)).reduce((a, b) => a.add(b)),
    set(i, to, indoor, white) {
      const h = held[i];
      if (!h) return;
      h.into.value.copy(to).invert();
      h.light.value = BRIGHT * roomsLit(indoor) * Math.PI * white;
    },
  };
}
