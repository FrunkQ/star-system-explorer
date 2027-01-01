// Shaders built in the background (Alex 23 Dec 2026: "True freezing other tabs is BAD. Can we do it lazily and update
// when ready"). All tabs of a browser share its one graphics process, and a pipeline made in line holds it until its
// shaders are built, so every tab stopped drawing while True was opened. three.js can make a pipeline in the background
// (WebGPU `createRenderPipelineAsync`, WebGL2's parallel compile) and leaves out what is not built yet, but only does so
// inside `compileAsync`. Here the same path is open to a live frame: between `begin` and `end` every new pipeline is
// made in the background, the frame draws what is ready, and `end` says what it left out. The view decides what to show
// meanwhile (finish.ts `late`), and `onready` asks for the next frame. Presentation only.
//
// Left in line: everything outside `begin` and `end` (a texture baked once must be drawn when asked for), a device drawn
// in software (its shaders are built by the same processor, and queueing them held the next screen for minutes, 12 Dec
// 2026), and WebGL2 with no parallel compile.
import type { Object3D } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { softwareDevice } from "./device.ts";

export interface Builds {
  /** From here every new pipeline is made in the background. */
  begin(): void;
  /** The end of the frame: what it left out because its shaders are not built yet (empty: all was drawn). */
  end(): ReadonlySet<Object3D>;
  /** Pipelines still being built. */
  readonly pending: number;
  /** Whether this device builds in the background at all; false: `begin` changes nothing. */
  readonly later: boolean;
  /** Something else a picture waits for (a block of numbers being worked out): told of and waited for as a pipeline is. */
  awaits(p: Promise<unknown>): void;
  /** Called each time a pipeline is ready. Returns how to stop. */
  onready(cb: () => void): () => void;
  /** Resolves once nothing is being built. */
  idle(): Promise<void>;
}

/** What is used of three.js's insides (r187; stage-builds.test.ts holds their shape). */
interface Insides {
  backend: {
    createRenderPipeline(o: Made, promises: Promise<unknown>[] | null): void;
    get(pipeline: object): { programGPU?: unknown };
    destroyPipeline(pipeline: object): void;
    /** WebGL2 only: takes a linked program into use. */
    _completeCompile?(o: Made, pipeline: object): void;
  };
  _pipelines: {
    isReady(o: Made): boolean;
    /** Both are asked only for what nothing draws with any more: a pipeline first, then the programs it was made of. */
    _releasePipeline?(p: Pipe): void;
    _releaseProgram?(p: Program): void;
  };
}
interface Program {
  usedTimes: number;
}
interface Pipe extends Program {
  vertexProgram?: Program;
  fragmentProgram?: Program;
}
interface Made {
  object: Object3D;
  pipeline: object;
}

/** Pipelines kept that nothing draws with just now; the longest unused goes first. */
export const KEPT = 24;

const known = new WeakMap<WebGPURenderer, Builds>();
const NONE: ReadonlySet<Object3D> = new Set();

/** Whether a renderer's shaders can be built in the background: not on a software device, nor by a WebGL2 that has no way to say when a program is done. */
export function buildsLater(renderer: WebGPURenderer): boolean {
  if (softwareDevice(renderer)) return false;
  const gl = (renderer.backend as { gl?: WebGL2RenderingContext }).gl;
  return !gl || !!gl.getExtension("KHR_parallel_shader_compile");
}

/** The renderer's background builder (one a renderer; the renderer must be initialised). */
export function buildsOf(renderer: WebGPURenderer): Builds {
  const had = known.get(renderer);
  if (had) return had;
  const inside = renderer as unknown as Insides;
  const inLine = !buildsLater(renderer);
  const building = new Set<object>();
  const built = (p: object) => {
    building.delete(p);
    if (letGo.delete(p)) destroy(p);
    for (const cb of listeners) cb();
    if (building.size) return;
    const w = waiting;
    waiting = [];
    for (const res of w) res();
  };
  const listeners = new Set<() => void>();
  let waiting: (() => void)[] = [];
  let missed: Set<Object3D> | null = null;

  const make = inside.backend.createRenderPipeline.bind(inside.backend);
  inside.backend.createRenderPipeline = (o, promises) => {
    if (promises !== null || missed === null || inLine) return make(o, promises);
    const made: Promise<unknown>[] = [];
    make(o, made);
    if (!made.length) return;
    const p = o.pipeline;
    building.add(p);
    void Promise.allSettled(made).then(() => built(p));
  };
  // Let go while still being built (a view closed, or its material changed): three.js asks after a program each frame
  // until it is linked, and one deleted meanwhile never says so. It was asked after for ever, `idle` never came, and
  // whatever waited on it (a still, the shaders prepared ahead) hung. So it is deleted once it is built, and never taken
  // into use.
  const letGo = new Set<object>();
  const destroy = inside.backend.destroyPipeline.bind(inside.backend);
  inside.backend.destroyPipeline = (p) => {
    if (building.has(p)) letGo.add(p);
    else destroy(p);
  };
  const complete = inside.backend._completeCompile?.bind(inside.backend);
  if (complete)
    inside.backend._completeCompile = (o, pipeline) => {
      if (!letGo.has(pipeline) && inside.backend.get(pipeline).programGPU) complete(o, pipeline);
    };
  // three.js throws a pipeline away the moment nothing draws with it, and a view that lays its scene again (a texture
  // arrived, a world's face changed) built the same one again from nothing: a world's own shader each time a 3D view was
  // opened. Built once, it is kept for the next that asks (three.js finds it by its text).
  const pipes = inside._pipelines;
  const dropPipe = pipes._releasePipeline?.bind(pipes);
  const dropProgram = pipes._releaseProgram?.bind(pipes);
  if (dropPipe && dropProgram) {
    const idle = new Set<Pipe>();
    const madeOf = (p: Pipe) => [p.vertexProgram, p.fragmentProgram].filter((g) => !!g);
    const held = (g: Program) => [...idle].some((p) => madeOf(p).includes(g));
    pipes._releasePipeline = (p) => {
      // A compute pipeline, or one still being built, goes as three.js would have it.
      if (!p.vertexProgram || building.has(p)) return dropPipe(p);
      idle.delete(p);
      idle.add(p);
      for (const old of idle) {
        if (idle.size <= KEPT) break;
        idle.delete(old);
        if (old.usedTimes > 0) continue;
        dropPipe(old);
        for (const g of madeOf(old)) if (g.usedTimes === 0 && !held(g)) dropProgram(g);
      }
    };
    pipes._releaseProgram = (g) => {
      if (!held(g)) dropProgram(g);
    };
  }
  const isReady = inside._pipelines.isReady.bind(inside._pipelines);
  inside._pipelines.isReady = (o) => {
    const ready = isReady(o);
    // One that failed to build is never ready and is not waited for.
    if (!ready && missed && building.has(o.pipeline)) missed.add(o.object);
    return ready;
  };

  const b: Builds = {
    begin() {
      missed = new Set();
    },
    end() {
      const m = missed ?? NONE;
      missed = null;
      return m;
    },
    get pending() {
      return building.size;
    },
    later: !inLine,
    awaits(p) {
      building.add(p);
      void Promise.allSettled([p]).then(() => built(p));
    },
    onready(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    idle: () => (building.size ? new Promise((res) => waiting.push(res)) : Promise.resolve()),
  };
  known.set(renderer, b);
  return b;
}
