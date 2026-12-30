<!--
  The landing display (RG1): what the ship's own two-colour screen lays over its picture on the way down. Diamonds down
  the real path, the site in the second colour, the craft's figures against its own limits, and an alert when one is past its limit or
  the game master calls it. Every figure is the kernel's descent (renderer landing-display.ts). The second colour never stands alone: the
  site has brackets and its name, a warning has a sign and words, an alert has bars, words and a slow flash.
-->
<script lang="ts">
  import type { RideSample, TubeInks } from "../../../ui-contract/src/index.ts";
  import { drawn, ontoGlass, say, sayNumber } from "../../../ui-contract/src/index.ts";
  import { diamondsAhead, flashOn, landingFigures, SKIN_HOT_K, skinAt, onTape, pastHorizon, siteRing, tapeMarks, upAt, type Alarm, type LandingCraft, type LandingFigures } from "../../../renderer/src/index.ts";

  type V3 = [number, number, number];
  type Pt = [number, number];
  let {
    craft, ride, t_s, lens, w, h, radius_m, site, track, left, place, reach_m, cloud = null, names, f, alarms, alert, seconds, inks, vector = false, glass = 0, still = false, path = true, horizon = true, figures = true,
  }: {
    craft: LandingCraft;
    ride?: RideSample[];
    t_s: number;
    lens: { eye: V3; fwd: V3; up: V3; fov_deg: number };
    w: number;
    h: number;
    radius_m: number;
    /** Where it comes down: the spot, how far its ring reaches, and what it is called. */
    site: { at: V3; ring_m: number; label: string };
    track: readonly { t_s: number; x: number; y: number; z: number }[];
    left: readonly number[];
    place: (t: number) => V3;
    /** Half the width of the craft's own room: the last diamonds are as wide. */
    reach_m: number;
    cloud?: { top_m: number; base_m: number } | null;
    names: { craft: string; phase: string };
    /** The figures of this moment, what is wrong, and whether the screen is in red alert. */
    f: LandingFigures;
    alarms: Alarm[];
    alert: boolean;
    /** The picture's own clock, for the flash. */
    seconds: number;
    /** The campaign's old screens (ui-contract tube.ts): this display's colours, and whether the beam draws it with no raster. */
    inks: TubeInks;
    vector?: boolean;
    /** How curved the glass is that this is drawn on, 0 to 1. */
    glass?: number;
    still?: boolean;
    path?: boolean;
    horizon?: boolean;
    figures?: boolean;
  } = $props();

  const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a: V3): V3 => {
    const l = Math.hypot(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
  const right = $derived(norm(cross(lens.fwd, lens.up)));
  const top = $derived(cross(right, lens.fwd));
  const focal = $derived(h / 2 / Math.tan((lens.fov_deg * Math.PI) / 360));
  /** Where a direction from the eye falls on the picture, or null behind it. */
  const seen = (d: readonly number[]): [number, number] | null => {
    const z = dot(d, lens.fwd);
    return z > 0.02 * Math.hypot(d[0]!, d[1]!, d[2]!) ? [w / 2 + (dot(d, right) / z) * focal, h / 2 - (dot(d, top) / z) * focal] : null;
  };
  const from = (p: readonly number[]) => [p[0]! - lens.eye[0], p[1]! - lens.eye[1], p[2]! - lens.eye[2]];
  // The tube's glass bends the picture (gpu-tube.ts). The page's own filter for that has 256 steps, which show as stairs in a
  // 4K line, so everything here is drawn bent in the first place: each point put where the glass shows it, long lines in
  // short pieces.
  const onto = (x: number, y: number): Pt => {
    const [a, b] = ontoGlass(x / w, y / h, glass);
    return [a * w, b * h];
  };
  const uid = $props.id();
  const tube = `landing-tube-${uid}`;
  const PIECE = 24;
  function draw(ps: readonly (readonly number[] | null)[], close = false): string {
    if (ps.some((p) => !p)) return "";
    const all = close ? [...ps, ps[0]!] : ps;
    let d = "";
    all.forEach((p, i) => {
      const q = all[i - 1];
      const n = q && glass > 0 ? Math.max(1, Math.min(40, Math.ceil(Math.hypot(p![0]! - q[0]!, p![1]! - q[1]!) / PIECE))) : 1;
      for (let k = 1; k <= n; k++) {
        const s = k / n;
        const [x, y] = onto(q ? q[0]! + (p![0]! - q[0]!) * s : p![0]!, q ? q[1]! + (p![1]! - q[1]!) * s : p![1]!);
        d += `${i ? "L" : "M"}${drawn(x)} ${drawn(y)}`;
      }
    });
    return close ? d + "Z" : d;
  }
  /** Where words stand, turned as the glass turns a level line there. */
  function stand(x: number, y: number): string {
    const [a, b, c] = [onto(x - 8, y), onto(x + 8, y), onto(x, y)];
    return `translate(${drawn(c[0])} ${drawn(c[1])}) rotate(${drawn((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, 2)})`;
  }
  const box = (x: number, y: number, wide: number, high: number) => draw([[x, y], [x + wide, y], [x + wide, y + high], [x, y + high]], true);

  // Everything is laid out in hundredths of the picture's height (or of a narrow one's width), so it is the same screen in a
  // card, on a wall and in a 4K film. Letters never go under what can be read.
  const u = $derived(Math.min(h, w * 0.62) / 100);
  const fs = $derived(Math.max(11, 2.9 * u));
  const narrow = $derived(w < 60 * fs * 0.75 || w < h * 1.05);
  /** The alert's own hundredth, larger on a narrow screen, and its middle: under the word for what is falling, whose letters keep a least size. */
  const au = $derived(narrow ? 1.6 * u : u);
  const alertY = $derived(Math.max(0.17 * h, 0.095 * h + Math.max(16, 0.028 * h) + 8 + 4 * au));
  /** Clear of the curved glass's rim. */
  const edge = $derived({ x: Math.max(12, 0.055 * w), y: Math.max(12, 0.065 * h) });

  const lit = $derived(flashOn(seconds, still));
  /** A figure that runs keeps its places: 38.0 between 38.1 and 37.9, or its text jumps sideways at every whole number. */
  const kept = (text: string, sig: number) =>
    text.replace(/^(-?)(\d+)(?:\.(\d+))?/, (_, sign: string, whole: string, part = "") => {
      const places = Math.max(part.length, sig - whole.length);
      return sign + whole + (places > 0 ? `.${part.padEnd(places, "0")}` : "");
    });
  const figure = (v: number, kind: "length" | "speed") => {
    const sig = Math.abs(v) < 100 ? 2 : 3;
    return kept(say(v, kind, undefined, { sig }).text, sig);
  };
  const metres = (m: number) => figure(m, "length");
  const speed = (v: number) => figure(v, "speed");
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  const diamonds = $derived.by(() => {
    if (!path) return [];
    const all = diamondsAhead(track, left, t_s, place, lens.eye, radius_m, reach_m).map((d) => ({ d, p: d.corners.map((c) => seen(from(c))) }));
    return all.map(({ d, p }, i) => ({ path: draw(p, true), width: p[0] && p[2] ? Math.abs(p[0][0] - p[2][0]) : Infinity, side: p[0], ends: p.flatMap((c) => (c ? [onto(...c)] : [])), o: Math.min(1, (1 - d.near) * 5) * (1 - 0.09 * i), t_s: d.t_s })).filter((x) => x.path);
  });
  /** The one diamond worth reading: near enough to tell from the rest, far enough to be whole. */
  const next = $derived(diamonds.find((d) => d.width < 0.34 * h && d.width > 6 * u) ?? null);
  const nextIs = $derived(next ? landingFigures(craft, ride, next.t_s) : null);

  const spot = $derived.by(() => {
    const to = from(site.at);
    const p = seen(to);
    const ring = siteRing(site.at, site.ring_m).map((q) => seen(from(q)));
    const r = p ? Math.max(4.2 * u, 1.25 * Math.max(0, ...ring.map((q) => (q ? Math.abs(q[0] - p[0]) : 0)))) : 0;
    const inside = !!p && p[0] > edge.x && p[0] < w - edge.x && p[1] > edge.y && p[1] < h - edge.y;
    // Out of the picture: which way to turn to find it.
    const [dx, dy] = [dot(to, right), -dot(to, top)];
    const l = Math.hypot(dx, dy) || 1;
    return { p, r: Math.min(r, 0.42 * h), ring: draw(ring, true), inside, hidden: pastHorizon(lens.eye, site.at, radius_m), way: [dx / l, dy / l] as const };
  });
  const brackets = $derived.by(() => {
    if (!spot.p) return "";
    const [x, y] = spot.p;
    const [r, k] = [spot.r, spot.r * 0.42];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => draw([[x + a! * r, y + b! * (r - k)], [x + a! * r, y + b! * r], [x + a! * (r - k), y + b! * r]])).join("");
  });

  /** Where it is going now: the winged ring every flight display has. */
  const going = $derived.by(() => {
    const [a, b] = [place(t_s), place(t_s + 0.5)];
    const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    return Math.hypot(v[0]!, v[1]!, v[2]!) > 0.05 ? seen(v) : null;
  });
  const rungs = $derived.by(() => {
    if (!horizon) return [];
    const up = upAt(lens.eye, radius_m) as V3;
    const side = norm(cross(lens.fwd, up));
    const ahead = cross(up, side);
    return [-30, -20, -10, 0, 10, 20].flatMap((deg) => {
      const a = (deg * Math.PI) / 180;
      const wide = deg === 0 ? 0.42 : 0.12;
      const at = (s: number) => [0, 1, 2].map((k) => ahead[k]! * Math.cos(a) + up[k]! * Math.sin(a) + side[k]! * s * Math.cos(a));
      const ends = [-wide, -wide / 2.4, wide / 2.4, wide].map((s) => seen(at(s)));
      return ends.every((e) => e && e[1] > edge.y && e[1] < h - edge.y) ? [{ deg, ends: ends as Pt[] }] : [];
    });
  });

  // The two tapes: equal ratios, so one scale serves from orbit to the last metre.
  const DECADES = 0.75;
  const tape = $derived({ top: 0.22 * h, foot: 0.68 * h, mid: 0.45 * h, half: 0.23 * h });
  const y = (at: number) => tape.mid - at * tape.half;
  const heights = $derived(tapeMarks(f.height_m, DECADES, 1));
  const speeds = $derived(tapeMarks(f.speed_m_s, DECADES, 0.5));
  const short = (v: number) => (v >= 1000 ? `${v / 1000}k` : `${v}`);
  const litAt = $derived(craft.lit_s !== null && t_s < craft.lit_s ? landingFigures(craft, ride, craft.lit_s).height_m : null);
  const heightMarks = $derived(
    [...(litAt ? [{ v: litAt, says: "ENGINES" }] : []), ...(cloud ? [{ v: cloud.top_m, says: "CLOUD TOP" }, { v: cloud.base_m, says: "CLOUD BASE" }] : [])].filter((m) => m.v > 1).map((m) => ({ ...m, at: onTape(f.height_m, m.v, DECADES, 1) })).filter((m) => Math.abs(m.at) <= 1),
  );
  const safeAt = $derived(onTape(f.speed_m_s, craft.touchdown_m_s, DECADES, 0.5));

  const bars = $derived([
    ...(f.thrust === null ? [] : [{ id: "thrust", says: "THRUST", v: f.thrust, bad: false }]),
    ...(f.fuel === null ? [] : [{ id: "fuel", says: "FUEL", v: f.fuel, bad: f.fuel < 0.1 }]),
    ...(Number.isFinite(craft.heat_limit) ? [{ id: "heat", says: "HEAT", v: f.heat, bad: f.heat > 0.75, limit: true }] : []),
    { id: "hull", says: "HULL", v: f.hull, bad: f.hull > 0.75, limit: true },
  ]);

  /** How hot the hull is, while the air heats it: a strip from the nose to the stern, each part as full as it is near its limit. */
  const limit_k = $derived(Number.isFinite(craft.heat_limit) ? skinAt(craft.heat_limit) : null);
  const heatOf = (k: number) => say(k, "temperature", { what: "surface" }, { sig: 3 }).text;
  const hull = $derived.by(() => {
    if (narrow || !(f.skin_k[0]! > SKIN_HOT_K)) return null;
    const [W, H] = [54 * u, 3 * u];
    const n = f.skin_k.length;
    const cells = f.skin_k.map((k, i) => ({ k, x: (W * i) / n, wide: W / n - (i < n - 1 ? 0.8 * u : 0), full: limit_k ? Math.min(1, k / limit_k) : 0 }));
    return { X: 0.568 * w - W / 2, Y: h - edge.y - 1.5 * u - 1.5 * fs - H, W, H, cells, bad: f.heat > 0.75 };
  });

  /** The whole way down from the side, both ways by equal ratios. */
  const side = $derived.by(() => {
    const [W, H] = [30 * u, 13 * u];
    const all = track.map((p, i) => ({ t: p.t_s, r: Math.max(1, left[i]!), z: Math.max(1, landingFigures(craft, undefined, p.t_s).height_m) }));
    const [rm, zm] = [Math.log10(Math.max(10, ...all.map((a) => a.r))), Math.log10(Math.max(10, ...all.map((a) => a.z)))];
    const [X, Y] = [w - edge.x - 3.5 * u - W, h - edge.y - 1.5 * u - H];
    return { X, Y, W, H, at: (r: number, z: number): [number, number] => [X + W * (1 - Math.log10(Math.max(1, r)) / rm), Y + H * (1 - Math.log10(Math.max(1, z)) / zm)], all };
  });
  const sideNow = $derived.by(() => {
    const i = track.findIndex((p) => p.t_s >= t_s);
    const k = i <= 0 ? 0 : (t_s - track[i - 1]!.t_s) / Math.max(1e-6, track[i]!.t_s - track[i - 1]!.t_s);
    const m = i < 0 ? 0 : i === 0 ? left[0]! : left[i - 1]! + (left[i]! - left[i - 1]!) * k;
    return side.at(Math.max(1, m), f.height_m);
  });
  const said = $derived(alert ? `${inks.alertWords}. ${alarms.filter((a) => a.level === "danger").map((a) => a.why).join(". ")}` : alarms.map((a) => `${a.says}. ${a.why}`).join(". "));
  const shown = $derived(alarms.slice(0, 3));
</script>

<svg class="display" viewBox="0 0 {Math.max(1, w)} {Math.max(1, h)}" class:vector style:--ink={inks.ink} style:--red={inks.alert} style:--aim={inks.target} style:--ground={inks.ground} style:--line="{Math.max(1.2, 0.28 * u)}px" style:font-size="{fs}px" stroke-width={Math.max(1.2, 0.28 * u)} aria-hidden="true" data-landing-display data-diamonds={diamonds.length} data-site={spot.inside ? "in" : "out"} data-alert={alert ? "red" : undefined} data-alarms={alarms.map((a) => a.id).join(" ") || undefined}>
  {#snippet word(x: number, y: number, says: string, cls = "", anchor: "start" | "middle" | "end" = "start", size: number | null = null)}
    <text class={cls} transform={stand(x, y)} text-anchor={anchor} style:font-size={size ? `${size}px` : undefined}>{says}</text>
  {/snippet}
  {#each rungs.filter((r) => !(figures && hull && r.ends[1]![1] > hull.Y - 2.6 * fs)) as r (r.deg)}
    <path class="thin" d={draw([r.ends[0]!, r.ends[1]!]) + draw([r.ends[2]!, r.ends[3]!])} stroke-dasharray={r.deg < 0 ? `${1.2 * u} ${0.8 * u}` : undefined} data-rung={r.deg} />
    {#if r.deg}{@render word(r.ends[3]![0] + 0.8 * u, r.ends[3]![1] + 0.3 * fs, `${Math.abs(r.deg)}°`, "small dim")}{/if}
  {/each}

  <!-- Nothing is drawn past the edge of the tube. -->
  <clipPath id={tube}><path d={box(0, 0, w, h)} /></clipPath>
  <g clip-path="url(#{tube})">
  {#each diamonds as d (d.t_s)}<path class="diamond" class:next={d === next} d={d.path} opacity={d.o} data-diamond />{#if vector}{#each d.ends as c, i (i)}<circle class="point" cx={c[0]} cy={c[1]} r={0.42 * u} opacity={d.o} />{/each}{/if}{/each}
  {#if next?.side && nextIs && !narrow}
    {@render word(next.side[0] + u, next.side[1] - 0.2 * fs, metres(nextIs.height_m), "small")}
    {@render word(next.side[0] + u, next.side[1] + 0.8 * fs, speed(nextIs.speed_m_s), "small")}
  {/if}

  {#if spot.inside && spot.p}
    {@const [sx, sy] = spot.p}
    {@const under = sy + spot.r + 1.2 * fs}
    <g class="aim" data-landing-site>
      {#if spot.ring && !spot.hidden}<path d={spot.ring} />{/if}
      <path class="thick" d={brackets} stroke-dasharray={spot.hidden ? `${u} ${0.7 * u}` : undefined} />
      <path d={draw([[sx - 0.9 * u, sy], [sx + 0.9 * u, sy]]) + draw([[sx, sy - 0.9 * u], [sx, sy + 0.9 * u]])} />
      {@render word(sx, under < 0.74 * h ? under : Math.max(0.3 * h, sy - spot.r - 0.6 * fs), `${site.label.toUpperCase()}${spot.hidden ? " (OVER THE HORIZON)" : ""}`, "", "middle")}
    </g>
  {:else}
    {@const c = [w / 2 + spot.way[0] * 0.3 * h, h / 2 + spot.way[1] * 0.3 * h] as const}
    {@const tip = (along: number, over: number) => [c[0] + (along * spot.way[0] - over * spot.way[1]) * u, c[1] + (along * spot.way[1] + over * spot.way[0]) * u]}
    <g class="aim" data-landing-site="way">
      <path class="thick" d={draw([tip(-2.2, -2.2), tip(0, 0), tip(-2.2, 2.2)]) + draw([tip(-4.6, -2.2), tip(-2.4, 0), tip(-4.6, 2.2)])} />
      {@render word(c[0], c[1] - 3.4 * u, "SITE", "", "middle")}
    </g>
  {/if}

  {#if going}
    {@const [gx, gy] = going}
    {@const r = 1.5 * u}
    <path class="thick" d={draw(Array.from({ length: 20 }, (_, i) => [gx + r * Math.cos((i * Math.PI) / 10), gy + r * Math.sin((i * Math.PI) / 10)]), true) + draw([[gx - r, gy], [gx - 2.7 * r, gy]]) + draw([[gx + r, gy], [gx + 2.7 * r, gy]]) + draw([[gx, gy - r], [gx, gy - 2.1 * r]])} data-going />
  {/if}

  </g>

  {#if figures}
    {@render word(edge.x + 1.5 * u, edge.y + fs, names.craft.toUpperCase())}
    {@render word(edge.x + 1.5 * u, edge.y + 2.2 * fs, names.phase.toUpperCase(), "dim")}
    {@render word(w - edge.x - 1.5 * u, edge.y + fs, `DOWN IN ${clock(f.to_go_s)}`, "", "end")}
    {@render word(w - edge.x - 1.5 * u, edge.y + 2.2 * fs, `SITE ${metres(f.range_m)}`, "dim", "end")}

    {#if !narrow}
      <!-- Speed at the left, height at the right. -->
      {@const lx = edge.x + 3.5 * u}
      {@const rx = w - edge.x - 3.5 * u}
      {@const bw = 8.2 * fs}
      {#snippet scale(x: number, way: 1 | -1, marks: { v: number; at: number; big: boolean }[], taken: number[])}
        <path class="thin" d={draw([[x, tape.top], [x, tape.foot]])} />
        {#each marks as m (m.v)}
          <path class="thin" d={draw([[x, y(m.at)], [x + way * (m.big ? 2 : 1.1) * u, y(m.at)]])} />
          {#if m.big && Math.abs(y(m.at) - tape.mid) > 1.6 * fs && taken.every((a) => Math.abs(y(a) - y(m.at)) > fs)}{@render word(x + way * 2.8 * u, y(m.at) + 0.3 * fs, short(m.v), "small dim", way > 0 ? "start" : "end")}{/if}
        {/each}
      {/snippet}
      {@render scale(lx, 1, speeds, Math.abs(safeAt) <= 1 ? [safeAt] : [])}
      {@render scale(rx, -1, heights, heightMarks.map((m) => m.at))}
      {#if Math.abs(safeAt) <= 1}
        <g class="aim">
          <path class="solid" d={draw([[lx, y(safeAt)], [lx - 1.8 * u, y(safeAt) - 1.1 * u], [lx - 1.8 * u, y(safeAt) + 1.1 * u]], true)} />
          {#if Math.abs(y(safeAt) - tape.mid) > 1.6 * fs}<path d={draw([[lx, y(safeAt)], [lx + 3 * u, y(safeAt)]])} />{@render word(lx + 3.6 * u, y(safeAt) + 0.3 * fs, "SAFE TO LAND", "small")}{/if}
        </g>
      {/if}
      {#each heightMarks as m, i (i)}
        <path class="solid" d={draw([[rx, y(m.at)], [rx + 1.8 * u, y(m.at) - 1.1 * u], [rx + 1.8 * u, y(m.at) + 1.1 * u]], true)} />
        {#if Math.abs(y(m.at) - tape.mid) > 1.6 * fs}<path class="thin" d={draw([[rx, y(m.at)], [rx - 3 * u, y(m.at)]])} />{@render word(rx - 3.6 * u, y(m.at) + 0.3 * fs, m.says, "small", "end")}{/if}
      {/each}
      <g data-tape="speed">
        <path class="box" d={draw([[lx, tape.mid], [lx + 1.6 * u, tape.mid - 1.05 * fs], [lx + 1.6 * u + bw, tape.mid - 1.05 * fs], [lx + 1.6 * u + bw, tape.mid + 1.05 * fs], [lx + 1.6 * u, tape.mid + 1.05 * fs]], true)} />
        {@render word(lx + 1.6 * u + bw - 0.4 * fs, tape.mid + 0.46 * fs, speed(f.speed_m_s), "figure", "end", 1.35 * fs)}
        {@render word(lx, tape.top - 0.8 * fs, "SPEED")}
        {@render word(lx, tape.foot + 1.6 * fs, `${f.sink_m_s >= 0 ? "SINKING" : "CLIMBING"} ${speed(Math.abs(f.sink_m_s))}`)}
        {@render word(lx, tape.foot + 2.8 * fs, `${f.g > 0.75 ? "▲ " : ""}${sayNumber(f.felt_g, 3, { decimals: 1 })} g`, f.g > 0.75 ? "red" : "")}
      </g>
      <g data-tape="height">
        <path class="box" d={draw([[rx, tape.mid], [rx - 1.6 * u, tape.mid - 1.05 * fs], [rx - 1.6 * u - bw, tape.mid - 1.05 * fs], [rx - 1.6 * u - bw, tape.mid + 1.05 * fs], [rx - 1.6 * u, tape.mid + 1.05 * fs]], true)} />
        {@render word(rx - 1.6 * u - 0.4 * fs, tape.mid + 0.46 * fs, metres(f.height_m), "figure", "end", 1.35 * fs)}
        {@render word(rx, tape.top - 0.8 * fs, "HEIGHT", "", "end")}
      </g>
    {:else}
      {@render word(edge.x + 1.5 * u, h - edge.y - 3.8 * fs, metres(f.height_m), "figure", "start", 1.35 * fs)}
      {@render word(w - edge.x - 1.5 * u, h - edge.y - 3.8 * fs, speed(f.speed_m_s), "figure", "end", 1.35 * fs)}
    {/if}

    {#each bars as b, i (b.id)}
      {@const bx = edge.x + (narrow ? 1.5 : 3.5) * u}
      {@const by = h - edge.y - 1.5 * u - ((narrow ? Math.min(2, bars.length) : bars.length) - 1 - i) * 1.25 * fs}
      {@const wide = (narrow ? 7 : 11) * fs}
      {@const at = bx + 4.8 * fs}
      {#if !narrow || i < 2}
        <g class:red={b.bad} data-bar={b.id}>
          {@render word(bx, by, b.says)}
          <path class="thin" d={box(at, by - 0.72 * fs, wide, 0.72 * fs)} />
          {#if b.v > 0.004}<path class="solid" d={box(at, by - 0.72 * fs, wide * Math.min(1, b.v), 0.72 * fs)} />{/if}
          {@render word(at + wide + 0.6 * fs, by, `${b.bad ? "▲ " : ""}${Math.round(b.v * 100)}%`)}
        </g>
      {/if}
    {/each}

    {#if hull}
      <g data-hull-heat class:red={hull.bad}>
        {@render word(hull.X, hull.Y - 1.5 * fs, "HULL SKIN")}
        {@render word(hull.X + hull.W, hull.Y - 1.3 * fs, `${hull.bad ? "▲ " : ""}${heatOf(hull.cells[0]!.k)}`, "figure", "end", 1.9 * fs)}
        {#each hull.cells as c, i (i)}
          <path class="thin" d={box(hull.X + c.x, hull.Y - 0.5 * fs, c.wide, hull.H)} />
          <path class="solid" d={box(hull.X + c.x, hull.Y - 0.5 * fs, c.wide * c.full, hull.H)} />
          {@render word(hull.X + c.x, hull.Y + hull.H + 0.6 * fs, hull.cells.length > 1 ? `${["NOSE", "MID", "STERN"][i]} ${heatOf(c.k).replace(/\s*[^\d\s]+$/, "")}` : "", "small dim")}
        {/each}
        {#if limit_k}{@render word(hull.X + hull.W, hull.Y + hull.H + 1.7 * fs, `LIMIT ${heatOf(limit_k)}`, "small dim", "end")}{/if}
      </g>
    {/if}

    {#if !narrow}
      {@const [ex, ey] = [side.X + side.W, side.Y + side.H]}
      <g data-side-view>
        <path class="thin" d={draw([[side.X, ey], [ex, ey]])} />
        <path d={draw(side.all.map((a) => side.at(a.r, a.z)))} />
        <g class="aim"><path class="thick" d={box(ex - 1.3 * u, ey - 1.3 * u, 2.6 * u, 2.6 * u)} /></g>
        <path class="solid" d={draw([[sideNow[0], sideNow[1] - 1.4 * u], [sideNow[0] + 1.4 * u, sideNow[1]], [sideNow[0], sideNow[1] + 1.4 * u], [sideNow[0] - 1.4 * u, sideNow[1]]], true)} />
      </g>
    {/if}
  {/if}

  {#if alert}
    {@const [bw, bh] = [40 * au, 8 * au]}
    <g class="red" clip-path="url(#{tube})" data-red-alert opacity={lit ? 1 : 0.45}>
      {#each [0, h - 3.4 * u] as by, k (k)}{#each Array.from({ length: Math.ceil(w / (4 * u)) + 1 }) as _, i (i)}<path class="solid" d={draw([[(i - 1) * 4 * u, by + 3.4 * u], [((i - 1) * 4 + 3.4) * u, by], [((i - 1) * 4 + 5.4) * u, by], [((i - 1) * 4 + 2) * u, by + 3.4 * u]], true)} />{/each}{/each}
      <path class={lit ? "solid" : "box"} d={box(w / 2 - bw / 2, alertY - bh / 2, bw, bh)} />
      {@render word(w / 2, alertY + 1.9 * au, inks.alertWords.toUpperCase(), lit ? "alert on" : "alert", "middle", 5.4 * au)}
    </g>
  {/if}
  {#each shown as a, i (a.id)}
    <g class="red" data-alarm={a.id} opacity={a.level === "danger" && !lit ? 0.5 : 1}>
      {@render word(w / 2, (alert ? alertY + 4 * au : 0.13 * h) + (i + 1) * 1.6 * fs, `▲ ${a.says}`, "", "middle")}
    </g>
  {/each}
</svg>
<p class="said" role="status">{said}</p>

<style>
  .display {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    font-family: var(--sse-font-mono);
    font-weight: 600;
    --now: var(--ink);
  }
  .red {
    --now: var(--red);
  }
  .aim {
    --now: var(--aim);
  }
  /* The beam's own glow; the picture under it has its bright points already. */
  .vector g > path,
  .vector > path {
    filter: drop-shadow(0 0 2px var(--now));
  }
  path {
    fill: none;
    stroke: var(--now);
  }
  /* Where the beam turns it dwells, and burns whiter. */
  .point {
    fill: color-mix(in srgb, var(--now) 40%, white);
    filter: drop-shadow(0 0 3px var(--now)) drop-shadow(0 0 7px var(--now));
  }
  .thin {
    opacity: 0.6;
  }
  .thick,
  .next {
    stroke-width: calc(1.7 * var(--line, 1.6px));
  }
  .solid {
    fill: var(--now);
    stroke: none;
  }
  .box {
    fill: var(--ground);
  }
  text {
    fill: var(--now);
    stroke: var(--ground);
    stroke-width: 0.22em;
    paint-order: stroke;
    letter-spacing: 0.04em;
  }
  .small {
    font-size: 0.82em;
  }
  .dim {
    opacity: 0.75;
  }
  .figure {
    letter-spacing: 0;
  }
  .alert {
    font-weight: 800;
    letter-spacing: 0.12em;
    stroke: none;
  }
  .alert.on {
    fill: var(--ground);
  }
  .said {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    margin: 0;
  }
</style>
