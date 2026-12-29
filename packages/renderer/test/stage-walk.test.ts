import { test } from "node:test";
import assert from "node:assert/strict";
import { bindCam, WALK_TURN_PER_PX, type OrbitCam } from "../src/stage/control.ts";

// A stand-in element: the controller only adds listeners and asks for pointer capture.
function fakeEl() {
  const on = new Map<string, (e: unknown) => void>();
  return {
    el: { addEventListener: (k: string, f: (e: unknown) => void) => on.set(k, f), removeEventListener: (k: string) => on.delete(k), setPointerCapture() {} } as unknown as HTMLElement,
    fire: (k: string, e: Record<string, unknown>) => on.get(k)!({ target: null, preventDefault() {}, stopPropagation() {}, ...e }),
  };
}

function walker(walking = true, now?: () => number) {
  let cam: OrbitCam = { yaw: 0, pitch: 0, dist: 1, pan: [0, 0], held: { eye: [0, 0, 1.7], head: { yaw: 0, pitch: 0 } } };
  const told: number[] = [];
  const f = fakeEl();
  const c = bindCam(f.el, {
    get: () => cam,
    set: (o) => (cam = o),
    limits: () => ({ pitch: 1.4, near: 1, far: 1 }),
    height: () => 600,
    fovY: () => 1,
    wheel: false,
    walk: { on: () => walking, onkeys: (h) => told.push(h.size), ...(now ? { now } : {}) },
  });
  return { f, c, cam: () => cam, told };
}

test("walking, a drag turns the head the way a walker's does: drag right looks right, drag down looks down", () => {
  const w = walker();
  w.f.fire("pointerdown", { button: 0, clientX: 100, clientY: 100, pointerId: 1, pointerType: "mouse" });
  w.f.fire("pointermove", { clientX: 150, clientY: 120, pointerId: 1, pointerType: "mouse" });
  const h = w.cam().held!.head;
  // Yaw counts anticlockwise (Land's walk.yaw), so looking right is a smaller yaw; pitch down is negative.
  assert.ok(Math.abs(h.yaw - -50 * WALK_TURN_PER_PX) < 1e-12, `yaw ${h.yaw}`);
  assert.ok(Math.abs(h.pitch - -20 * WALK_TURN_PER_PX) < 1e-12, `pitch ${h.pitch}`);
  assert.deepEqual(w.cam().held!.eye, [0, 0, 1.7], "a drag never moves the walker");
});

test("walking, the walk keys are held for the view, the pad presses them too, and losing the keyboard lets them go", () => {
  const w = walker();
  assert.equal(w.c.key({ key: "W", target: null, preventDefault() {} } as unknown as KeyboardEvent), true);
  w.f.fire("keydown", { key: "Shift" });
  assert.deepEqual([...w.c.held()].sort(), ["Shift", "w"]);
  w.c.press("ArrowLeft", true);
  assert.equal(w.c.held().has("ArrowLeft"), true);
  w.f.fire("keyup", { key: "w" });
  assert.equal(w.c.held().has("w"), false);
  w.c.press("ArrowLeft", false);
  w.f.fire("blur", {});
  assert.equal(w.c.held().size, 0);
  assert.ok(w.told.length >= 4, "the view hears each change");
  // Other keys are not a walker's.
  assert.equal(w.c.key({ key: "q", target: null, preventDefault() {} } as unknown as KeyboardEvent), false);
});

test("walking, a key counts for as long as it was down, whatever frames were drawn meanwhile", () => {
  let ms = 0;
  const w = walker(true, () => ms);
  // Down and up again before any frame asks: the whole press counts, once.
  w.c.press("ArrowUp", true);
  ms = 1500;
  w.c.press("ArrowUp", false);
  assert.equal(w.c.walked().get("ArrowUp"), 1.5);
  assert.equal(w.c.walked().get("ArrowUp"), undefined);
  // Held across frames: each asks for its own share, and the shares add up to the press.
  w.c.press("w", true);
  let sum = 0;
  for (const at of [1516, 1700, 3000]) ((ms = at), (sum += w.c.walked().get("w")!));
  ms = 3100;
  w.f.fire("blur", {});
  sum += w.c.walked().get("w")!;
  assert.ok(Math.abs(sum - 1.6) < 1e-9, `${sum}`);
});

test("not walking, the same controller looks around as before (the picture follows the hand)", () => {
  const w = walker(false);
  w.f.fire("pointerdown", { button: 0, clientX: 100, clientY: 100, pointerId: 1, pointerType: "mouse" });
  w.f.fire("pointermove", { clientX: 150, clientY: 120, pointerId: 1, pointerType: "mouse" });
  assert.ok(w.cam().held!.head.yaw > 0);
  assert.equal(w.c.held().size, 0);
});
