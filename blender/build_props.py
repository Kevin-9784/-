"""Low-poly scenery props (trees) used by every circuit and the hub.

Usage: blender -b -P blender/build_props.py   |   python blender/build_props.py
Output: assets/models/props.glb with objects tree_broadleaf, tree_pine, tree_oak
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402,F401
import numpy as np  # noqa: E402

import bl_common as C  # noqa: E402


def icosphere(subdiv=1):
    t = (1 + 5 ** 0.5) / 2
    v = [(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
         (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)]
    f = [(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2),
         (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11),
         (6, 2, 10), (8, 6, 7), (9, 8, 1)]
    v = [np.array(p, float) / np.linalg.norm(p) for p in v]
    for _ in range(subdiv):
        cache = {}
        nf = []

        def mid(a, b):
            key = (min(a, b), max(a, b))
            if key not in cache:
                m = v[a] + v[b]
                v.append(m / np.linalg.norm(m))
                cache[key] = len(v) - 1
            return cache[key]
        for a, b, c in f:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            nf += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        f = nf
    return np.array(v), f


def blob(cx, cy, cz, rx, ry, rz, rng, subdiv=1, jitter=0.18):
    v, f = icosphere(subdiv)
    v = v * (1 + jitter * (rng.random((len(v), 1)) - 0.5))
    v = v * np.array([rx, ry, rz]) + np.array([cx, cy, cz])
    return v, f


def foliage_colors(v, base, zmin, zmax, rng):
    t = np.clip((v[:, 2] - zmin) / max(zmax - zmin, 1e-3), 0, 1)[:, None]
    shade = 0.55 + 0.6 * t
    col = np.array(base) * shade * (0.9 + 0.2 * rng.random((len(v), 1)))
    return np.clip(col, 0, 1)


def tree(name, kind, rng, bark, leaves):
    mb = C.MeshBuilder()
    if kind == "broadleaf":
        v, f, uv = C.cylinder(0, 0, -0.3, 0.28, 4.6, seg=7, r_top=0.16)
        mb.add(v, f, uv, colors=np.ones((len(v), 3)), mat_index=0)
        parts = [(0, 0, 6.2, 3.2, 3.0, 2.8), (1.3, 0.6, 5.2, 2.2, 2.2, 2.0), (-1.2, -0.7, 5.4, 2.3, 2.1, 2.0),
                 (0.3, -0.9, 7.6, 2.1, 2.0, 1.9), (-0.5, 1.0, 7.0, 2.0, 2.0, 1.8)]
        base = (0.24, 0.44, 0.15)
        zr = (3.5, 9.5)
    elif kind == "pine":
        v, f, uv = C.cylinder(0, 0, -0.3, 0.3, 4.0, seg=7, r_top=0.2)
        mb.add(v, f, uv, colors=np.ones((len(v), 3)), mat_index=0)
        base = (0.11, 0.27, 0.14)
        for k, (z0, h, r) in enumerate([(2.5, 6.5, 3.4), (6.0, 5.8, 2.8), (9.2, 5.2, 2.2), (12.2, 4.6, 1.6),
                                        (14.8, 3.6, 1.0)]):
            v, f, uv = C.cylinder(0, 0, z0, r, h, seg=9, r_top=0.05, cap=True)
            v[:, :2] += rng.normal(0, 0.08, (len(v), 2))
            mb.add(v, f, uv, colors=foliage_colors(v, base, 2.5, 18.5, rng), mat_index=1)
        return mb.build(name, materials=[bark, leaves], smooth=False, use_colors=True)
    else:  # oak: wide, low canopy (Texas live oak)
        v, f, uv = C.cylinder(0, 0, -0.3, 0.38, 3.2, seg=7, r_top=0.26)
        mb.add(v, f, uv, colors=np.ones((len(v), 3)), mat_index=0)
        parts = [(0, 0, 4.4, 4.6, 4.2, 1.9), (2.6, 1.0, 4.0, 2.8, 2.6, 1.6), (-2.5, -0.8, 4.1, 2.9, 2.5, 1.6),
                 (0.6, -2.4, 4.3, 2.6, 2.4, 1.5), (-0.8, 2.3, 4.6, 2.5, 2.4, 1.5)]
        base = (0.30, 0.40, 0.17)
        zr = (2.6, 6.4)
    for (x, y, z, rx, ry, rz) in parts:
        v, f = blob(x, y, z, rx, ry, rz, rng)
        mb.add(v, f, np.zeros((len(v), 2)), colors=foliage_colors(v, base, *zr, rng), mat_index=1)
    return mb.build(name, materials=[bark, leaves], smooth=True, use_colors=True)


def main():
    C.reset()
    rng = np.random.default_rng(3)
    bark = C.material("bark", color=(0.36, 0.27, 0.2), roughness=0.95)
    leaves = C.material("leaves", color=(1, 1, 1), roughness=0.85, use_vcol=True)
    for kind in ("broadleaf", "pine", "oak"):
        tree("tree_" + kind, kind, rng, bark, leaves)
    C.export_glb(os.path.join(C.ASSETS, "models", "props.glb"))


if __name__ == "__main__":
    main()
