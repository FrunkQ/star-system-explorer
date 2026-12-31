#!/usr/bin/env python3
"""Pack a patch of finer measured heights round one place (track L7b, real ground detail).

A world's globe files (`build-real-ground.py`) cover every tile down to a coarse level. A detail patch adds finer
levels over one round area only: at each level below the globe's finest, just the tiles that meet the area and their
parents, in the same SRG1 format, each tile still stored against its parent's prediction. The kernel reads the patch
inside the area named with it in the world's `ground.json` entry (one of its `patches`) and blends it into the globe across the
area's outer ring; everywhere else the world is unchanged.

The source is a folder of Web Mercator GeoTIFF tiles (AWS Terrain Tiles, `geotiff/{z}/{x}/{y}.tif`) covering the
area with a margin, or one simple cylindrical GeoTIFF of the whole world (a path or a `/vsicurl/https://` address, of
which only the rows across the area are read). Where a tile reaches past the source, it keeps its parent's prediction (a zero residual).

Usage:
    build-real-detail.py <world> <globe_dir> <radius_m> <last_level> <lat> <lon> <area_m> <source> <out_dir> [name] [shore]

`globe_dir` holds `<world>-L*.srg`, the globe files the patch hangs from (decoded here, so the parents are exactly
the kernel's). `area_m` is the area's outer radius; tiles are packed wherever they meet it. `name` tells
one patch's files from another's (default `detail`); `shore` keeps every place on its own side of sea level,
and takes a survey's waves off the open sea (`waves_off`).
Needs numpy, scipy and rasterio (scratch tooling only; nothing here runs in the app).
"""
import glob
import importlib.util
import json
import os
import struct
import sys
import zlib

import numpy as np

_spec = importlib.util.spec_from_file_location(
    "build_real_ground", os.path.join(os.path.dirname(os.path.abspath(__file__)), "build-real-ground.py"))
g = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(g)
S = g.S


def decode_file(path, parents):
    """Decode one SRG1 level file against its decoded parent tiles ({(face, x, y): array}), as the kernel."""
    b = open(path, "rb").read()
    assert b[:4] == b"SRG1" and b[4] == 1
    level = b[5]
    samples, q = struct.unpack_from("<HH", b, 6)
    count = struct.unpack_from("<I", b, 10)[0]
    assert samples == S
    off = 14 + 10 * count
    tiles = {}
    for i in range(count):
        face, _, x, y, n = struct.unpack_from("<BBHHI", b, 14 + 10 * i)
        raw = zlib.decompress(b[off:off + n])
        off += n
        m = (S + 2) ** 2
        z = np.frombuffer(raw[:m], np.uint8).astype(np.int64) | (np.frombuffer(raw[m:], np.uint8).astype(np.int64) << 8)
        steps = ((z >> 1) ^ -(z & 1)).reshape(S + 2, S + 2)
        if level == 0:
            pred = np.zeros((S + 2, S + 2), np.int64)
        else:
            pred = g.predict(parents[(face, x // 2, y // 2)], (x % 2) * S, (y % 2) * S)
        tiles[(face, x, y)] = pred + steps * q
    return level, tiles


def unit(lat, lon):
    la, lo = np.radians(lat), np.radians(lon)
    return np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])


class Mercator:
    """A mosaic of Web Mercator tiles, sampled by latitude and longitude, averaged to a spacing."""

    def __init__(self, folder):
        import rasterio
        from rasterio.merge import merge
        ds = [rasterio.open(p) for p in sorted(glob.glob(os.path.join(folder, "*.tif")))]
        if not ds:
            raise SystemExit(f"no tiles in {folder}")
        # The finest tiles are 32-bit floats whose stated no-data value their own type cannot hold.
        a, t = merge(ds, nodata=-32768)
        self.a = a[0].astype(np.float64)
        self.t = t
        self.cache = {}

    def xy(self, la, lo):
        R = 6378137.0
        x = np.radians(lo) * R
        y = R * np.log(np.tan(np.pi / 4 + np.radians(np.clip(la, -85, 85)) / 2))
        col = (x - self.t.c) / self.t.a - 0.5
        row = (y - self.t.f) / self.t.e - 0.5
        return row, col

    def sample(self, la, lo, spacing_m):
        """Heights averaged over about `spacing_m`, and whether each point lies inside the mosaic."""
        from scipy.ndimage import map_coordinates, uniform_filter
        ground_px = self.t.a * np.cos(np.radians(np.mean(la)))  # the pixel's size on the ground here
        k = max(1, int(round(spacing_m / ground_px)))
        if k not in self.cache:  # one level's at a time: a coast's mosaic is a gigabyte
            self.cache = {k: uniform_filter(self.a, size=k, mode="nearest") if k > 1 else self.a}
        row, col = self.xy(la, lo)
        h, w = self.a.shape
        inside = (row >= k / 2) & (row <= h - 1 - k / 2) & (col >= k / 2) & (col <= w - 1 - k / 2)
        return map_coordinates(self.cache[k], [row, col], order=1, mode="nearest"), inside


class Cylindrical(Mercator):
    """The part round one place of a simple cylindrical map of a whole world, sampled the same way."""

    def __init__(self, path, radius_m, lat, lon, area_m):
        import rasterio
        from rasterio.windows import Window
        with rasterio.open(path) as ds:
            self.t, self.scale, self.offset = ds.transform, ds.scales[0], ds.offsets[0]
            self.metres_per_radian = radius_m
            row, col = self.xy(np.array(lat), np.array(lon))
            # A tile that only touches the area reaches a tile's width past it.
            tall = 2.5 * area_m / abs(self.t.e)
            wide = tall / np.cos(np.radians(lat))
            self.r0, self.c0 = int(row - tall), int(col - wide)
            a = ds.read(1, window=Window(self.c0, self.r0, int(2 * wide), int(2 * tall)))
            if ds.nodata is not None and (a == ds.nodata).any():
                raise SystemExit(f"{path} has no heights for some of the area")
        self.a = a.astype(np.float64) * self.scale + self.offset
        self.cos = np.cos(np.radians(lat))
        self.cache = {}

    def xy(self, la, lo):
        col = (np.radians(lo) * self.metres_per_radian - self.t.c) / self.t.a - 0.5
        row = (np.radians(la) * self.metres_per_radian - self.t.f) / self.t.e - 0.5
        return row, col

    def sample(self, la, lo, spacing_m):
        from scipy.ndimage import map_coordinates, uniform_filter
        k = max(1, int(round(spacing_m / abs(self.t.e))))
        kx = max(1, int(round(spacing_m / (self.t.a * self.cos))))
        if k not in self.cache:
            self.cache[k] = uniform_filter(self.a, size=(k, kx), mode="nearest")
        row, col = self.xy(la, lo)
        row, col = row - self.r0, col - self.c0
        h, w = self.a.shape
        inside = (row >= k / 2) & (row <= h - 1 - k / 2) & (col >= kx / 2) & (col <= w - 1 - kx / 2)
        return map_coordinates(self.cache[k], [row, col], order=1, mode="nearest"), inside


def tile_meets(face, level, tx, ty, centre, cos_r):
    """Whether a tile comes within the area (its samples' nearest point inside, checked on the tile's edge grid)."""
    la, lo = g.tile_dirs(face, level, tx, ty)
    d = np.stack([np.cos(np.radians(la)) * np.cos(np.radians(lo)),
                  np.cos(np.radians(la)) * np.sin(np.radians(lo)),
                  np.sin(np.radians(la))])
    return bool((np.tensordot(centre, d, 1) >= cos_r).any())


# plumbing: how `waves_off` tells the sea's surface from a shore, metres of height and pixels of the source (17 m).
BED_M, SURFACE_M, OPEN_PX, REACH_PX = -1.5, 0.5, 12, 60


def waves_off(a):
    """A coast's heights with the sea's own surface taken off the open sea, and how many pixels that was.

    A laser survey flies on past the beach and measures the waves there: patches within a few tenths of a metre of sea
    level, with a cliff of metres down to the sea bed round and through them. Rounded to whole metres they stood as land
    (a spit 1.2 km long off Boca Chica, a saw edge all along Cape Canaveral). The open sea is deep water wider than any
    channel; what lies near sea level within reach of it, with no beach between, is its surface. The bed there runs from
    the nearest measured bed up to the shore. Lagoons and marshes behind the beach are not reached.
    """
    from scipy import ndimage as nd
    deep = a <= BED_M
    core, _ = nd.label(nd.distance_transform_edt(deep) > OPEN_PX)
    size = np.bincount(core.ravel())
    size[0] = 0
    if not size.any():
        return a, 0
    sea = deep & (nd.distance_transform_edt(core != size.argmax()) <= OPEN_PX + 1)
    del core
    near = np.abs(a) < SURFACE_M
    waves = near & nd.binary_dilation(sea, mask=near | deep, iterations=REACH_PX, structure=np.ones((3, 3)))
    if not waves.any():
        return a, 0
    rows, cols = (np.where(waves.any(axis=k))[0] for k in (1, 0))
    box = tuple(slice(max(0, v[0] - 2 * REACH_PX), v[-1] + 2 * REACH_PX) for v in (rows, cols))
    part, w, d = a[box], waves[box], deep[box]
    to_bed, at = nd.distance_transform_edt(~d, return_indices=True)
    bed = part[tuple(at)]
    to_shore = nd.distance_transform_edt(w | d)
    out = a.copy()
    out[box] = np.where(w, bed * to_shore / (to_shore + to_bed), part)
    return out, int(waves.sum())


def shored(h):
    """Heights beside a sea rounded away from its level, so a whole-metre step neither drowns a marsh nor fills a lagoon."""
    return np.where(h < 0, np.minimum(np.round(h), -1), np.maximum(np.round(h), 1))


def build(world, globe_dir, radius_m, last, lat, lon, area_m, tiles_dir, out, name="detail", shore=False):
    files = sorted(glob.glob(os.path.join(globe_dir, f"{world}-L*.srg")),
                   key=lambda p: int(p.rsplit("-L", 1)[1].split(".")[0]))
    parents = {}
    top = -1
    for f in files:
        top, parents = decode_file(f, parents)
    print(f"globe: decoded to level {top}", file=sys.stderr)
    centre = unit(lat, lon)
    cos_r = np.cos(area_m / radius_m)
    # The finest level's tiles that meet the area, by walking down from the globe's tiles that do.
    want = {top: {k for k in parents if tile_meets(*k[:1], top, k[1], k[2], centre, cos_r)}}
    for level in range(top + 1, last + 1):
        want[level] = set()
        for (f, x, y) in want[level - 1]:
            for cx in (2 * x, 2 * x + 1):
                for cy in (2 * y, 2 * y + 1):
                    if tile_meets(f, level, cx, cy, centre, cos_r):
                        want[level].add((f, cx, cy))
    src = Mercator(tiles_dir) if os.path.isdir(tiles_dir) else Cylindrical(tiles_dir, radius_m, lat, lon, area_m)
    if shore:
        src.a, taken = waves_off(src.a)
        print(f"sea surface taken off the open sea: {taken} pixels", file=sys.stderr)
    os.makedirs(out, exist_ok=True)
    sums, names = [], []
    for level in range(top + 1, last + 1):
        sp = radius_m * np.pi / 2 / (S * 2**level)
        q = g.quantum(sp)
        tiles, index, payload = {}, [], []
        for (face, tx, ty) in sorted(want[level]):
            la, lo = g.tile_dirs(face, level, tx, ty)
            pred = g.predict(parents[(face, tx // 2, ty // 2)], (tx % 2) * S, (ty % 2) * S)
            h, inside = src.sample(la, lo, sp)
            h = shored(h) if shore else h
            steps = np.where(inside, np.round((np.clip(h, -32000, 32000) - pred) / q), 0).astype(np.int64)
            tiles[(face, tx, ty)] = pred + steps * q
            blob = g.encode(steps)
            index.append(struct.pack("<BBHHI", face, 0, tx, ty, len(blob)))
            payload.append(blob)
        data = b"SRG1" + struct.pack("<BBHHI", 1, level, S, q, len(index)) + b"".join(index) + b"".join(payload)
        path = os.path.join(out, f"{world}-{name}-L{level}.srg")
        with open(path, "wb") as f:
            f.write(data)
        print(f"{path}: {len(index)} tiles, {len(data) / 1024:.0f} KiB, spacing {sp:.0f} m, step {q} m, "
              f"highest {max(int(t[1:-1, 1:-1].max()) for t in tiles.values())} m", file=sys.stderr)
        sums.append(int(sum(int(t.sum()) for t in tiles.values())))
        names.append(path)
        parents = tiles
    return names, sums


if __name__ == "__main__":
    a = sys.argv[1:]
    if len(a) < 9:
        print(__doc__)
        sys.exit(2)
    names, sums = build(a[0], a[1], float(a[2]), int(a[3]), float(a[4]), float(a[5]), float(a[6]), a[7], a[8],
                        a[9] if len(a) > 9 else "detail", "shore" in a[10:])
    print(json.dumps({"files": names, "sums": sums}))
