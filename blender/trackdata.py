"""Centreline processing for the circuits (numpy only, runs inside Blender).

Produces a uniformly sampled closed loop with widths, elevation, kerbs,
run-off surfaces and barrier positions. Coordinates here are Blender's:
x = east, y = north, z = up, metres.
"""
import os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SPACING = 3.0          # metres between samples
KERB_W = 1.5           # kerb width outside the white line
SURF = {"grass": 0, "gravel": 1, "asphalt": 2}


# --------------------------------------------------------------------------- helpers
def periodic_smooth(a, sigma):
    """Gaussian smoothing of a periodic 1D/2D array along axis 0."""
    if sigma <= 0:
        return a.copy()
    r = int(np.ceil(sigma * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    n = len(a)
    idx = (np.arange(n)[:, None] + np.arange(-r, r + 1)[None, :]) % n
    if a.ndim == 1:
        return (a[idx] * k).sum(1)
    return np.einsum("nk,nkd->nd", np.broadcast_to(k, idx.shape), a[idx])


def periodic_minfilter(a, r):
    n = len(a)
    idx = (np.arange(n)[:, None] + np.arange(-r, r + 1)[None, :]) % n
    return a[idx].min(1)


def catmull_rom_closed(pts, sub=8):
    n = len(pts)
    out = []
    for i in range(n):
        p0, p1, p2, p3 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]
        for t in np.arange(sub) / sub:
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    return np.array(out)


def arclength(pts, closed=True):
    d = np.diff(np.vstack([pts, pts[:1]]) if closed else pts, axis=0)
    seg = np.linalg.norm(d, axis=1)
    return np.r_[0.0, np.cumsum(seg)], seg


def resample_closed(pts, spacing, extra=None):
    """Resample a closed polyline at uniform arc length. `extra` columns are
    interpolated along with the positions."""
    dense = catmull_rom_closed(pts, 8)
    s_dense, _ = arclength(dense)
    L = s_dense[-1]
    n = int(round(L / spacing))
    s_new = np.arange(n) * (L / n)
    loop = np.vstack([dense, dense[:1]])
    out = np.c_[np.interp(s_new, s_dense, loop[:, 0]), np.interp(s_new, s_dense, loop[:, 1])]
    ex = None
    if extra is not None:
        s_src, _ = arclength(pts)
        ex_loop = np.vstack([extra, extra[:1]])
        # map source-sample arclength to dense arclength proportionally
        s_src_scaled = s_src * (L / s_src[-1])
        ex = np.stack([np.interp(s_new, s_src_scaled, ex_loop[:, k]) for k in range(extra.shape[1])], 1)
    return out, ex, L


def hermite_patch(xy, extra, s0, s1, tangent_scale=1.0):
    """Replace the source section between arclength s0 and s1 with a smooth
    cubic Hermite curve matching position and heading at both ends."""
    s, _ = arclength(xy)
    s = s[:-1]
    i0 = int(np.searchsorted(s, s0))
    i1 = int(np.searchsorted(s, s1))
    p0, p1 = xy[i0], xy[i1]
    t0 = xy[i0 + 1] - xy[i0 - 1]
    t1 = xy[i1 + 1] - xy[i1 - 1]
    chord = np.linalg.norm(p1 - p0)
    t0 = t0 / np.linalg.norm(t0) * chord * tangent_scale
    t1 = t1 / np.linalg.norm(t1) * chord * tangent_scale
    m = max(4, int(chord / 5.0))
    u = np.linspace(0, 1, m + 1)[1:-1][:, None]
    h00 = 2 * u ** 3 - 3 * u ** 2 + 1
    h10 = u ** 3 - 2 * u ** 2 + u
    h01 = -2 * u ** 3 + 3 * u ** 2
    h11 = u ** 3 - u ** 2
    curve = h00 * p0 + h10 * t0 + h01 * p1 + h11 * t1
    ex_mid = extra[i0] + (extra[i1] - extra[i0]) * u
    xy2 = np.vstack([xy[: i0 + 1], curve, xy[i1:]])
    ex2 = np.vstack([extra[: i0 + 1], ex_mid, extra[i1:]])
    return xy2, ex2


def periodic_interp_keys(s, L, keys, L_src):
    """Smooth periodic interpolation of (s, value) keyframes (Catmull-Rom)."""
    ks = np.array([k[0] for k in keys], float) * (L / L_src)
    kv = np.array([k[1] for k in keys], float)
    order = np.argsort(ks)
    ks, kv = ks[order], kv[order]
    # extend periodically by two keys on each side
    ks_e = np.r_[ks[-2:] - L, ks, ks[:2] + L]
    kv_e = np.r_[kv[-2:], kv, kv[:2]]
    j = np.clip(np.searchsorted(ks_e, s, side="right") - 1, 1, len(ks_e) - 3)
    a, b = ks_e[j], ks_e[j + 1]
    t = np.clip((s - a) / np.maximum(b - a, 1e-6), 0, 1)
    p0, p1, p2, p3 = kv_e[j - 1], kv_e[j], kv_e[j + 1], kv_e[j + 2]
    t2, t3 = t * t, t * t * t
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                  + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)


def segments_from_mask(mask):
    """Return list of (start, end) index ranges (inclusive, may wrap) of True runs."""
    n = len(mask)
    if mask.all():
        return [(0, n - 1)]
    if not mask.any():
        return []
    # rotate so index 0 is False
    off = int(np.argmin(mask))
    m = np.roll(mask, -off)
    segs = []
    i = 0
    while i < n:
        if m[i]:
            j = i
            while j + 1 < n and m[j + 1]:
                j += 1
            segs.append(((i + off) % n, (j + off) % n, j - i + 1))
            i = j + 1
        else:
            i += 1
    return segs


def idx_range(a, length, n):
    return (a + np.arange(length)) % n


# --------------------------------------------------------------------------- main
def build(cfg):
    raw = np.loadtxt(os.path.join(HERE, "data", cfg["csv"]), delimiter=",", comments="#")
    xy = raw[:, :2].copy()
    wr, wl = raw[:, 2].copy(), raw[:, 3].copy()
    extra = np.c_[wl, wr]
    _, seg = arclength(xy)
    L_src = seg.sum()

    if "patch" in cfg:
        p = cfg["patch"]
        xy, extra = hermite_patch(xy, extra, p["s0"], p["s1"], p.get("tangent_scale", 1.0))

    pts, ex, L = resample_closed(xy, SPACING, extra)
    pts = periodic_smooth(pts, 1.2)
    n = len(pts)
    s = np.arange(n) * (L / n)
    wl = np.clip(periodic_smooth(ex[:, 0], 8), 5.0, 14.0)
    wr = np.clip(periodic_smooth(ex[:, 1], 8), 5.0, 14.0)

    # elevation (source metres -> this loop)
    z = periodic_interp_keys(s, L, cfg["elev"], L_src)
    z = periodic_smooth(z, 6)

    # rotate so index 0 is the start/finish line
    shift = int(round(cfg.get("start_s", 0.0) * (L / L_src) / (L / n))) % n
    def rot(a):
        return np.roll(a, -shift, axis=0)
    pts, wl, wr, z = rot(pts), rot(wl), rot(wr), rot(z)
    s_src_scale = L / L_src
    start_shift_m = shift * (L / n)

    def src_to_idx(s_src):
        """Source-metre position -> sample index in the rotated loop."""
        return int(round(((s_src * s_src_scale - start_shift_m) % L) / (L / n))) % n

    # frames
    t = np.roll(pts, -1, 0) - np.roll(pts, 1, 0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    nrm = np.c_[-t[:, 1], t[:, 0]]                  # left normal
    heading = np.unwrap(np.arctan2(t[:, 1], t[:, 0]))
    dh = np.diff(np.r_[heading, heading[0] + (heading[-1] - heading[0]) + (heading[1] - heading[0])])
    dh = (dh + np.pi) % (2 * np.pi) - np.pi
    kappa = periodic_smooth(dh / (L / n), 2)         # +ve = left turn
    area = 0.5 * np.sum(pts[:, 0] * np.roll(pts[:, 1], -1) - np.roll(pts[:, 0], -1) * pts[:, 1])
    clockwise = area < 0

    st = cfg["style"]
    # ---------------------------------------------------------------- corners & kerbs
    R_KERB = 230.0
    corner = np.abs(kappa) > 1.0 / R_KERB
    corner = periodic_minfilter(~periodic_minfilter(~corner, 2), 2)  # close small gaps
    kl = np.zeros(n)
    kr = np.zeros(n)
    runoff_l = np.full(n, SURF["grass"])
    runoff_r = np.full(n, SURF["grass"])
    corner_out_l = np.zeros(n, bool)
    corner_out_r = np.zeros(n, bool)
    corner_in_l = np.zeros(n, bool)
    corner_in_r = np.zeros(n, bool)
    segs = segments_from_mask(corner)
    for a, b, ln in segs:
        if ln < 3:
            continue
        ids = idx_range(a, ln, n)
        sign = np.sign(kappa[ids].sum())
        inside_ids = idx_range(a - 2, ln + 4, n)
        exit_ids = idx_range(a + ln // 2, ln - ln // 2 + 9, n)
        out_ids = idx_range(a - 4, ln + 14, n)
        if sign > 0:   # left turn: inside = left
            kl[inside_ids] = KERB_W
            kr[exit_ids] = KERB_W
            corner_out_r[out_ids] = True
            corner_in_l[inside_ids] = True
        else:
            kr[inside_ids] = KERB_W
            kl[exit_ids] = KERB_W
            corner_out_l[out_ids] = True
            corner_in_r[inside_ids] = True
    rs = SURF[st["corner_runoff"]]
    runoff_l[corner_out_l] = rs
    runoff_r[corner_out_r] = rs

    # ---------------------------------------------------------------- barriers
    gap_l = np.full(n, st["straight_gap"])
    gap_r = np.full(n, st["straight_gap"])
    gap_l[corner_out_l] = st["corner_gap"]
    gap_r[corner_out_r] = st["corner_gap"]
    gap_l[corner_in_l] = np.maximum(gap_l[corner_in_l], st["inside_gap"])
    gap_r[corner_in_r] = np.maximum(gap_r[corner_in_r], st["inside_gap"])
    gap_l = periodic_smooth(gap_l, 10)
    gap_r = periodic_smooth(gap_r, 10)
    bl = wl + kl + gap_l
    br = wr + kr + gap_r

    # pit straight: pit wall close on the inside of the circuit
    pit_side_left = not clockwise   # inside of a clockwise loop is on the right
    ds = L / n
    pit_ids = idx_range(int(round(cfg["pit_from"] / ds)) % n, int((cfg["pit_to"] - cfg["pit_from"]) / ds), n)
    pit_mask = np.zeros(n, bool)
    pit_mask[pit_ids] = True
    pit_wall = 3.5
    if pit_side_left:
        bl = np.where(pit_mask, np.minimum(bl, wl + pit_wall), bl)
        kl[pit_mask] = 0
        runoff_l[pit_mask] = SURF["asphalt"]
    else:
        br = np.where(pit_mask, np.minimum(br, wr + pit_wall), br)
        kr[pit_mask] = 0
        runoff_r[pit_mask] = SURF["asphalt"]

    # inside of tight corners: keep the offset curve from folding over
    radius = 1.0 / np.maximum(np.abs(kappa), 1e-4)
    lim = np.maximum(0.72 * radius, 6.0)
    bl = np.where(kappa > 0, np.minimum(bl, np.maximum(lim, wl + kl + 1.5)), bl)
    br = np.where(kappa < 0, np.minimum(br, np.maximum(lim, wr + kr + 1.5)), br)

    # proximity to other parts of the circuit: put the wall half way between
    wavg = 0.5 * (wl + wr)
    excl = max(25, int(90 / ds))
    for side, b, w in ((1, bl, wl), (-1, br, wr)):
        lim_arr = np.full(n, 1e9)
        for c0 in range(0, n, 256):
            ii = np.arange(c0, min(n, c0 + 256))
            q = pts[None, :, :] - pts[ii, None, :]             # (c, n, 2)
            along = np.einsum("cnk,ck->cn", q, side * nrm[ii])
            perp = np.abs(np.einsum("cnk,ck->cn", q, t[ii]))
            di = np.abs(ii[:, None] - np.arange(n)[None, :])
            di = np.minimum(di, n - di)
            ok = (along > 0) & (perp < 2.6) & (di > excl)
            mid = 0.5 * (w[ii][:, None] + along - wavg[None, :])
            mid = np.where(ok, mid, 1e9)
            lim_arr[ii] = mid.min(1)
        lim_arr = periodic_minfilter(lim_arr, 6)
        b[:] = np.minimum(b, lim_arr)
    bl = np.maximum(periodic_smooth(periodic_minfilter(bl, 3), 3), wl + kl + 1.2)
    br = np.maximum(periodic_smooth(periodic_minfilter(br, 3), 3), wr + kr + 1.2)

    # runoff surface cannot be gravel where the barrier is very close
    runoff_l = np.where(bl - wl - kl < 3.0, SURF["grass"], runoff_l)
    runoff_r = np.where(br - wr - kr < 3.0, SURF["grass"], runoff_r)
    if pit_side_left:
        runoff_l[pit_mask] = SURF["asphalt"]
    else:
        runoff_r[pit_mask] = SURF["asphalt"]

    # vertical curvature (for load/compression) is computed at runtime from z
    return dict(
        pts=pts, z=z, t=t, nrm=nrm, s=np.arange(n) * ds, L=L, n=n, ds=ds,
        wl=wl, wr=wr, kl=kl, kr=kr, bl=bl, br=br,
        runoff_l=runoff_l, runoff_r=runoff_r, kappa=kappa,
        clockwise=clockwise, pit_mask=pit_mask, pit_side_left=pit_side_left,
        corner_out_l=corner_out_l, corner_out_r=corner_out_r,
        src_to_idx=src_to_idx,
    )
