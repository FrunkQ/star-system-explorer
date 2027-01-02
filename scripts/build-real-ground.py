#!/usr/bin/env python3
"""Pack measured heights (NASA and USGS elevation maps) into the kernel's tile grid (track L7, real ground).

The kernel's surface atlas samples each world on a cube sphere: six faces, a quadtree of tiles of 256 by 256
samples, samples at cell centres with the tangent warp of `sse_surface::atlas::direction`. This script samples a
measured elevation map onto exactly that grid, one level at a time, and writes one file per world per level:

    SRG1 file, little endian
      magic   b"SRG1"
      version u8 = 1
      level   u8
      samples u16              (256)
      quantum u16              (metres per step at this level: spacing / 1000, at least 1)
      tiles   u32
      index   tiles x (face u8, 0 u8, x u16, y u16, bytes u32)
      payload per tile: zlib stream of the residuals' low bytes then high bytes

Each tile holds (samples + 2)^2 heights in whole metres (a one-sample border, so the kernel never needs a
neighbour tile). A level is stored as its difference from its parent level spread out with the 9-3-3-1 rule
(`sse_surface::measured::predict`), in steps of the level's quantum, zig-zag coded, so a fine level costs only its
own detail. A step of a thousandth of the spacing tilts a slope by under a tenth of a degree. Level 0's parent is
flat ground. The kernel decodes it exactly (integer arithmetic both sides): height = prediction + step x quantum.

Heights are the source's own (Mars above the areoid, the Moon above 1737.4 km, Earth above sea level). Before a
level is sampled the source is averaged down to that level's spacing, so a coarse level is the measured ground seen
at that size, not a sparse pick of points.

Usage:
    build-real-ground.py <world> <source.tif> <radius_m> <first_level> <last_level> <out_dir> [offset_m]

offset_m is added to every height: a map measured against a sphere of another radius than the world's in base-sol
(Venus's Magellan map is against 6051.0 km, the pack's radius is 6051.8 km: offset -800).

A map that does not cover the whole world (Pluto: one pass by New Horizons) also gets `<world>-seen-L*.srg`: how far
the measured ground is to be trusted at each sample, per mille, 0 where nothing was measured and rising to 1000 over
SEEN_EDGE_M inside the map's edge. The kernel draws its own ground where it is 0 (`seen_files` in ground.json).

Sources and licences: packs/base-sol/ground.json (each world's entry names its source, citation and licence).
Needs numpy, scipy and rasterio (scratch tooling only; nothing here runs in the app).
"""
import json
import os
import struct
import sys
import zlib

import numpy as np

S = 256
SEEN_EDGE_M = 90e3
FACES = [
    ((1, 0, 0), (0, 1, 0), (0, 0, 1)),
    ((-1, 0, 0), (0, -1, 0), (0, 0, 1)),
    ((0, 1, 0), (-1, 0, 0), (0, 0, 1)),
    ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
    ((0, 0, 1), (0, 1, 0), (-1, 0, 0)),
    ((0, 0, -1), (0, 1, 0), (1, 0, 0)),
]


def latlon(face, u, v):
    """Latitude and east longitude (degrees) of face coordinates, as the kernel's `direction`."""
    n, r, t = [np.array(a, float) for a in FACES[face]]
    a = np.tan(u * np.pi / 4)
    b = np.tan(v * np.pi / 4)
    d = n[:, None, None] + a[None] * r[:, None, None] + b[None] * t[:, None, None]
    d /= np.linalg.norm(d, axis=0)
    return np.degrees(np.arcsin(np.clip(d[2], -1, 1))), np.degrees(np.arctan2(d[1], d[0]))


def tile_dirs(face, level, tx, ty):
    n = S * 2**level
    i = np.arange(-1, S + 1)
    u = -1 + 2 * ((tx * S + i) + 0.5) / n
    v = -1 + 2 * ((ty * S + i) + 0.5) / n
    uu, vv = np.meshgrid(u, v)  # rows are v (y), columns u (x), as the kernel's tiles
    return latlon(face, uu, vv)


def predict(parent, ox, oy):
    """The child tile's heights spread out from its parent (both with borders), integers, as the kernel."""
    p = parent.astype(np.int64)
    c = np.arange(-1, S + 1)
    # 1-D: child index c (in the parent's child space, offset o) sits at parent k - 1/4 (even) or k + 1/4 (odd).
    def taps(o):
        g = o + c
        k = np.floor_divide(g, 2)
        even = (g % 2) == 0
        lo = np.where(even, k - 1, k)
        w_lo = np.where(even, 1, 3)
        w_hi = 4 - w_lo
        return lo + 1, lo + 2, w_lo, w_hi  # +1 for the border offset
    ylo, yhi, wy_lo, wy_hi = taps(oy)
    xlo, xhi, wx_lo, wx_hi = taps(ox)
    a = p[np.ix_(ylo, xlo)] * (wy_lo[:, None] * wx_lo[None, :])
    a += p[np.ix_(ylo, xhi)] * (wy_lo[:, None] * wx_hi[None, :])
    a += p[np.ix_(yhi, xlo)] * (wy_hi[:, None] * wx_lo[None, :])
    a += p[np.ix_(yhi, xhi)] * (wy_hi[:, None] * wx_hi[None, :])
    return (a + 8) >> 4


def quantum(spacing_m):
    """Metres per stored step at a level of this spacing."""
    return max(1, int(spacing_m // 1000))


def encode(res):
    r = res.astype(np.int64)
    if r.min() < -32768 or r.max() > 32767:
        raise SystemExit(f"residual out of range ({r.min()}, {r.max()})")
    z = ((r << 1) ^ (r >> 63)).astype("<u2")
    b = z.view(np.uint8).reshape(-1, 2)
    return zlib.compress(b[:, 0].tobytes() + b[:, 1].tobytes(), 9)


class Seen:
    """How far inside a part map's edge each place is, as a share of SEEN_EDGE_M, per mille."""

    def __init__(self, src):
        from scipy.ndimage import distance_transform_edt
        from rasterio.enums import Resampling
        w = 1440
        a = src.ds.read(1, out_shape=(w // 2, w), resampling=Resampling.average, masked=True)
        hole = np.ma.getmaskarray(a)
        self.whole = not hole.any()
        if self.whole:
            return
        # Distance to the nearest hole as a walk on the sphere: from each seen sample to every hole's edge point.
        la = np.radians(90 - (np.arange(w // 2) + 0.5) * 360 / w)
        lo = np.radians((np.arange(w) + 0.5) * 360 / w)
        x = np.stack([np.cos(la)[:, None] * np.cos(lo), np.cos(la)[:, None] * np.sin(lo), np.repeat(np.sin(la)[:, None], w, 1)], -1)
        rim = hole & (distance_transform_edt(hole) < 1.5)
        from scipy.spatial import cKDTree
        d = cKDTree(x[rim]).query(x[~hole])[0]
        t = np.zeros(hole.shape)
        u = np.clip(2 * np.arcsin(d / 2) * src.radius_m / SEEN_EDGE_M, 0, 1)
        t[~hole] = u * u * (3 - 2 * u) * 1000
        self.cache, self.west = {w: t}, src.west
        self.sample = lambda la, lo, sp: Source.sample(self, la, lo, sp)

    def grid(self, spacing_m):
        return next(iter(self.cache.values()))


class Source:
    def __init__(self, path, radius_m):
        import rasterio
        self.ds = rasterio.open(path)
        self.radius_m = radius_m
        self.cache = {}
        t = self.ds.transform
        b = self.ds.bounds
        # Global simple-cylindrical maps only: west edge -180 or 0, full 360 degrees.
        import re
        cm = re.search(r'central_meridian",\s*(-?[0-9.]+)', self.ds.crs.to_wkt() if self.ds.crs else "")
        centre = float(cm.group(1)) if cm else 0.0
        self.west = centre - 180.0  # east longitude of the map's left edge
        if abs((b.right - b.left) - 2 * np.pi * radius_m) > 0.01 * 2 * np.pi * radius_m and abs(b.right - b.left - 360) > 1:
            print(f"warning: {path} may not span the whole globe ({b})", file=sys.stderr)
        self.nodata = self.ds.nodata
        # A map may store its heights in other steps than whole metres (LOLA's and MESSENGER's are half metres).
        self.scale, self.offset = self.ds.scales[0], self.ds.offsets[0]

    def grid(self, spacing_m):
        """The map averaged down to about `spacing_m`, nodata filled from its neighbours."""
        from rasterio.enums import Resampling
        w = min(self.ds.width, max(64, int(round(2 * np.pi * self.radius_m / spacing_m))))
        if w not in self.cache:
            a = self.ds.read(1, out_shape=(w // 2, w), resampling=Resampling.average, masked=True)
            a = a.astype(np.float64)
            if np.ma.is_masked(a):
                from scipy.ndimage import distance_transform_edt
                m = np.ma.getmaskarray(a)
                idx = distance_transform_edt(m, return_distances=False, return_indices=True)
                a = np.asarray(a.filled(0))[tuple(idx)]
            else:
                a = np.asarray(a)
            a = a * self.scale + self.offset
            self.cache = {w: a}
        return self.cache[w]

    def sample(self, la, lo, spacing_m):
        from scipy.ndimage import map_coordinates
        a = self.grid(spacing_m)
        h, w = a.shape
        r = (90 - la) / 180 * h - 0.5
        c = np.mod((lo - self.west) / 360 * w - 0.5, w)
        # Wrap the columns: pad one column each side.
        ap = np.concatenate([a[:, -1:], a, a[:, :1]], axis=1)
        return map_coordinates(ap, [r, c + 1], order=1, mode="nearest")


def build(world, path, radius_m, first, last, out, offset_m=0.0):
    src = Source(path, radius_m)
    sums = pack(world, src, radius_m, first, last, out, offset_m)
    seen = Seen(src)
    return sums, [] if seen.whole else pack(f"{world}-seen", seen, radius_m, first, 0, out, 0.0, 10)


def pack(world, src, radius_m, first, last, out, offset_m, least_step=1):
    os.makedirs(out, exist_ok=True)
    parents = {}
    sums = []
    for level in range(0, last + 1):
        sp = radius_m * np.pi / 2 / (S * 2**level)
        q = max(least_step, quantum(sp))
        tiles = {}
        index = []
        payload = []
        for face in range(6):
            for ty in range(2**level):
                for tx in range(2**level):
                    la, lo = tile_dirs(face, level, tx, ty)
                    g = np.clip(src.sample(la, lo, sp) + offset_m, -32000, 32000)
                    if level == 0:
                        pred = np.zeros(g.shape, np.int64)
                    else:
                        par = parents[(face, tx // 2, ty // 2)]
                        pred = predict(par, (tx % 2) * S, (ty % 2) * S)
                    steps = np.round((g - pred) / q).astype(np.int64)
                    tiles[(face, tx, ty)] = pred + steps * q  # what the kernel decodes
                    if level >= first:
                        blob = encode(steps)
                        index.append(struct.pack("<BBHHI", face, 0, tx, ty, len(blob)))
                        payload.append(blob)
        if level >= first:
            head = b"SRG1" + struct.pack("<BBHHI", 1, level, S, q, len(index))
            data = head + b"".join(index) + b"".join(payload)
            name = os.path.join(out, f"{world}-L{level}.srg")
            with open(name, "wb") as f:
                f.write(data)
            print(f"{name}: {len(index)} tiles, {len(data) / 2**20:.2f} MiB, spacing {sp:.0f} m, step {q} m", file=sys.stderr)
            # The sum of every decoded height, so the kernel's test proves it decodes exactly what was packed.
            sums.append(int(sum(int(t.sum()) for t in tiles.values())))
        parents = tiles
    return sums


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 6:
        print(__doc__)
        sys.exit(2)
    sums, seen = build(a[0], a[1], float(a[2]), int(a[3]), int(a[4]), a[5], float(a[6]) if len(a) > 6 else 0.0)
    print(json.dumps({"sums": sums, **({"seen_sums": seen} if seen else {})}))
