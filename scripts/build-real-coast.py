#!/usr/bin/env python3
"""Pack which side of the sea a measured world's low ground lies on (track L7m, real coasts).

A world's globe files (`build-real-ground.py`) step their heights by a thousandth of the sample spacing (19 m on
Earth's finest), so a delta a few metres above the sea is stored as the sea's own level, and a sample half land and
half sea is stored as their mean. This writes two small layers on the same tile grid and in the same SRG1 format, in
whole metres:

- `<world>-coast-L*.srg`: what to add to the stored height. Only samples within one step of the sea, or stored on the
  wrong side of it, get one: the median height of the sample's land where the outline says it is mostly land, of its
  sea floor where mostly sea. An island too small to be most of any sample keeps the one sample it fills best.
- `<world>-water-L*.srg`: how high the sea's water stands or would stand there, against the datum. 0 nearly
  everywhere. A sea cut off from the ocean has its own surface's level (the Caspian). Dry ground below the datum has a
  level under its floor, because no sea reaches it: it stays low, and stays dry.

Nearly every sample is 0, so each level is stored by itself (the format's version 2) and not against its parent.

The outline settles only today's side. The heights stay heights, so another sea level moves the coast.

Usage:
    build-real-coast.py <world> <globe_dir> <radius_m> <land.geojson> <tiles_dir> <out_dir>

`globe_dir` holds `<world>-L*.srg` (and `<world>-ice-L*.srg`: ground under ice is left alone). `land.geojson` is the
world's land as polygons in degrees (Earth: Natural Earth 1:10m land, public domain). `tiles_dir` holds Terrarium PNG
tiles named `{x}-{y}.png` of one zoom level given by `zoom` in its `zoom.txt`; only tiles near the coast and low
ground are needed. Needs numpy, scipy, rasterio and pillow (scratch tooling only; nothing here runs in the app).
"""
import glob
import importlib.util
import json
import os
import struct
import sys
import warnings

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("build_real_detail", os.path.join(HERE, "build-real-detail.py"))
det = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(det)
g = det.g
S = g.S
PAD = 4  # samples kept round a tile while neighbours are looked at; the file keeps one
OUTLINE = 100  # outline cells per degree
FLAT = 2  # metres a water surface may vary by in the source's heights
FINE = 4096  # sub-samples along a face's side, whatever the level


def chain(folder, name):
    levels, parents = [], {}
    for p in sorted(glob.glob(os.path.join(folder, f"{name}-L[0-9].srg"))):
        _, parents = det.decode_file(p, parents)
        levels.append((parents, struct.unpack_from("<H", open(p, "rb").read(), 8)[0]))
    return levels


def heights(folder):
    """The fine heights as one Web Mercator array (NaN where no tile is held), its cells two tile pixels wide."""
    from PIL import Image
    n = 2 ** int(open(os.path.join(folder, "zoom.txt")).read())
    a = np.full((n * 128, n * 128), np.nan, np.float32)
    for p in glob.glob(os.path.join(folder, "*.png")):
        x, y = map(int, os.path.basename(p)[:-4].split("-"))
        t = np.asarray(Image.open(p).convert("RGB")).astype(np.float32)
        t = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
        a[y * 128:y * 128 + 128, x * 128:x * 128 + 128] = t.reshape(128, 2, 128, 2).mean((1, 3))
    return a


def fine_at(a, la, lo):
    n = a.shape[0]
    y = np.arcsinh(np.tan(np.radians(np.clip(la, -85, 85))))
    r = np.clip(((1 - y / np.pi) / 2 * n).astype(int), 0, n - 1)
    return a[r, ((lo + 180) / 360 * n).astype(int) % n]


def outline(path):
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    shapes = [f["geometry"] for f in json.load(open(path))["features"] if f["geometry"]]
    return rasterize(shapes, (180 * OUTLINE, 360 * OUTLINE),
                     transform=from_origin(-180, 90, 1 / OUTLINE, 1 / OUTLINE), default_value=1, dtype="uint8")


def cut_off_seas(land, fine):
    """The level of each sea the ocean does not reach, on a coarse outline grid: where the heights over it are a flat
    water surface over most of it. A sea whose heights are its floor's (the Black Sea) reads the ocean's level, 0."""
    from scipy.ndimage import label
    k = OUTLINE // 10
    sea = ~(land.reshape(1800, k, 3600, k).any((1, 3)))
    lab, _ = label(sea)
    size = np.bincount(lab.ravel())
    size[0] = 0
    ocean = int(size.argmax())
    out = np.zeros(sea.shape, np.int64)
    r, c = np.nonzero(sea & (lab != ocean))
    if len(r):
        z = fine_at(fine, 90 - (r + 0.5) / 10, (c + 0.5) / 10 - 180)
        for i in np.unique(lab[r, c]):
            v = z[lab[r, c] == i]
            v = v[~np.isnan(v)]
            if len(v) >= 20:
                half, top, shore = np.percentile(v, [50, 90, 99])
                if shore - half <= FLAT and top < -FLAT:
                    out[lab == i] = round(top)
                    print(f"cut-off sea of {len(v)} cells at {top:.1f} m", file=sys.stderr)
    return out


def near(m, k):
    from scipy.ndimage import binary_dilation
    return binary_dilation(m, np.ones((2 * k + 1, 2 * k + 1), bool))


def widened(level, k):
    """A cut-off sea's level carried `k` samples ashore, so its surface is flat up to its shore."""
    from scipy.ndimage import grey_dilation, grey_erosion
    w = 2 * k + 1
    low, high = grey_erosion(level, (w, w)), grey_dilation(level, (w, w))
    return np.where(level != 0, level, np.where(low < 0, low, high))


def coast(world, folder, radius_m, land_path, tiles_dir, out):
    from scipy.ndimage import maximum_filter, minimum_filter
    globe, ice = chain(folder, world), chain(folder, f"{world}-ice")
    land, fine = outline(land_path), heights(tiles_dir)
    own = cut_off_seas(land, fine)
    sums = {"coast": [], "water": []}
    for level, (tiles, q) in enumerate(globe):
        n = S * 2**level
        k = FINE // n
        whole = np.zeros((6, n, n), np.int64)
        cold = np.zeros((6, n, n), bool)
        for (f, tx, ty), t in tiles.items():
            at = (f, slice(ty * S, ty * S + S), slice(tx * S, tx * S + S))
            whole[at] = t[1:-1, 1:-1]
            if ice:
                cold[at] = ice[min(level, len(ice) - 1)][0][(f, tx, ty)][1:-1, 1:-1] > 0
        made = {"coast": {}, "water": {}}
        for (f, tx, ty), t in sorted(tiles.items()):
            w = S + 2 * PAD
            i = (np.arange(w * k) + 0.5) / k - PAD
            uu, vv = np.meshgrid(-1 + 2 * (tx * S + i) / n, -1 + 2 * (ty * S + i) / n)
            la, lo = g.latlon(f, uu, vv)
            lo = np.mod(lo + 180, 360) - 180
            row = np.clip(((90 - la) * OUTLINE).astype(int), 0, 180 * OUTLINE - 1)
            col = ((lo + 180) * OUTLINE).astype(int) % (360 * OUTLINE)

            def cells(a):
                return a.reshape(w, k, w, k).transpose(0, 2, 1, 3).reshape(w, w, k * k)
            isle, z = cells(land[row, col] > 0), cells(fine_at(fine, la, lo))
            share = isle.mean(-1)
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", RuntimeWarning)
                ground = np.nanmedian(np.where(isle, z, np.nan), -1)
                floor = np.nanmedian(np.where(isle, np.nan, z), -1)
            c = (np.arange(w) - PAD)
            uc, vc = np.meshgrid(-1 + 2 * (tx * S + c + 0.5) / n, -1 + 2 * (ty * S + c + 0.5) / n)
            cla, clo = g.latlon(f, uc, vc)
            ff, fx, fy = g_face(cla, clo, n)
            h, icy = whole[ff, fy, fx], near(cold[ff, fy, fx], 1)
            h[PAD - 1:-(PAD - 1), PAD - 1:-(PAD - 1)] = t
            shut = widened(cells(own[row // (OUTLINE // 10), col // (OUTLINE // 10)]).min(-1), 2)

            dry = share >= 0.5
            best = share >= det_max(share)
            dry |= (share >= 0.15) & best & ~near(dry, 1)
            low = dry & (ground <= -1)
            level_here = np.where(shut != 0, shut, 0)
            want = np.where(dry, np.where(low, ground, np.maximum(ground, 1)),
                            np.minimum(np.where(np.isnan(floor), h, floor), level_here - 1))
            want = np.where(np.isnan(want), h, np.round(want)).astype(np.int64)
            wrong = np.where(dry, ~low & (h <= 0), h >= level_here)
            fix = ~icy & ~np.isnan(np.where(dry, ground, 0)) & ((np.abs(h) <= q) | wrong)
            made_h = np.where(fix, want, h)
            # No sea reaches dry ground below the datum: its water would stand under its floor, by a metre beside
            # open water and by a step of the map (what the map cannot tell) away from it.
            sunk = dry & ~icy & (made_h < 0)
            # Steep ground dips past its samples when read between them, so the margin grows with the relief round about.
            tall = maximum_filter(made_h, 5) - minimum_filter(made_h, 5)
            under = made_h - np.where(near(~dry, 3), 1, q + tall // 4)
            stands = np.where(sunk, np.minimum(under, level_here), level_here)
            inner = (slice(PAD - 1, w - PAD + 1),) * 2
            made["coast"][(f, tx, ty)] = (made_h - h)[inner]
            made["water"][(f, tx, ty)] = stands[inner]
        for what, tl in made.items():
            index, payload = [], []
            for (f, tx, ty), a in tl.items():
                if not a.any():
                    continue  # an absent tile reads 0
                blob = g.encode(a)
                index.append(struct.pack("<BBHHI", f, 0, tx, ty, len(blob)))
                payload.append(blob)
            data = b"SRG1" + struct.pack("<BBHHI", 2, level, S, 1, len(index)) + b"".join(index) + b"".join(payload)
            name = os.path.join(out, f"{world}-{what}-L{level}.srg")
            open(name, "wb").write(data)
            sums[what].append(int(sum(int(a.sum()) for a in tl.values())))
            print(f"{name}: {len(data)} bytes, {sum(int((a[1:-1, 1:-1] != 0).sum()) for a in tl.values())} samples set",
                  file=sys.stderr)
    return sums


def det_max(a):
    from scipy.ndimage import maximum_filter
    return maximum_filter(a, 3)


def g_face(la, lo, n):
    """The face and sample a direction falls in at a level `n` samples across (the inverse of `latlon`)."""
    d = np.stack([np.cos(np.radians(la)) * np.cos(np.radians(lo)),
                  np.cos(np.radians(la)) * np.sin(np.radians(lo)), np.sin(np.radians(la))], -1)
    if not hasattr(g_face, "tree"):
        from scipy.spatial import cKDTree
        g_face.tree = {}
        g_face.kd = cKDTree
    if n not in g_face.tree:
        c = -1 + 2 * (np.arange(n) + 0.5) / n
        uu, vv = np.meshgrid(c, c)
        p = []
        for f in range(6):
            a, b = g.latlon(f, uu, vv)
            p.append(np.stack([np.cos(np.radians(a)) * np.cos(np.radians(b)),
                               np.cos(np.radians(a)) * np.sin(np.radians(b)), np.sin(np.radians(a))], -1))
        g_face.tree[n] = g_face.kd(np.array(p).reshape(-1, 3))
    i = g_face.tree[n].query(d)[1]
    return i // (n * n), i % n, i // n % n


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) != 6:
        print(__doc__)
        sys.exit(2)
    print(json.dumps(coast(a[0], a[1], float(a[2]), a[3], a[4], a[5])))
