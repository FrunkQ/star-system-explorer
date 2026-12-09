// V3 gap item 14, stage 3: draw a designed ship in 3D (WebGPU, else WebGL2). The buffers come from ship-mesh.ts,
// built once from the layout; this only wraps them in the material library's materials for the style's skin
// (materials/, YD9), lights them with one star
// and turns the camera. A layer of the world stage (step D): the stage makes the canvas's renderer, sizes it and runs
// the frames; this is the ship's scene on it. Hot radiators glow with the colour of a body at their temperature (Planck, through the
// sky's thermal colour table), dimmed by the style of display rather than physics: the glow is there to be seen.
import { AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, LatheGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Vector2, Vector3 } from "three";
import type { StageDevice } from "./stage/stage.ts";
import { wireGround, wireTwin, type WireLook } from "./wire-look.ts";
import { shipMesh, type ShipMesh, type SkinSpec, type Surface } from "./ship-mesh.ts";
import { Library, skinMaterial, type Looks } from "./materials/library.ts";
import { materialMaker, type LibMaterial } from "./materials/gpu-material.ts";
import { starRgb } from "./sky.ts";
import type { ShipLayout } from "./ship-design.ts";

export interface ShipView3D {
  readonly backend: "webgpu" | "webgl2";
  readonly mesh: ShipMesh;
  /** Turn the camera on the stage's renderer, already sized `width` by `height`: yaw and pitch in degrees about the ship's centre; `zoom` 1 frames the whole ship, or with
   * `frame: "hull"` the ship without its radiators (which may be kilometres across). */
  draw(o: { yaw_deg: number; pitch_deg: number; zoom?: number; frame?: "all" | "hull" | "front"; /** Slide across the view, in framed radii: [right, up]. */ pan?: [number, number]; width: number; height: number; ground: string; glow?: boolean; /** Wireframe (WF1): the ship through the shared Wireframe looks (wire-look.ts), its lines in `line`. */ wire?: { look: WireLook; line: string } | null }): void;
  dispose(): void;
}

/**
 * The ship's scene for a layer stage (`stage.setLayer(shipLayer(...))`): built once on the stage's renderer; later
 * draws only move the camera. `segments` comes from the device tier. Ground "transparent" needs a stage made `clear`.
 */
export function shipLayer(l: ShipLayout, skin: SkinSpec, o: { segments: number; seed: number; /** An aerobraking pass at its hottest (ship-abilities passGlow): radiators folded away, the shield glowing at its face temperature, the bow shock ahead. */ pass?: { shield_k: number; standoff_rn: number; shock_curve_rn: number; glow: number }; /** The material library's pack data (base-ships `built_materials`, `built_textures`: library.ts readLooks), and any looks the build adds. */ looks?: readonly Looks[] }): (d: StageDevice) => ShipView3D {
  return (d) => buildShip(d, l, skin, o);
}

function buildShip({ renderer, backend }: StageDevice, l: ShipLayout, skin: SkinSpec, o: Parameters<typeof shipLayer>[2]): ShipView3D {
  // Texture coordinates in plain metres: the library's textures are sized in metres (the skin's panel size is its
  // panels layer's scale).
  const mesh = shipMesh(l, { segments: o.segments, panel_m: 1 });
  const scene = new Scene();
  // The star's light as the scene's key light gives a white surface 3/π back (three's Lambert): glow is measured on it.
  const maker = materialMaker(new Library(...(o.looks ?? [])), { backend, white: 3 / Math.PI });
  const heat = l.needs.radiator_k;
  // Each surface's library material, and the glow this view adds to it (radiators' heat, the shield in a pass).
  const surfaces: { lm: LibMaterial; glow: [number, number, number] | null; strength: number }[] = [];
  const solids: Mesh[] = [];
  const glowMaterials: MeshBasicMaterial[] = [];
  const geometries: BufferGeometry[] = [];
  for (const [name, b] of Object.entries(mesh.surfaces) as [Surface, NonNullable<ShipMesh["surfaces"][Surface]>][]) {
    // In a pass the radiators are folded behind the shield (ship-abilities notes), so they are not drawn.
    if (o.pass && name === "radiators") continue;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(b.positions, 3));
    g.setAttribute("normal", new BufferAttribute(b.normals, 3));
    g.setAttribute("uv", new BufferAttribute(b.uvs, 2));
    g.setIndex(new BufferAttribute(b.indices, 1));
    const s = (name === "shield" ? skin.surfaces.shield : skin.surfaces[name]) ?? skin.surfaces.hull;
    const lm = maker.make(skinMaterial(maker.library, `skin.${name}`, s, skin));
    let glow: [number, number, number] | null = null;
    let strength = 0;
    if (name === "shield" && o.pass) (glow = starRgb(o.pass.shield_k)), (strength = 0.4 + 1.6 * o.pass.glow);
    if (name === "radiators" && heat > 0) (glow = starRgb(heat)), (strength = Math.min(2, 0.6 * (heat / 1500) ** 4));
    surfaces.push({ lm, glow, strength });
    geometries.push(g);
    const solid = new Mesh(g, lm.material);
    solids.push(solid);
    scene.add(solid);
  }
  // The bow shock: a paraboloid shell standing off the shield's nose, drawn as glowing gas (a display choice).
  const shieldPiece = l.pieces.find((p) => p.system === "shield");
  if (o.pass && shieldPiece && l.fit?.shield) {
    const rn = l.fit.shield.nose_r;
    const front = shieldPiece.x1 + o.pass.standoff_rn * rn;
    const rs = o.pass.shock_curve_rn * rn;
    const reach = 1.6 * shieldPiece.r0;
    const pts = Array.from({ length: 24 }, (_, i) => {
      const r = (reach * i) / 23;
      return new Vector2(r, front - (r * r) / (2 * rs));
    });
    const g = new LatheGeometry(pts, o.segments);
    // The lathe turns about its own y axis; the ship's axis is x.
    g.rotateZ(-Math.PI / 2);
    const m = new MeshBasicMaterial({ color: new Color(...starRgb(Math.min(12000, 1.6 * o.pass.shield_k))), transparent: true, opacity: 0.15 + 0.45 * o.pass.glow, blending: AdditiveBlending, side: DoubleSide, depthWrite: false });
    geometries.push(g);
    scene.add(new Mesh(g, m));
    glowMaterials.push(m);
  }
  // Wireframe (WF1): the hull's own meshes through the shared looks; the bow shock's glow is not drawn there.
  const twin = wireTwin(solids, scene);
  const sun = new DirectionalLight(0xffffff, 3);
  sun.position.set(0.4, 0.8, 0.45);
  scene.add(sun, new AmbientLight(0xffffff, 0.25));
  const sphere = ([lo, hi]: ShipMesh["bounds"]) => ({
    centre: new Vector3((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2),
    radius: 0.5 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]),
  });
  const whole = sphere(mesh.bounds);
  const hull = sphere(mesh.hull_bounds);
  const front = Number.isFinite(mesh.front_bounds[0][0]) ? sphere(mesh.front_bounds) : hull;
  const camera = new PerspectiveCamera(35, 1, hull.radius * 1e-2, whole.radius * 20);
  return {
    backend,
    mesh,
    draw(v) {
      camera.aspect = v.width / v.height;
      const { centre, radius } = v.frame === "hull" ? hull : v.frame === "front" ? front : whole;
      const dist = radius / Math.sin((camera.fov * Math.PI) / 360) / (v.zoom ?? 1);
      const yaw = (v.yaw_deg * Math.PI) / 180;
      const pitch = (v.pitch_deg * Math.PI) / 180;
      // Slide the point looked at across the view: right is along -sin(yaw), cos(yaw); up is the tilted vertical.
      const [px, py] = v.pan ?? [0, 0];
      const right = new Vector3(-Math.sin(yaw), Math.cos(yaw), 0);
      const up = new Vector3(-Math.sin(pitch) * Math.cos(yaw), -Math.sin(pitch) * Math.sin(yaw), Math.cos(pitch));
      const at = centre.clone().addScaledVector(right, (px * radius) / (v.zoom ?? 1)).addScaledVector(up, (py * radius) / (v.zoom ?? 1));
      camera.position.set(at.x + dist * Math.cos(pitch) * Math.cos(yaw), at.y + dist * Math.cos(pitch) * Math.sin(yaw), at.z + dist * Math.sin(pitch));
      camera.up.set(0, 0, 1);
      camera.lookAt(at);
      camera.updateProjectionMatrix();
      for (const f of surfaces) f.lm.addGlow(f.glow, v.glow === false ? 0 : f.strength);
      const ground = v.ground === "transparent" ? "#000000" : v.ground;
      twin.show(v.wire?.look ?? null, v.wire?.line ?? "#ffffff", ground);
      for (const m of glowMaterials) m.visible = !v.wire;
      scene.background = v.wire ? new Color(wireGround(v.wire.look, ground)) : v.ground === "transparent" ? null : new Color(v.ground);
      renderer.render(scene, camera);
    },
    dispose() {
      twin.dispose();
      for (const g of geometries) g.dispose();
      maker.dispose();
      for (const m of glowMaterials) m.dispose();
    },
  };
}
