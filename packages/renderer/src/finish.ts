// The shared finish (VP1, visual polish design 5.1): the one way every True view turns its scene into the picture on
// the screen. The scene is drawn in linear light into a half-float picture (the pass's default target), so a star's
// disc, a sun glint or a lava lake can be far brighter than white; the eye's scatter spreads that light by the CIE
// glare equation (finish-glare.ts); an exposure scales the light to the eye's; AgX tone-maps it to the screen, or,
// switched on (star-light.ts `toneChoice`, PQ18, held for Alex's before and after), Khronos PBR Neutral, which below
// about 0.76 keeps a surface's own colour where AgX greys bright colours, and above it rolls stars, glints and lava off
// to white without clipping; and a little noise below one step of 8-bit output ends banding in dark skies and limbs.
// Charts never come through here: their colours are the theme's, exact.
//
// Grade (design section 3): glare is a camera effect of the eye, on in True. Lens effects are separate passes, off.
//
// Quality (VP4, VP5; the tier controller true-run.ts sets these): the glare ladder's rung count and the size of its
// pictures are the tier knob (Light 3 rungs at quarter size, High 6 at half); a render scale below 1 draws the scene
// smaller and enlarges it by Catmull-Rom (enlarge.ts) rather than the screen's bilinear; and at rest the finish keeps
// the running mean of the jittered half-float scene (`accumulate`), so glare and exposure act on the averaged picture.
import { AgXToneMapping, DataTexture, FloatType, HalfFloatType, LinearMipmapLinearFilter, NeutralToneMapping, NoBlending, NoToneMapping, RenderTarget, RGBAFormat, LinearSRGBColorSpace, SRGBColorSpace, UnsignedByteType, Vector2, Vector3, type Camera, type Object3D, type Scene } from "three";
import { MeshBasicNodeMaterial, QuadMesh, RenderPipeline, type Node, type WebGPURenderer } from "three/webgpu";
import { clamp, float, fract, log, max, min, mix, pow, renderOutput, screenCoordinate, screenUV, select, sin, smoothstep, sqrt, texture, uniform, vec3, vec4, dot, vec2 } from "three/tsl";
import { GlareBlurNode } from "./glare-blur.ts";
import { glareLadder, glareTotal, KERNEL, rungScale } from "./finish-glare.ts";
import { enlargeNode } from "./enlarge.ts";
import { GRADE, gradeNode, printNode, surroundNode } from "./grade.ts";
import type { Grade } from "../../ui-contract/src/index.ts";
import { toneChoice } from "./star-light.ts";
import { buildsOf } from "./stage/builds.ts";

export interface FinishFrame {
  /**
   * A clear backdrop (a globe over the page, a photograph): what was drawn covers by its coverage, or by its own
   * brightness where it is light alone (an air's limb), and empty space stays clear. Absent: opaque.
   */
  clear?: boolean;
  /** With `clear`: the plain colour empty space is given instead, as the screen shows it (sRGB, 0 to 1), and the picture is opaque. */
  behind?: readonly [number, number, number];
  /** Scales linear light before tone mapping: 1 shows a white surface in the star's daylight as white. */
  exposure: number;
  /**
   * A long exposure's own stretch, as astronomers print one (Lupton et al. 2004): brightness runs straight up to about
   * this level (1 is white) and by its logarithm past it, colour kept, so a bright core and a faint disc both show
   * their detail. 0 or absent: none.
   */
  stretch?: number;
  /** With `stretch`: how much of the way the picture is to such a print, 0 to 1 (1 by default), where levels share one
   * (stage/shared.ts): or a level's first trace of light would change all the others at once. */
  print?: number;
  /** The camera's contrast and filter (grade.ts), on the finished picture. Absent: the picture as the light is. */
  grade?: Grade;
  /** The scene's colours stand for something by a key (infrared's false colour): shown as they are, with no exposure and no tone map to shift them. */
  mapped?: boolean;
  /** The angle one pixel spans, degrees (the view's vertical field over its height): sets the glare's size. */
  pixel_deg: number;
  /** The eye's glare; false for a view that draws its own (or none). */
  glare?: boolean;
  /** How soft the camera that took it draws, the sigma of a point as a share of the picture's height (true-look.ts `infraredSoft`). Absent: as sharp as it is drawn. */
  soft?: number;
  /** Most rungs in the glare ladder (the tier's knob; default all six). Fewer rungs: the last takes the rest of the reach. */
  rungs?: number;
  /** The largest size of a glare rung's picture against the view (the tier's knob: a quarter on Light, half on High; default 1). */
  glare_scale?: number;
  /** Looks taken at each pixel's edges (default 1). Worlds are smooth and are averaged at rest; a craft's rods and masts
   * are thinner than a pixel and turn, so without more they break into dashes that crawl. */
  samples?: number;
  /** Fraction of the view's pixels the scene is drawn at (default 1); below 1 it is enlarged by Catmull-Rom. */
  render_scale?: number;
  /**
   * Sharpen at rest (still.ts): the index of this frame in the running mean (0 starts a new mean). Absent: no
   * averaging. The caller jitters the camera; the finish only averages what it is given.
   */
  accumulate?: number;
  /**
   * Build this frame's shaders in the background (stage/builds.ts) and say what to do about the objects whose shaders
   * are not ready: "again" where the caller put something plain in their place (the scene is drawn once more, what is
   * new in it built in line), "show" the frame without them, or "hold" the picture on the canvas. Absent: every shader
   * is built in line, so the frame is whole when `render` returns.
   */
  late?(missed: ReadonlySet<Object3D>): "again" | "show" | "hold";
}

export interface Finish {
  /**
   * Draws `scene` from `camera` through the finish. Its chain is built once; the ladder and size are numbers set each
   * frame. False: with `late`, the canvas was left as it was (the finish's own shaders are not ready, or `late` held).
   */
  render(scene: Scene, camera: Camera, f: FinishFrame): boolean;
  dispose(): void;
}

/** How many doubling blurs the glare uses at most (out to 2^5 = 32 times the first). */
export const GLARE_RUNGS = 6;
/** The size of the picture the glare is spread from, against the drawing. */
const SPREAD = 0.5;
/** Middle grey, and a stretched print's contrast about it: a print is made harder than the sky it shows, or a disc whose
 * parts are within two stops of each other looks like fog. */
const GREY = 0.18;
const PRINT = 1.35;
/**
 * A half float's smallest step is 2^-24 and a picture's is 1/255, so a picture lifted further than this shows the
 * steps of its faintest light as flat patches: an aurora's curtains broke into three greens at eight minutes.
 */
export const HALF_LIFTS = 2 ** 24 / 255 / 16;
/** Whether this device blends into whole floats and reads between them, as the long exposure's picture needs. */
function wholeFloats(renderer: WebGPURenderer): boolean {
  const b = renderer.backend as unknown as { isWebGPUBackend?: boolean; gl?: WebGL2RenderingContext };
  if (b.isWebGPUBackend) return renderer.hasFeature("float32-blendable") && renderer.hasFeature("float32-filterable");
  return !!b.gl && ["EXT_color_buffer_float", "EXT_float_blend", "OES_texture_float_linear"].every((e) => b.gl!.getExtension(e) !== null);
}

export function startFinish(renderer: WebGPURenderer): Finish {
  const pipe = new RenderPipeline(renderer);
  pipe.outputColorTransform = false;
  const uExposure = uniform(1);
  const uStretch = uniform(0);
  const uPrint = uniform(1);
  // The scene in linear light, and two pictures for the running mean (ping-pong).
  const half = { type: HalfFloatType, depthBuffer: true };
  const sceneRT = new RenderTarget(1, 1, half);
  const acc = [new RenderTarget(1, 1, { ...half, depthBuffer: false }), new RenderTarget(1, 1, { ...half, depthBuffer: false })];
  let accAt = 0;
  let accBuilt = false;
  const uWeight = uniform(1);
  const prev = texture(acc[0]!.texture);
  const cur = texture(sceneRT.texture);
  const accMat = new MeshBasicNodeMaterial();
  accMat.colorNode = mix(prev.sample(screenUV), cur.sample(screenUV), uWeight);
  // Written as it is, coverage included: an opaque material would write alpha 1 and lose a clear backdrop.
  accMat.blending = NoBlending;
  const accQuad = new QuadMesh(accMat);
  // What the finish shows: the scene, or the mean; its value is swapped each frame.
  const src = texture(sceneRT.texture);
  // What the glare spreads: the same picture at half size, with its smaller copies. A wide blur is drawn small, its taps
  // many pixels apart, so reading the picture itself it saw a star or a far galaxy, one pixel wide, only when a tap fell
  // on it: its glow came and went from frame to frame. The small copies hold every pixel's light.
  const spreadRT = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
  const spread = texture(spreadRT.texture);
  const uSrcSize = uniform(new Vector2(1, 1));
  // The camera's grade (grade.ts): the light round each place, in a small picture read back on the card alone.
  const uGraded = uniform(0);
  const roundRT = new RenderTarget(GRADE.grid, GRADE.grid, { type: HalfFloatType, depthBuffer: false });
  const uRoundLevel = uniform(0);
  const uAspect = uniform(1);
  const uGrade = { power: uniform(1), colour: uniform(1), local: uniform(0), mix: [uniform(new Vector3(1, 0, 0)), uniform(new Vector3(0, 1, 0)), uniform(new Vector3(0, 0, 1))] as const, black: uniform(new Vector3()), white: uniform(new Vector3(1, 1, 1)), grain: uniform(0) };
  const size = new Vector2();
  // Built once: six blur slots whose weight, reach and picture size are set each frame, and a switch for enlarging.
  // A tier step or rest changes only these numbers, never the shaders, so the picture never waits on a compile (a
  // rebuilt chain drew black for seconds on a slow WebGL2 device while its shaders compiled).
  const uEnlarge = uniform(0);
  const uSharp = uniform(1);
  // Every read is kept finite: a star's point can pass half-float's top (65504) and an infinity times a zero weight,
  // or through the enlarger's negative lobes, is NaN, which the blurs would spread over the whole picture as black.
  const TOP = 6e4;
  // A key's colours: an engine or a star is drawn many times over its own (ui-contract heat-ramp.ts `heatCounts`), and
  // every average is of that. What is over full comes back to full here, its hue kept.
  const uMapped = uniform(0);
  const full = (c: Node<"vec3">) => c.div(max(max(c.r, max(c.g, c.b)), 1));
  const spreadMat = new MeshBasicNodeMaterial();
  const spreadOf = min(src.sample(screenUV), vec4(TOP));
  spreadMat.colorNode = vec4(select(uMapped.greaterThan(0.5), full(spreadOf.rgb), spreadOf.rgb), spreadOf.a);
  spreadMat.blending = NoBlending;
  const spreadQuad = new QuadMesh(spreadMat);
  const slots = Array.from({ length: GLARE_RUNGS }, () => {
    const weight = uniform(0);
    const reach = uniform(1);
    const blur = new GlareBlurNode(spread, reach, KERNEL, { resolutionScale: 1 / 64 });
    return { weight, reach, blur };
  });
  // A soft camera's picture stands in for the sharp one. With none it reads one empty point, so it costs next to nothing.
  const none = new DataTexture(new Uint16Array(4), 1, 1, RGBAFormat, HalfFloatType);
  none.needsUpdate = true;
  const softFrom = texture(none);
  const uSoft = uniform(0);
  const uSoftReach = uniform(1);
  const softened = new GlareBlurNode(softFrom, uSoftReach, KERNEL, {});
  const read = (p: Parameters<typeof src.sample>[0]) => min(src.sample(p), vec4(TOP));
  // The sharp picture: enlarged by Catmull-Rom when drawn small (both read; the switch picks).
  const plain = read(screenUV);
  const sharp = mix(mix(plain, enlargeNode(read, uSrcSize, screenUV), uEnlarge), vec4(softened.rgb, plain.a), uSoft);
  // The sharp picture keeps what the eye does not scatter; each rung adds its share, blurred to its width.
  let light: Node<"vec3"> = select(uMapped.greaterThan(0.5), full(sharp.rgb), sharp.rgb).mul(uSharp);
  for (const k of slots) light = light.add(min(k.blur.rgb, vec3(TOP)).mul(k.weight));
  // asinh(x) = log(x + sqrt(x² + 1)); a switch by value, never a second shader.
  const print = (exposed: Node<"vec3">): Node<"vec3"> => {
    const level = max(dot(exposed, vec3(0.2126, 0.7152, 0.0722)), float(1e-9));
    const harder = level.mul(pow(level.div(GREY), PRINT - 1));
    const over = harder.div(max(uStretch, float(1e-6)));
    return exposed.mul(mix(float(1), select(uStretch.greaterThan(0), select(over.lessThan(0.01), over, log(over.add(sqrt(over.mul(over).add(1))))).mul(uStretch).div(level), float(1)), uPrint));
  };
  const roundMat = new MeshBasicNodeMaterial();
  roundMat.colorNode = surroundNode(screenUV, (p) => print(spread.sample(p).level(uRoundLevel).rgb.mul(uExposure)), uAspect);
  roundMat.blending = NoBlending;
  const roundQuad = new QuadMesh(roundMat);
  const plainPrint = print(light.mul(uExposure).toVar()).toVar();
  const printed = select(uGraded.greaterThan(0), gradeNode(plainPrint, texture(roundRT.texture).sample(screenUV).rgb, uGrade), plainPrint);
  const shown = select(uMapped.greaterThan(0.5), renderOutput(vec4(clamp(light, 0, 1), 1), NoToneMapping, SRGBColorSpace), renderOutput(vec4(printed, 1), toneChoice() === "neutral" ? NeutralToneMapping : AgXToneMapping, SRGBColorSpace));
  // Interleaved gradient noise (Jimenez 2014), under half a step of 8-bit output either way.
  const n = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  const uClear = uniform(0);
  // Where nothing is drawn on a clear canvas the filter's black is the page's to print (ui-contract `liftCss`): here it
  // would end at the canvas's own edge.
  const empty = clamp(sharp.a, 0, 1).oneMinus().mul(uClear);
  const finished = select(uGraded.greaterThan(0), max(printNode(shown.rgb, uGrade.black, uGrade.white, uGrade.grain.mul(empty.oneMinus()), n.mul(2).sub(1)).sub(uGrade.black.mul(empty)), vec3(0)), shown.rgb);
  const lit = finished.add(vec3(n.sub(0.5).div(255)));
  const cover = clamp(max(sharp.a, max(lit.r, max(lit.g, lit.b))), 0, 1);
  // A plain colour behind (US3): laid under the finished picture, so no tone map or glare moves it off the colour asked for.
  const uBehind = uniform(new Vector3());
  const uPlain = uniform(0);
  // What is solid hides it; light alone (a star's glow, an air's limb) is screened over it, or it would ring itself with dark.
  pipe.outputNode = vec4(lit.add(uBehind.mul(clamp(sharp.a, 0, 1).oneMinus()).mul(clamp(lit, 0, 1).oneMinus()).mul(uPlain)), mix(float(1), cover, uClear.mul(uPlain.oneMinus())));

  // The finish's own shaders built in the background: its passes drawn into a small picture of the canvas's kind (format,
  // samples, depth), so the same pipelines serve the canvas. Drawing on the canvas with one missing would clear it.
  const builds = buildsOf(renderer);
  let ready = false;
  let whole: boolean | undefined;
  let trial: RenderTarget | null = null;
  const tryOut = (): boolean => {
    if (ready) return true;
    if (!trial) {
      trial = new RenderTarget(8, 8, { type: UnsignedByteType, colorSpace: LinearSRGBColorSpace, samples: renderer.samples, depthBuffer: true, stencilBuffer: false });
      if ((renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) trial.texture.internalFormat = (navigator as unknown as { gpu: { getPreferredCanvasFormat(): string } }).gpu.getPreferredCanvasFormat() as typeof trial.texture.internalFormat;
    }
    const was = renderer.getRenderTarget();
    builds.begin();
    // The mean's two pictures have swapped since `prev` was last set, so after a mean it still reads the one written
    // here, and WebGPU refuses a pass that reads what it writes (Earth opened in True at eight minutes, 1 Jan 2027).
    prev.value = acc[accAt]!.texture;
    renderer.setRenderTarget(acc[1 - accAt]!);
    accQuad.render(renderer);
    renderer.setRenderTarget(spreadRT);
    spreadQuad.render(renderer);
    renderer.setRenderTarget(roundRT);
    roundQuad.render(renderer);
    renderer.setRenderTarget(trial);
    pipe.render();
    ready = builds.end().size === 0;
    renderer.setRenderTarget(was);
    if (ready) (trial.dispose(), (trial = null), (accBuilt = true));
    return ready;
  };

  let ladderKey = "";
  /** Set the slots for this frame's ladder: `scale` is the drawing's size against the view. */
  const setLadder = (f: FinishFrame, scale: number) => {
    const rungs = Math.min(GLARE_RUNGS, Math.round(f.rungs ?? GLARE_RUNGS));
    const cap = Math.max(1 / 64, Math.min(1, f.glare_scale ?? 1));
    const key = `${f.glare !== false}|${rungs}|${cap}|${f.pixel_deg}|${scale}`;
    if (key === ladderKey) return;
    ladderKey = key;
    const ladder = f.glare === false || rungs <= 0 ? [] : glareLadder(f.pixel_deg, rungs);
    uSharp.value = 1 - glareTotal(ladder);
    uEnlarge.value = scale < 1 ? 1 : 0;
    slots.forEach((k, i) => {
      const r = ladder[i];
      if (!r) {
        // An unused slot: no share, and the smallest picture so it costs next to nothing.
        k.weight.value = 0;
        k.reach.value = 1;
        k.blur.resolutionScale = 1 / 64;
        return;
      }
      // The rung's width in the drawing's own pixels, and its picture's size against the drawing.
      const { scale: rs, step } = rungScale(r.sigma_px * scale);
      // A smaller rung picture than its blur asks for: the blur's samples spread further apart to keep its width.
      // The blur is sized against the half-size picture it reads.
      const use = Math.min(rs, cap / scale, SPREAD);
      k.weight.value = r.weight;
      k.reach.value = (step * use) / rs;
      k.blur.resolutionScale = use / SPREAD;
    });
  };

  return {
    render(scene, camera, f) {
      const scale = Math.max(0.25, Math.min(1, f.render_scale ?? 1));
      renderer.getDrawingBufferSize(size);
      const w = Math.max(1, Math.round(size.x * scale));
      const h = Math.max(1, Math.round(size.y * scale));
      const samples = (f.samples ?? 1) > 1 ? f.samples! : 0;
      if (sceneRT.samples !== samples) {
        sceneRT.dispose();
        sceneRT.samples = samples;
      }
      // A long exposure lifts light too faint for half floats, so its picture is kept in whole ones. Not with several
      // looks a pixel (WebGPU allows none there), nor where the device cannot blend them.
      const type = f.exposure > HALF_LIFTS && !samples && !f.mapped && (whole ??= wholeFloats(renderer)) ? FloatType : HalfFloatType;
      if (sceneRT.texture.type !== type) {
        for (const a of [sceneRT, ...acc]) (a.dispose(), (a.texture.type = type));
        ready = accBuilt = false;
      }
      if (sceneRT.width !== w || sceneRT.height !== h) {
        sceneRT.setSize(w, h);
        for (const a of acc) a.setSize(w, h);
        spreadRT.setSize(Math.max(1, Math.round(w * SPREAD)), Math.max(1, Math.round(h * SPREAD)));
      }
      uSrcSize.value.set(w, h);
      setLadder(f, scale);
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(sceneRT);
      if (f.late) {
        builds.begin();
        renderer.render(scene, camera);
        const missed = builds.end();
        const then = missed.size ? f.late(missed) : "show";
        if (then === "again") renderer.render(scene, camera);
        renderer.setRenderTarget(was);
        if (!tryOut() || then === "hold") return false;
        renderer.setRenderTarget(sceneRT);
      } else renderer.render(scene, camera);
      // The running mean's pass is built with the first frame, though it is not used yet: built at the first frame at
      // rest instead, its shader held the page 12.5 s on software GL (the browser waits for the GPU's whole backlog to
      // build one), and a press made then waited on it (run-through e2e, the lander's lamps at night, 14 Dec 2026).
      if (!accBuilt && !(f.accumulate !== undefined && f.accumulate >= 0)) {
        accBuilt = true;
        prev.value = acc[accAt]!.texture;
        uWeight.value = 1;
        renderer.setRenderTarget(acc[1 - accAt]!);
        accQuad.render(renderer);
      }
      if (f.accumulate !== undefined && f.accumulate >= 0) {
        accBuilt = true;
        // Frame k of the mean weighs 1/(k+1); frame 0 starts it.
        const into = acc[1 - accAt]!;
        prev.value = acc[accAt]!.texture;
        uWeight.value = 1 / (Math.floor(f.accumulate) + 1);
        renderer.setRenderTarget(into);
        accQuad.render(renderer);
        accAt = 1 - accAt;
        src.value = into.texture;
      } else src.value = sceneRT.texture;
      const soft_px = (f.soft ?? 0) * h;
      uSoft.value = soft_px > 0 ? 1 : 0;
      softFrom.value = soft_px > 0 ? src.value : none;
      const drawn = rungScale(Math.max(soft_px, 0.1));
      uSoftReach.value = drawn.step;
      softened.resolutionScale = drawn.scale;
      uMapped.value = f.mapped ? 1 : 0;
      uExposure.value = f.exposure;
      uStretch.value = Math.max(0, f.stretch ?? 0);
      uPrint.value = Math.max(0, Math.min(1, f.print ?? 1));
      const grade = f.mapped ? undefined : f.grade;
      uGraded.value = grade ? 1 : 0;
      if (f.glare !== false || grade) {
        renderer.setRenderTarget(spreadRT);
        spreadQuad.render(renderer);
      }
      if (grade) {
        uGrade.power.value = grade.power;
        uGrade.colour.value = grade.colour;
        uGrade.local.value = grade.local;
        grade.mix.forEach((row, i) => uGrade.mix[i]!.value.set(...row));
        uGrade.black.value.set(...grade.black);
        uGrade.white.value.set(...grade.white);
        uGrade.grain.value = grade.grain;
        uAspect.value = w / h;
        uRoundLevel.value = Math.max(0, Math.log2(Math.max(spreadRT.width, spreadRT.height) / GRADE.grid));
        renderer.setRenderTarget(roundRT);
        roundQuad.render(renderer);
      }
      renderer.setRenderTarget(was);
      uClear.value = f.clear ? 1 : 0;
      uPlain.value = f.clear && f.behind ? 1 : 0;
      if (f.behind) uBehind.value.set(...f.behind);
      pipe.render();
      return true;
    },
    dispose() {
      trial?.dispose();
      for (const k of slots) k.blur.dispose();
      softened.dispose();
      none.dispose();
      pipe.dispose();
      sceneRT.dispose();
      for (const a of acc) a.dispose();
      accMat.dispose();
      spreadRT.dispose();
      spreadMat.dispose();
      roundRT.dispose();
      roundMat.dispose();
    },
  };
}
