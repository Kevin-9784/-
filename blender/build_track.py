"""Build a circuit in Blender and export it for the game.

Usage:
    blender -b -P blender/build_track.py -- spa        (Blender app)
    python blender/build_track.py spa                  (bpy module)
    ... with no id, all four circuits are built.

Outputs:
    assets/models/tracks/<id>.glb   visual model (road, kerbs, run-off, walls,
                                    terrain, grandstands, pits, gantry, landmarks)
    assets/tracks/<id>.json         centreline/physics data, tree placements,
                                    grid slots, minimap and metadata
"""
import json
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np  # noqa: E402

import bl_common as C  # noqa: E402
import trackdata as TD  # noqa: E402
from track_config import TRACKS  # noqa: E402


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def nearest_samples(G, P, chunk=4096):
    """Index of and distance to the nearest centreline sample for each point."""
    idx = np.empty(len(G), np.int64)
    dist = np.empty(len(G))
    for c in range(0, len(G), chunk):
        g = G[c:c + chunk]
        d2 = ((g[:, None, :] - P[None, :, :]) ** 2).sum(-1)
        k = d2.argmin(1)
        idx[c:c + chunk] = k
        dist[c:c + chunk] = np.sqrt(d2[np.arange(len(g)), k])
    return idx, dist


def point_in_poly(pts, poly):
    x, y = pts[:, 0], pts[:, 1]
    inside = np.zeros(len(pts), bool)
    px, py = poly[:, 0], poly[:, 1]
    qx, qy = np.roll(px, -1), np.roll(py, -1)
    for i in range(len(poly)):
        cond = ((py[i] > y) != (qy[i] > y))
        xint = (qx[i] - px[i]) * (y - py[i]) / (qy[i] - py[i] + 1e-12) + px[i]
        inside ^= cond & (x < xint)
    return inside


class Track:
    def __init__(self, tid):
        self.tid = tid
        self.cfg = TRACKS[tid]
        self.st = self.cfg["style"]
        d = TD.build(self.cfg)
        self.d = d
        self.P, self.Z, self.T, self.N = d["pts"], d["z"], d["t"], d["nrm"]
        self.n, self.ds, self.L = d["n"], d["ds"], d["L"]
        self.wl, self.wr, self.kl, self.kr = d["wl"], d["wr"], d["kl"], d["kr"]
        self.bl, self.br = d["bl"], d["br"]
        self.outside_left = d["clockwise"]
        self.occupied = []          # (x, y, radius) footprints that trees must avoid
        # placement of structures, exported so other engines (the Roblox
        # builder) can rebuild the same scene from primitives
        self.layout = dict(grandstands=[], pit=None, skyline=[], tower=None, lake=None)
        self.rng = np.random.default_rng(abs(hash(tid)) % (2 ** 31))

    # ------------------------------------------------------------------ geometry helpers
    def wrap_ids(self, a, length):
        return (a + np.arange(length)) % self.n

    def ribbon(self, ids, off_a, off_b, dz_a=0.0, dz_b=0.0, uv="lat", us=6.0, vs=6.0):
        """Strip between lateral offsets off_a (left) and off_b (right) along ids."""
        P, N, Z = self.P[ids], self.N[ids], self.Z[ids]
        off_a = np.broadcast_to(off_a, len(ids))
        off_b = np.broadcast_to(off_b, len(ids))
        pa = P + N * off_a[:, None]
        pb = P + N * off_b[:, None]
        m = len(ids)
        V = np.zeros((2 * m, 3))
        V[0::2, :2], V[0::2, 2] = pa, Z + dz_a
        V[1::2, :2], V[1::2, 2] = pb, Z + dz_b
        sv = np.arange(m) * self.ds
        UV = np.zeros((2 * m, 2))
        if uv == "lat":
            UV[0::2] = np.c_[off_a / us, sv / vs]
            UV[1::2] = np.c_[off_b / us, sv / vs]
        else:
            UV[:, 0] = V[:, 0] / us
            UV[:, 1] = V[:, 1] / vs
        F = [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(m - 1)]
        return V, F, UV

    def sweep(self, ids, profile, base_off, side, uv_s=10.0, uv_p=None, z0=None):
        """Sweep a 2D profile [(u outward, h)] along ids at lateral base_off on side."""
        prof = np.asarray(profile, float)
        k = len(prof)
        m = len(ids)
        P, N = self.P[ids], self.N[ids]
        Z = self.Z[ids] if z0 is None else np.broadcast_to(z0, m)
        V = np.zeros((m * k, 3))
        UV = np.zeros((m * k, 2))
        plen = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
        sv = np.arange(m) * self.ds
        for j, (u, h) in enumerate(prof):
            off = side * (base_off + u)
            V[j::k, :2] = P + N * np.broadcast_to(off, m)[:, None]
            V[j::k, 2] = Z + h
            UV[j::k, 0] = sv / uv_s
            UV[j::k, 1] = plen[j] / (uv_p or max(plen[-1], 1e-3))
        F = []
        for r in range(m - 1):
            for j in range(k - 1):
                a, b = r * k + j, (r + 1) * k + j
                F.append((a, a + 1, b + 1, b) if side > 0 else (a, b, b + 1, a + 1))
        return V, F, UV

    def local_frame(self, i):
        return self.P[i], self.T[i], self.N[i], self.Z[i]

    def to_world(self, i, local):
        p, t, nrm, z = self.local_frame(i)
        local = np.asarray(local, float)
        out = np.zeros_like(local)
        out[:, :2] = p + local[:, :1] * t + local[:, 1:2] * nrm
        out[:, 2] = z + local[:, 2]
        return out

    def clear_of_track(self, pts2d, local_ids=None, margin=3.0, local_win=40):
        """True for points that are not inside another section's barriers."""
        idx, dist = nearest_samples(pts2d, self.P)
        rel = pts2d - self.P[idx]
        dlat = (rel * self.N[idx]).sum(1)
        bside = np.where(dlat > 0, self.bl[idx], self.br[idx])
        ok = np.abs(dlat) > bside + margin
        return ok

    # ------------------------------------------------------------------ materials
    def make_materials(self):
        st = self.st
        k1, k2 = st.get("kerb_colors", ("red", "white"))
        colors = {"red": (0.82, 0.08, 0.07), "white": (0.95, 0.95, 0.95),
                  "blue": (0.1, 0.25, 0.75), "yellow": (0.95, 0.8, 0.1)}
        M = {}
        M["asphalt"] = C.material("asphalt", image=C.image("t_asphalt", C.tex_asphalt(1024, tone=0.26)),
                                  roughness=0.92)
        M["runoff"] = C.material("runoff", image=C.image("t_runoff", C.tex_asphalt(512, seed=11, tone=0.36,
                                                                                    tint=(0.97, 1.0, 1.05))),
                                 roughness=0.9)
        M["pitlane"] = C.material("pitlane", image=C.image("t_pit", C.tex_asphalt(512, seed=13, tone=0.30)),
                                  roughness=0.9)
        M["grass"] = C.material("grass", image=C.image("t_grass", C.tex_grass(512, hue=st["grass_hue"])),
                                roughness=0.95)
        M["terrain"] = C.material("terrain", image=C.image("t_terrain", C.tex_grass(512, seed=3, hue=st["grass_hue"],
                                                                                     stripes=0)),
                                  roughness=1.0, use_vcol=True)
        M["farground"] = C.material("farground", image=C.image("t_terrain", None), roughness=1.0)
        M["gravel"] = C.material("gravel", image=C.image("t_gravel", C.tex_gravel(512)), roughness=1.0)
        M["kerb"] = C.material("kerb", image=C.image("t_kerb", C.tex_stripes([colors[k1], colors[k2]], 64)),
                               roughness=0.7)
        M["line"] = C.material("decal_line", color=(0.95, 0.95, 0.93), roughness=0.7)
        M["concrete"] = C.material("concrete", image=C.image("t_concrete", C.tex_concrete(256)), roughness=0.85)
        M["tyre"] = C.material("tyrewall", image=C.image("t_tyre", C.tex_tyrewall()), roughness=0.8)
        M["armco"] = C.material("armco", image=C.image("t_armco", C.tex_armco()), roughness=0.35, metallic=0.7)
        M["crowd"] = C.material("crowd", image=C.image("t_crowd", C.tex_crowd()), roughness=0.9)
        M["garage"] = C.material("garage", image=C.image("t_garage", C.tex_garages()), roughness=0.6)
        M["windows"] = C.material("windows", image=C.image("t_windows", C.tex_windows()), roughness=0.25,
                                  metallic=0.3)
        M["roof"] = C.material("roof", color=(0.86, 0.87, 0.9), roughness=0.4, metallic=0.4)
        M["steel"] = C.material("steel", color=(0.32, 0.33, 0.36), roughness=0.45, metallic=0.8)
        M["water"] = C.material("water", color=(0.10, 0.22, 0.30), roughness=0.08)
        M["veil"] = C.material("veil", color=(0.78, 0.07, 0.06), roughness=0.5)
        M["gantry_dark"] = C.material("gantry_dark", color=(0.06, 0.06, 0.07), roughness=0.5)
        M["skyline"] = C.material("skyline", image=C.image("t_sky_win", C.tex_windows(seed=9, frame=(0.55, 0.58, 0.62),
                                                                                     glass=(0.30, 0.38, 0.48))),
                                  roughness=0.3, metallic=0.4)
        self.M = M

    # ------------------------------------------------------------------ track surfaces
    def build_road(self):
        n = self.n
        ids = np.r_[np.arange(n), 0]
        V, F, UV = self.ribbon(ids, self.wl[ids], -self.wr[ids], uv="lat", us=7, vs=7)
        C.mesh_object("road", V, F, UV, self.M["asphalt"])

        lines = C.MeshBuilder()
        lw = 0.28
        lines.add(*self.ribbon(ids, self.wl[ids] - 0.05, self.wl[ids] - 0.05 - lw, 0.012, 0.012))
        lines.add(*self.ribbon(ids, -self.wr[ids] + 0.05 + lw, -self.wr[ids] + 0.05, 0.012, 0.012))
        # start/finish line and grid slots
        quad = lambda a, b, c, d: (np.array([a, b, c, d]), [(0, 1, 2, 3)], np.zeros((4, 2)))  # noqa: E731
        w0l, w0r = self.wl[0], self.wr[0]
        pts = self.to_world(0, [(0.6, w0l, 0.014), (0.6, -w0r, 0.014), (-0.6, -w0r, 0.014), (-0.6, w0l, 0.014)])
        lines.add(*quad(*pts[[3, 2, 1, 0]]))
        self.grid = []
        for k in range(12):
            s_front = -(6.0 + 8.0 * k)
            i = int(round(s_front / self.ds)) % n
            side = 1 if k % 2 == 0 else -1
            lat = side * 0.45 * (self.wl[i] if side > 0 else self.wr[i])
            bars = [
                [(0.12, lat + 1.3, 0.014), (0.12, lat - 1.3, 0.014), (-0.12, lat - 1.3, 0.014), (-0.12, lat + 1.3, 0.014)],
                [(0.12, lat + 1.3, 0.014), (0.12, lat + 1.1, 0.014), (-1.6, lat + 1.1, 0.014), (-1.6, lat + 1.3, 0.014)],
                [(0.12, lat - 1.1, 0.014), (0.12, lat - 1.3, 0.014), (-1.6, lat - 1.3, 0.014), (-1.6, lat - 1.1, 0.014)],
            ]
            for b in bars:
                w = self.to_world(i, b)
                lines.add(*quad(*w[[3, 2, 1, 0]]))
            cg = self.to_world(i, [(-2.95, lat, 0.0)])[0]
            self.grid.append((cg, i))
        lines.build("lines", self.M["line"], smooth=False)

    def build_kerbs(self):
        kb = C.MeshBuilder()
        for side, k, w in ((1, self.kl, self.wl), (-1, self.kr, self.wr)):
            for a, b, ln in TD.segments_from_mask(k > 0):
                if ln < 3:
                    continue
                ids = self.wrap_ids(a, ln)
                ww = w[ids]
                if side > 0:
                    V, F, UV = self.ribbon(ids, ww + TD.KERB_W, ww - 0.05, 0.055, 0.012, us=TD.KERB_W, vs=4.0)
                else:
                    V, F, UV = self.ribbon(ids, -ww + 0.05, -ww - TD.KERB_W, 0.012, 0.055, us=TD.KERB_W, vs=4.0)
                kb.add(V, F, UV)
        kb.build("kerbs", self.M["kerb"], smooth=False)

    def build_runoff(self):
        d = self.d
        builders = {0: C.MeshBuilder(), 1: C.MeshBuilder(), 2: C.MeshBuilder()}
        for side, ro, w, b in ((1, d["runoff_l"], self.wl, self.bl), (-1, d["runoff_r"], self.wr, self.br)):
            for typ in (0, 1, 2):
                for a, _, ln in TD.segments_from_mask(ro == typ):
                    ids = self.wrap_ids(a, ln + 1)
                    dz = {0: -0.03, 1: -0.045, 2: -0.012}[typ]
                    uv, us = ("world", 16.0) if typ == 0 else (("world", 5.0) if typ == 1 else ("lat", 7.0))
                    if side > 0:
                        V, F, UV = self.ribbon(ids, b[ids], w[ids] - 0.02, dz, dz, uv=uv, us=us, vs=us)
                    else:
                        V, F, UV = self.ribbon(ids, -w[ids] + 0.02, -b[ids], dz, dz, uv=uv, us=us, vs=us)
                    builders[typ].add(V, F, UV)
        builders[0].build("runoff_grass", self.M["grass"])
        builders[1].build("runoff_gravel", self.M["gravel"])
        builders[2].build("runoff_asphalt", self.M["runoff"])

    def build_barriers(self):
        d = self.d
        default = self.st["wall"]
        mats = {"concrete": C.MeshBuilder(), "tyre": C.MeshBuilder(), "armco": C.MeshBuilder()}
        for side, b, cout in ((1, self.bl, d["corner_out_l"]), (-1, self.br, d["corner_out_r"])):
            kind = np.full(self.n, 0)  # 0 default straight, 1 tyre, 2 concrete (pit wall)
            kind[cout] = 1
            if (side > 0) == d["pit_side_left"]:
                kind[d["pit_mask"]] = 2
            names = {0: "concrete" if default == "concrete" else ("armco" if default != "tyre" else "concrete"),
                     1: "tyre", 2: "concrete"}
            for kval in (0, 1, 2):
                for a, _, ln in TD.segments_from_mask(kind == kval):
                    ids = self.wrap_ids(a, ln + 1)
                    th = 0.6 if kval == 1 else 0.35
                    h = 1.0 if kval != 0 or names[0] == "concrete" else 0.9
                    prof = [(0.0, -0.6), (0.0, h), (th, h), (th, -0.6)]
                    V, F, UV = self.sweep(ids, prof, b[ids], side, uv_s=4.0 if kval == 1 else 6.0)
                    mats[names[kval]].add(V, F, UV)
        for name, mb in mats.items():
            mb.build("barrier_" + name, self.M[name if name != "tyre" else "tyre"], smooth=False)

    # ------------------------------------------------------------------ terrain
    def build_terrain(self):
        st = self.st
        P, Z = self.P, self.Z
        relief = st["terrain_relief"]
        pad = 700.0 if relief > 10 else 560.0
        sp = 14.0
        lo = P.min(0) - pad
        hi = P.max(0) + pad
        gx = np.arange(lo[0], hi[0] + sp, sp)
        gy = np.arange(lo[1], hi[1] + sp, sp)
        nx, ny = len(gx), len(gy)
        GX, GY = np.meshgrid(gx, gy)
        G = np.c_[GX.ravel(), GY.ravel()]
        t0 = time.time()
        ni, dmin = nearest_samples(G, P)
        rel = G - P[ni]
        dlat = (rel * self.N[ni]).sum(1)
        bside = np.where(dlat > 0, self.bl[ni], self.br[ni])
        edge = np.abs(dlat) - bside          # distance beyond the barrier line
        edge = np.where(dmin > bside + 30, dmin - bside, edge)
        zt = Z[ni]
        # inverse-distance weighted regional height from the track elevation
        sub = np.arange(0, self.n, 6)
        Ps, Zs = P[sub], Z[sub]
        idw = np.empty(len(G))
        for c in range(0, len(G), 4096):
            g = G[c:c + 4096]
            d2 = ((g[:, None, :] - Ps[None]) ** 2).sum(-1) + 400.0
            w = 1.0 / d2 ** 1.3
            idw[c:c + 4096] = (w * Zs).sum(1) / w.sum(1)
        # rolling hills / valleys away from the circuit
        noise = C.fbm(256, octaves=5, base=3, persistence=0.55, seed=self.rng.integers(1e6))
        span = 3200.0
        u = ((G[:, 0] - lo[0]) / span * 256) % 256
        v = ((G[:, 1] - lo[1]) / span * 256) % 256
        nval = noise[v.astype(int), u.astype(int)]
        hills = relief * 2.2 * (nval - 0.5) * smoothstep(30, 420, edge)
        border = np.minimum.reduce([G[:, 0] - lo[0], hi[0] - G[:, 0], G[:, 1] - lo[1], hi[1] - G[:, 1]])
        far_rise = (1 - smoothstep(0, 320, border)) ** 2 * (18 + relief * 2.0)
        base = idw + hills + far_rise
        flat = zt - 0.45
        wgt = smoothstep(12, 70, edge)
        H = flat * (1 - wgt) + base * wgt
        H = np.where(edge < 12, np.minimum(H, flat), H)

        self.water_z = None
        shade = 0.86 + 0.28 * C.fbm(128, octaves=4, base=4, seed=5)[(v / 2).astype(int) % 128, (u / 2).astype(int) % 128]
        col = np.stack([shade, shade, shade], 1)
        if "lake" in self.cfg.get("landmarks", []):
            inside = point_in_poly(G, P)
            lake_w = smoothstep(70, 115, dmin) * inside
            self.water_z = Z.min() - 0.9
            bottom = self.water_z - 2.5
            H = H * (1 - lake_w) + bottom * lake_w
            H = np.where(inside & (lake_w < 0.01), np.maximum(H, self.water_z + 0.35), H)
            sand = np.array([0.95, 0.85, 0.62])
            col = np.where((lake_w > 0.2)[:, None], col * 0.4 + sand * 0.6 * (1 - lake_w[:, None] * 0.4), col)
            self.lake_mask = (G, lake_w > 0.05)
            m = (lake_w > 0.3).reshape(ny, nx)
            rows = []
            for j in range(0, ny, 2):
                k = 0
                while k < nx:
                    if m[j, k]:
                        k0 = k
                        while k < nx and m[j, k]:
                            k += 1
                        rows.append([round(float(-gy[j]), 1), round(float(gx[k0]) - sp / 2, 1), round(float(gx[k - 1]) + sp / 2, 1)])
                    k += 1
            self.layout["lake"] = dict(y=round(float(self.water_z), 3), cell=2 * sp, rows=rows)
        # steep slopes look earthier
        Hg = H.reshape(ny, nx)
        gyy, gxx = np.gradient(Hg, sp)
        slope = np.sqrt(gxx ** 2 + gyy ** 2).ravel()
        earth = smoothstep(0.35, 0.9, slope)[:, None]
        col = col * (1 - earth) + np.array([0.75, 0.62, 0.45]) * earth

        V = np.c_[G, H]
        idx = np.arange(nx * ny).reshape(ny, nx)
        a = idx[:-1, :-1].ravel()
        b = idx[:-1, 1:].ravel()
        c = idx[1:, 1:].ravel()
        dd = idx[1:, :-1].ravel()
        F = np.stack([a, b, c, dd], 1)
        UV = G / 18.0
        C.mesh_object("terrain", V, F, UV, self.M["terrain"], colors=col)
        self.terrain = dict(gx=gx, gy=gy, H=Hg, lo=lo, hi=hi, sp=sp)
        print("  terrain %dx%d in %.1fs" % (nx, ny, time.time() - t0))

        # far ground to the horizon
        cx, cy = (lo + hi) / 2
        R = 9000.0
        fz = H.min() - 4
        ring = []
        Vf = np.array([[cx - R, cy - R, fz], [cx + R, cy - R, fz], [cx + R, cy + R, fz], [cx - R, cy + R, fz]])
        C.mesh_object("farground", Vf, [(0, 1, 2, 3)], Vf[:, :2] / 60.0, self.M["farground"])

        if self.water_z is not None:
            inside_pts = G[self.lake_mask[1]]
            if len(inside_pts):
                l0 = inside_pts.min(0) - 40
                l1 = inside_pts.max(0) + 40
                Vw = np.array([[l0[0], l0[1], self.water_z], [l1[0], l0[1], self.water_z],
                               [l1[0], l1[1], self.water_z], [l0[0], l1[1], self.water_z]])
                C.mesh_object("water", Vw, [(0, 1, 2, 3)], Vw[:, :2] / 40.0, self.M["water"])

    def terrain_height(self, xy):
        t = self.terrain
        fx = (xy[:, 0] - t["gx"][0]) / t["sp"]
        fy = (xy[:, 1] - t["gy"][0]) / t["sp"]
        ix = np.clip(np.floor(fx).astype(int), 0, len(t["gx"]) - 2)
        iy = np.clip(np.floor(fy).astype(int), 0, len(t["gy"]) - 2)
        ax, ay = np.clip(fx - ix, 0, 1), np.clip(fy - iy, 0, 1)
        H = t["H"]
        return (H[iy, ix] * (1 - ax) * (1 - ay) + H[iy, ix + 1] * ax * (1 - ay)
                + H[iy + 1, ix] * (1 - ax) * ay + H[iy + 1, ix + 1] * ax * ay)

    # ------------------------------------------------------------------ structures
    def usable_run(self, ids, side, base_off, depth):
        """Longest contiguous run of ids where a structure fits without
        reaching into another part of the circuit."""
        P, N = self.P[ids], self.N[ids]
        far = P + N * (side * (base_off + depth))[:, None] if np.ndim(base_off) else P + N * side * (base_off + depth)
        mid = P + N * (side * (base_off + depth * 0.5))[:, None] if np.ndim(base_off) else P + N * side * (base_off + depth * 0.5)
        ok = np.ones(len(ids), bool)
        for pts in (far, mid):
            ni, dist = nearest_samples(pts, self.P)
            di = np.abs(ni - ids)
            di = np.minimum(di, self.n - di)
            rel = pts - self.P[ni]
            dlat = (rel * self.N[ni]).sum(1)
            bside = np.where(dlat > 0, self.bl[ni], self.br[ni])
            ok &= ~((di > 25) & (np.abs(dlat) < bside + 4))
        best, cur, start, bstart = 0, 0, 0, 0
        for k, o in enumerate(ok):
            if o:
                if cur == 0:
                    start = k
                cur += 1
                if cur > best:
                    best, bstart = cur, start
            else:
                cur = 0
        return ids[bstart:bstart + best]

    def build_grandstands(self):
        crowd, walls, roof = C.MeshBuilder(), C.MeshBuilder(), C.MeshBuilder()
        rows, tread, rise = 14, 0.85, 0.5
        for s_src, where, length in self.cfg["grandstands"]:
            i0 = self.d["src_to_idx"](s_src) if s_src >= 0 else int(round(s_src / self.ds)) % self.n
            ln = int(length / self.ds)
            ids = self.wrap_ids(i0 - ln // 2, ln)
            side = 1 if self.outside_left else -1
            b = self.bl if side > 0 else self.br
            base_off = float(b[ids].max()) + 4.0
            depth = rows * tread + 1.0
            ids = self.usable_run(ids, side, base_off, depth)
            if len(ids) < 8:
                print("  grandstand at", s_src, "skipped (no room)")
                continue
            prof = [(0.0, 1.3)]
            for r in range(rows):
                h = 1.3 + r * rise
                prof += [(r * tread, h + rise), ((r + 1) * tread, h + rise)]
            V, F, UV = self.sweep(ids, prof, base_off, side, uv_s=40.0, uv_p=None)
            UV[:, 1] = UV[:, 1] * 1.0
            crowd.add(V, F, UV)
            top = 1.3 + rows * rise + rise
            back = rows * tread
            V, F, UV = self.sweep(ids, [(0.0, -1.0), (0.0, 1.3)], base_off, side, uv_s=6.0)
            walls.add(V, F, UV)
            V, F, UV = self.sweep(ids, [(back, top), (back, -1.5)], base_off, side, uv_s=6.0)
            walls.add(V, F, UV)
            V, F, UV = self.sweep(ids, [(-1.5, top + 3.2), (back + 0.6, top + 3.6)], base_off, side, uv_s=6.0)
            roof.add(V, F, UV)
            # roof columns
            for k in range(0, len(ids), 4):
                i = ids[k]
                p = self.P[i] + self.N[i] * side * (base_off + back + 0.3)
                v, f, uv = C.cylinder(p[0], p[1], self.Z[i] - 1.0, 0.18, top + 4.6, seg=6)
                walls.add(v, f, uv)
            mid = ids[len(ids) // 2]
            c = self.P[mid] + self.N[mid] * side * (base_off + depth / 2)
            self.occupied.append((c[0], c[1], len(ids) * self.ds / 2 + 10))
            self.layout["grandstands"].append(dict(i0=int(ids[0]), count=int(len(ids)), side=side,
                                                   offset=round(base_off, 2), rows=rows, tread=tread, rise=rise))
        crowd.build("grandstand_seats", self.M["crowd"], smooth=False)
        walls.build("grandstand_walls", self.M["concrete"], smooth=False)
        roof.build("grandstand_roofs", self.M["roof"], smooth=False)

    def build_pits(self):
        d = self.d
        side = 1 if d["pit_side_left"] else -1
        w = self.wl if side > 0 else self.wr
        a = int(np.argmax(d["pit_mask"] & ~np.roll(d["pit_mask"], 1)))
        ln = int(d["pit_mask"].sum())
        ids = self.wrap_ids(a, ln)
        wall = 3.5 + 0.35
        base = w[ids] + wall
        lane_w = 11.0
        ids2 = self.usable_run(ids, side, float(base.max()), lane_w + 18)
        if len(ids2) < 10:
            print("  pit building skipped")
            return
        ids = ids2
        base = (w[ids] + wall)
        base_c = float(base.max())
        if side > 0:
            V, F, UV = self.ribbon(ids, np.full(len(ids), base_c + lane_w), base - 0.01, -0.005, -0.005, us=7, vs=7)
        else:
            V, F, UV = self.ribbon(ids, -base + 0.01, np.full(len(ids), -(base_c + lane_w)), -0.005, -0.005, us=7, vs=7)
        C.mesh_object("pitlane", V, F, UV, self.M["pitlane"])
        # pit lane white line
        lb = C.MeshBuilder()
        off = base_c + lane_w * 0.42
        if side > 0:
            lb.add(*self.ribbon(ids, np.full(len(ids), off + 0.12), np.full(len(ids), off - 0.12), 0.008, 0.008))
        else:
            lb.add(*self.ribbon(ids, np.full(len(ids), -off + 0.12), np.full(len(ids), -off - 0.12), 0.008, 0.008))
        lb.build("pit_lines", self.M["line"], smooth=False)
        # garages: doors at ground level, hospitality glazing above, flat roof
        g0 = base_c + lane_w
        depth = 16.0
        gar = C.MeshBuilder()
        win = C.MeshBuilder()
        rf = C.MeshBuilder()
        V, F, UV = self.sweep(ids, [(0.0, -0.5), (0.0, 5.0)], g0, side, uv_s=24.0)
        UV[:, 1] = np.clip(UV[:, 1] * 1.1, 0, 1)
        gar.add(V, F, UV)
        V, F, UV = self.sweep(ids, [(0.0, 5.0), (-1.2, 5.2), (-1.2, 9.5)], g0, side, uv_s=16.0)
        win.add(V, F, UV)
        V, F, UV = self.sweep(ids, [(-2.5, 9.5), (depth, 9.5), (depth, -1.0)], g0, side, uv_s=10.0)
        rf.add(V, F, UV)
        gar.build("pit_garages", self.M["garage"], smooth=False)
        win.build("pit_windows", self.M["windows"], smooth=False)
        rf.build("pit_roof", self.M["concrete"], smooth=False)
        mid = ids[len(ids) // 2]
        c = self.P[mid] + self.N[mid] * side * (g0 + depth / 2)
        self.occupied.append((c[0], c[1], len(ids) * self.ds / 2 + 15))
        self.layout["pit"] = dict(i0=int(ids[0]), count=int(len(ids)), side=side, wall=round(wall, 2),
                                  lane=round(base_c, 2), laneWidth=lane_w, depth=depth)

    def build_gantry(self):
        i = 0
        bl, br = self.bl[i], self.br[i]
        dark = C.MeshBuilder()
        yl, yr = bl + 0.8, -(br + 0.8)
        for y in (yl, yr):
            v, f, uv = C.box(0, 0, 0, 0.8, 0.8, 7.4)
            v[:, 1] += y
            v[:, 0] += 1.0
            v[:, 2] -= 0.5
            dark.add(self.to_world(i, v), f, uv)
        v, f, uv = C.box(0, 0, 0, 0.7, (yl - yr) + 0.8, 0.9)
        v[:, 1] += (yl + yr) / 2
        v[:, 0] += 1.0
        v[:, 2] += 6.4
        dark.add(self.to_world(i, v), f, uv)
        # light panel above the centre of the track
        v, f, uv = C.box(0, 0, 0, 0.5, 5.2, 1.7)
        v[:, 0] += 0.6
        v[:, 2] += 4.8
        dark.add(self.to_world(i, v), f, uv)
        dark.build("gantry", self.M["gantry_dark"], smooth=False)
        for k in range(5):
            mat = C.material("startlight_%d" % k, color=(0.12, 0.02, 0.02), roughness=0.3,
                             emission=(0.0, 0.0, 0.0), emission_strength=0.0)
            lb = C.MeshBuilder()
            for zz in (5.15, 5.95):
                y = (k - 2) * 0.95
                v, f, uv = C.cylinder(0, 0, 0, 0.26, 0.12, seg=14)
                # cylinder axis along local x (facing the grid behind the line)
                v = v[:, [2, 0, 1]]
                v[:, 0] = 0.3 - v[:, 0]
                v[:, 1] += y
                v[:, 2] += zz
                lb.add(self.to_world(i, v), f, uv)
            lb.build("StartLight%d" % k, mat, smooth=True)

    def build_landmarks(self):
        lm = self.cfg.get("landmarks", [])
        if "skyline" in lm:
            sb = C.MeshBuilder()
            c = self.P.mean(0) + np.array([200.0, 3400.0])
            rng = np.random.default_rng(42)
            for k in range(46):
                x = c[0] + rng.normal(0, 380)
                y = c[1] + rng.normal(0, 260)
                h = float(np.clip(rng.gamma(3.0, 45.0), 40, 300))
                w = rng.uniform(28, 60)
                dd = w * rng.uniform(0.7, 1.3)
                rot = rng.uniform(-0.2, 0.2)
                v, f, uv = C.box(x, y, -20, w, dd, h + 20, rot=rot)
                # three.js frame: (x, -y); rotation about +Y flips sign
                self.layout["skyline"].append([round(x, 1), round(-y, 1), round(w, 1), round(dd, 1), round(h, 1), round(-rot, 3)])
                uvv = np.c_[(v[:, 0] + v[:, 1]) / 40.0, v[:, 2] / 40.0]
                sb.add(v, f, uvv)
            sb.build("skyline", self.M["skyline"], smooth=False)
        if "tower" in lm:
            target = np.array([470.0, 170.0])
            cand = target + np.stack(np.meshgrid(np.arange(-260, 261, 10), np.arange(-260, 261, 10)), -1).reshape(-1, 2)
            _, dist = nearest_samples(cand, self.P)
            score = np.minimum(dist, 90) - 0.25 * np.linalg.norm(cand - target, axis=1)
            p = cand[np.argmax(score)]
            z0 = float(self.terrain_height(p[None])[0]) - 0.5
            tb = C.MeshBuilder()
            v, f, uv = C.cylinder(p[0], p[1], z0, 2.6, 78, seg=20)
            tb.add(v, f, uv)
            v, f, uv = C.cylinder(p[0], p[1], z0 + 70, 8.5, 3.2, seg=28)
            tb.add(v, f, uv)
            tb.build("tower_core", self.M["concrete"])
            gl = C.MeshBuilder()
            v, f, uv = C.cylinder(p[0], p[1], z0 + 73.2, 8.0, 3.0, seg=28, r_top=8.6)
            gl.add(v, f, uv)
            gl.build("tower_glass", self.M["windows"])
            veil = C.MeshBuilder()
            for k in range(30):
                a = 2 * math.pi * k / 30
                pts = []
                for j in range(17):
                    t = j / 16
                    r = 8.0 + 11.0 * t + 7.0 * math.sin(math.pi * t)
                    z = z0 + 70.0 * (1 - t)
                    aa = a + 0.35 * t
                    pts.append((p[0] + r * math.cos(aa), p[1] + r * math.sin(aa), z))
                pts = np.array(pts)
                tang = np.gradient(pts, axis=0)
                rad = np.c_[np.cos(a) * np.ones(17), np.sin(a) * np.ones(17), np.zeros(17)]
                side_v = np.cross(tang, rad)
                side_v /= np.linalg.norm(side_v, axis=1)[:, None]
                V = np.zeros((34, 3))
                V[0::2] = pts + side_v * 0.45
                V[1::2] = pts - side_v * 0.45
                F = [(2 * j, 2 * j + 1, 2 * j + 3, 2 * j + 2) for j in range(16)]
                veil.add(V, F, np.zeros((34, 2)))
            veil.build("tower_veil", self.M["veil"], smooth=False)
            self.occupied.append((p[0], p[1], 40))
            self.layout["tower"] = dict(x=round(float(p[0]), 2), z=round(float(-p[1]), 2), y=round(z0, 2))

    # ------------------------------------------------------------------ trees
    def place_trees(self):
        cfg = self.st["trees"]
        target = cfg["count"]
        types = cfg["types"]
        t = self.terrain
        lo, hi = t["lo"] + 40, t["hi"] - 40
        dens = C.fbm(128, octaves=4, base=3, seed=7)
        out = []
        tries = 0
        names = [tt for tt, _ in types]
        probs = np.array([p for _, p in types])
        probs /= probs.sum()
        while len(out) < target and tries < 12:
            tries += 1
            m = target * 3
            pts = np.c_[self.rng.uniform(lo[0], hi[0], m), self.rng.uniform(lo[1], hi[1], m)]
            # clumpy forests
            du = ((pts[:, 0] - lo[0]) / 2600 * 128).astype(int) % 128
            dv = ((pts[:, 1] - lo[1]) / 2600 * 128).astype(int) % 128
            keep = self.rng.random(m) < np.clip((dens[dv, du] - 0.35) * 3.2, 0.04, 1.0)
            pts = pts[keep]
            ni, dist = nearest_samples(pts, self.P)
            rel = pts - self.P[ni]
            dlat = (rel * self.N[ni]).sum(1)
            bside = np.where(dlat > 0, self.bl[ni], self.br[ni])
            ok = (np.abs(dlat) > bside + 7) & (dist > bside + 7)
            for (x, y, r) in self.occupied:
                ok &= np.hypot(pts[:, 0] - x, pts[:, 1] - y) > r
            if self.water_z is not None:
                G, lake = self.lake_mask
                gi = np.clip(((pts[:, 0] - t["gx"][0]) / t["sp"]).round().astype(int), 0, len(t["gx"]) - 1)
                gj = np.clip(((pts[:, 1] - t["gy"][0]) / t["sp"]).round().astype(int), 0, len(t["gy"]) - 1)
                ok &= ~lake.reshape(len(t["gy"]), len(t["gx"]))[gj, gi]
            pts = pts[ok]
            for p in pts:
                if len(out) >= target:
                    break
                out.append(p)
        pts = np.array(out)
        z = self.terrain_height(pts) - 0.1
        typ = self.rng.choice(len(names), size=len(pts), p=probs)
        scale = self.rng.uniform(0.75, 1.35, len(pts))
        rot = self.rng.uniform(0, 2 * math.pi, len(pts))
        self.trees = dict(types=names, data=np.c_[pts[:, 0], z, -pts[:, 1], scale, rot, typ])
        print("  trees", len(pts))

    # ------------------------------------------------------------------ export
    def export(self):
        glb = os.path.join(C.ASSETS, "models", "tracks", self.tid + ".glb")
        C.export_glb(glb, draco=True)
        d = self.d
        r2 = lambda a: [round(float(x), 2) for x in a]  # noqa: E731
        r3 = lambda a: [round(float(x), 3) for x in a]  # noqa: E731
        mm = np.arange(0, self.n, 4)
        trees = self.trees["data"]
        grid = []
        for cg, i in self.grid:
            yaw = math.atan2(self.T[i][0], -self.T[i][1])   # three.js yaw for heading
            grid.append([round(cg[0], 2), round(float(self.Z[i]), 3), round(-cg[1], 2), round(yaw, 4)])
        cfg = self.cfg
        out = dict(
            id=self.tid, name=cfg["name"], fullName=cfg["full_name"], country=cfg["country"],
            city=cfg["city"], length=round(self.L, 1), n=self.n, ds=round(self.ds, 5),
            clockwise=bool(d["clockwise"]),
            x=r2(self.P[:, 0]), y=r3(self.Z), z=r2(-self.P[:, 1]),
            wl=r2(self.wl), wr=r2(self.wr), kl=r2(self.kl), kr=r2(self.kr),
            bl=r2(self.bl), br=r2(self.br),
            rl=[int(v) for v in d["runoff_l"]], rr=[int(v) for v in d["runoff_r"]],
            sectors=[round(self.L / 3, 1), round(2 * self.L / 3, 1)],
            grid=grid,
            minimap=[[round(float(self.P[i, 0]), 1), round(float(-self.P[i, 1]), 1)] for i in mm],
            treeTypes=self.trees["types"],
            trees=[round(float(v), 2) for v in trees[:, :5].ravel()],
            treeType=[int(v) for v in trees[:, 5]],
            sky=cfg["sky"],
            waterY=None if self.water_z is None else round(float(self.water_z), 3),
            elevationRange=[round(float(self.Z.min()), 1), round(float(self.Z.max()), 1)],
            style=dict(wall=self.st["wall"], cornerRunoff=self.st["corner_runoff"], grass=self.st["grass_hue"]),
            layout=self.layout,
        )
        path = os.path.join(C.ASSETS, "tracks", self.tid + ".json")
        with open(path, "w") as fh:
            json.dump(out, fh, separators=(",", ":"))
        print("  wrote", path, "%.0f KB" % (os.path.getsize(path) / 1024))

    def build(self):
        t0 = time.time()
        C.reset()
        self.make_materials()
        self.build_road()
        self.build_kerbs()
        self.build_runoff()
        self.build_barriers()
        self.build_terrain()
        self.build_pits()
        self.build_grandstands()
        self.build_gantry()
        self.build_landmarks()
        self.place_trees()
        self.export()
        print("built", self.tid, "in %.1fs" % (time.time() - t0))


def main():
    ids = [a for a in C.script_args() if a in TRACKS] or list(TRACKS)
    for tid in ids:
        print("== building", tid)
        Track(tid).build()


if __name__ == "__main__":
    main()
