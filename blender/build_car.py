"""Generic single-seater (modern ground-effect era proportions), built from
lofted sections in Blender.

Usage: blender -b -P blender/build_car.py   |   python blender/build_car.py
Output: assets/models/car.glb

Conventions (Blender): the car faces -Y, +X is the car's left, Z up, origin on
the ground below the centre of mass. Front axle at y=-1.6, rear axle at y=+2.0
(3.6 m wheelbase). Wheels are separate objects named wheel_FL/FR/RL/RR with
their origin at the hub so the game can spin and steer them.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import bl_common as C  # noqa: E402

FRONT_AXLE, REAR_AXLE = -1.6, 2.0
WHEEL_R = 0.36
TRACK_F, TRACK_R = 0.80, 0.78


# --------------------------------------------------------------------------- primitives
def superellipse_ring(cx, y, cz, w, ht, hb, p=2.6, k=28, flat_bottom=0.0):
    pts = []
    for i in range(k):
        a = 2 * math.pi * i / k
        c, s = math.cos(a), math.sin(a)
        x = cx + w * math.copysign(abs(c) ** (2 / p), c)
        h = ht if s > 0 else hb
        z = cz + h * math.copysign(abs(s) ** (2 / p), s)
        if s < 0 and flat_bottom:
            z = max(z, cz - hb * (1 - flat_bottom) - hb * flat_bottom)
        pts.append((x, y, z))
    return np.array(pts)


def loft(rings, cap_start=True, cap_end=True):
    """Bridge closed rings (each (K,3)) into a tube; optional fan caps."""
    k = len(rings[0])
    V = np.vstack(rings)
    F = []
    for r in range(len(rings) - 1):
        for i in range(k):
            a, b = r * k + i, r * k + (i + 1) % k
            F.append((a, b, b + k, a + k))
    UV = np.zeros((len(V), 2))
    for r in range(len(rings)):
        UV[r * k:(r + 1) * k, 0] = r / max(len(rings) - 1, 1)
        UV[r * k:(r + 1) * k, 1] = np.arange(k) / k
    extra = []
    if cap_start:
        extra.append(rings[0].mean(0))
        c = len(V) + len(extra) - 1
        F += [(c, (i + 1) % k, i) for i in range(k)]
    if cap_end:
        extra.append(rings[-1].mean(0))
        c = len(V) + len(extra) - 1
        base = (len(rings) - 1) * k
        F += [(c, base + i, base + (i + 1) % k) for i in range(k)]
    if extra:
        V = np.vstack([V, extra])
        UV = np.vstack([UV, np.zeros((len(extra), 2))])
    return V, F, UV


def interp_sections(secs, n_between=3):
    """Catmull-Rom interpolate a list of section tuples for smoother lofts."""
    secs = [np.array(s, float) for s in secs]
    out = []
    for i in range(len(secs) - 1):
        p0 = secs[max(i - 1, 0)]
        p1, p2 = secs[i], secs[i + 1]
        p3 = secs[min(i + 2, len(secs) - 1)]
        for t in np.arange(n_between) / n_between:
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(secs[-1])
    return out


def body_loft(secs, k=28, n_between=3, cap_start=True, cap_end=True, mirror_x=False):
    """secs: (cx, y, cz, w, ht, hb, p)."""
    rings = []
    for s in interp_sections(secs, n_between):
        cx, y, cz, w, ht, hb, p = s
        r = superellipse_ring(cx, y, cz, max(w, 0.004), max(ht, 0.004), max(hb, 0.004), p, k)
        if mirror_x:
            r[:, 0] *= -1
        rings.append(r)
    return loft(rings, cap_start, cap_end)


def airfoil(chord, thick, m=14):
    """Closed thin airfoil outline in (chord, normal) coordinates, LE at 0."""
    xs = (1 - np.cos(np.linspace(0, math.pi, m))) / 2
    yt = 5 * thick * (0.2969 * np.sqrt(xs) - 0.126 * xs - 0.3516 * xs ** 2 + 0.2843 * xs ** 3 - 0.1036 * xs ** 4)
    camber = 0.06 * thick * 8 * xs * (1 - xs)
    upper = np.c_[xs, camber + yt]
    lower = np.c_[xs, camber - yt][::-1][1:-1]
    return np.vstack([upper, lower]) * np.array([chord, chord])


def wing_element(stations, thick=0.12, m=12):
    """stations: list of (x_span, y_le, z_le, chord, angle_deg). Chord runs to +y
    (rearwards), angle raises the trailing edge (downforce attitude)."""
    rings = []
    for (x, y, z, ch, ang) in stations:
        prof = airfoil(1.0, thick, m)
        a = math.radians(ang)
        # chord along +y, thickness along +z; rotate TE upward by angle
        py = prof[:, 0] * ch
        pz = prof[:, 1] * ch
        ry = py * math.cos(a) - pz * math.sin(a)
        rz = pz * math.cos(a) + py * math.sin(a)
        rings.append(np.c_[np.full(len(py), x), y + ry, z + rz])
    return loft(rings, True, True)


def tube(path, radius, k=10, cap=True):
    path = np.asarray(path, float)
    rad = np.broadcast_to(radius, len(path))
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    up = np.array([0.0, 0.0, 1.0])
    rings = []
    nprev = None
    for i, p in enumerate(path):
        n = np.cross(t[i], up if abs(t[i] @ up) < 0.95 else np.array([1.0, 0, 0]))
        n /= np.linalg.norm(n)
        if nprev is not None and n @ nprev < 0:
            n = -n
        nprev = n
        b = np.cross(t[i], n)
        ang = np.linspace(0, 2 * math.pi, k, endpoint=False)
        rings.append(p + rad[i] * (np.cos(ang)[:, None] * n + np.sin(ang)[:, None] * b))
    return loft(rings, cap, cap)


def plate(outline_xz=None, y0=0.0, thickness=0.01, outline_yz=None, x0=0.0):
    """Extrude a 2D outline into a thin plate. Either in the X-Z plane at y0
    (outline_xz) or in the Y-Z plane at x0 (outline_yz, e.g. endplates)."""
    if outline_yz is not None:
        o = np.asarray(outline_yz, float)
        a = np.c_[np.full(len(o), x0 - thickness / 2), o]
        b = np.c_[np.full(len(o), x0 + thickness / 2), o]
    else:
        o = np.asarray(outline_xz, float)
        a = np.c_[o[:, 0], np.full(len(o), y0 - thickness / 2), o[:, 1]]
        b = np.c_[o[:, 0], np.full(len(o), y0 + thickness / 2), o[:, 1]]
    k = len(o)
    V = np.vstack([a, b])
    F = [tuple(range(k))[::-1], tuple(range(k, 2 * k))]
    for i in range(k):
        j = (i + 1) % k
        F.append((i, j, j + k, i + k))
    return V, F, np.zeros((len(V), 2))


def mirror(V, F, UV):
    V2 = V.copy()
    V2[:, 0] *= -1
    F2 = [tuple(reversed(f)) for f in F]
    return V2, F2, UV


# --------------------------------------------------------------------------- car
def build():
    C.reset()
    M = dict(
        paint=C.material("car_paint", color=(0.04, 0.13, 0.42), roughness=0.28, metallic=0.55, coat=1.0),
        accent=C.material("car_accent", color=(1.0, 0.42, 0.02), roughness=0.3, metallic=0.2, coat=1.0),
        white=C.material("car_white", color=(0.93, 0.94, 0.95), roughness=0.3, coat=0.8),
        carbon=C.material("car_carbon", color=(0.035, 0.037, 0.042), roughness=0.38, metallic=0.25),
        dark=C.material("car_dark", color=(0.01, 0.01, 0.012), roughness=0.6),
        tyre=C.material("tyre_rubber", color=(0.03, 0.03, 0.032), roughness=0.88),
        ring=C.material("tyre_mark", color=(0.9, 0.08, 0.06), roughness=0.6),
        rim=C.material("rim", color=(0.12, 0.12, 0.13), roughness=0.3, metallic=0.85),
        helmet=C.material("helmet", color=(0.97, 0.82, 0.05), roughness=0.25, coat=1.0),
        visor=C.material("visor", color=(0.02, 0.02, 0.03), roughness=0.05, metallic=0.6),
        susp=C.material("suspension", color=(0.05, 0.05, 0.06), roughness=0.4, metallic=0.5),
        light=C.material("rain_light", color=(0.3, 0.02, 0.02), roughness=0.3, emission=(1.0, 0.05, 0.03),
                         emission_strength=2.0),
    )
    root = bpy.data.objects.new("car", None)
    bpy.context.scene.collection.objects.link(root)
    parts = {k: C.MeshBuilder() for k in M}

    # ---- monocoque, nose and engine cover --------------------------------------------
    # (cx, y, cz, half-width, height above cz, depth below cz, roundness)
    chassis = [
        (0, -2.78, 0.245, 0.045, 0.035, 0.030, 2.2),
        (0, -2.55, 0.285, 0.085, 0.065, 0.055, 2.4),
        (0, -2.10, 0.360, 0.135, 0.105, 0.090, 2.6),
        (0, -1.55, 0.440, 0.185, 0.150, 0.130, 2.8),
        (0, -0.95, 0.480, 0.250, 0.200, 0.180, 3.0),
        (0, -0.45, 0.470, 0.330, 0.215, 0.230, 3.2),
        (0, 0.05, 0.450, 0.370, 0.180, 0.250, 3.4),
        (0, 0.42, 0.520, 0.345, 0.430, 0.300, 3.0),
        (0, 0.80, 0.500, 0.300, 0.360, 0.280, 2.8),
        (0, 1.30, 0.440, 0.230, 0.250, 0.230, 2.6),
        (0, 1.85, 0.380, 0.140, 0.140, 0.170, 2.4),
        (0, 2.35, 0.330, 0.080, 0.080, 0.110, 2.2),
        (0, 2.55, 0.320, 0.050, 0.050, 0.070, 2.2),
    ]
    V, F, UV = body_loft(chassis, k=32, n_between=4)
    # colour: paint on top, carbon underneath; accent on the nose tip
    mats = []
    parts["paint"].add(V, F, UV)

    # cockpit opening (dark rim) and driver
    cock = [(0, -0.70, 0.690, 0.18, 0.012, 0.012, 2.6), (0, -0.40, 0.700, 0.255, 0.014, 0.014, 3.0),
            (0, -0.05, 0.660, 0.255, 0.014, 0.014, 3.0), (0, 0.22, 0.700, 0.20, 0.012, 0.012, 2.6)]
    V, F, UV = body_loft(cock, k=24, n_between=3)
    parts["dark"].add(V, F, UV)
    v, f = icosphere_like(0.0, -0.18, 0.80, 0.135, 0.15, 0.135)
    vis = (v[:, 1] < -0.24) & (v[:, 2] > 0.77) & (v[:, 2] < 0.86)
    parts["helmet"].add(v, [ff for ff in f if not all(vis[list(ff)])], np.zeros((len(v), 2)))
    parts["visor"].add(v * np.array([1.0, 1.003, 1.0]) + np.array([0, -0.002, 0]),
                       [ff for ff in f if all(vis[list(ff)])], np.zeros((len(v), 2)))

    # airbox inlet and roll-hoop T-cam
    V, F, UV = body_loft([(0, 0.30, 0.92, 0.075, 0.06, 0.06, 2.4), (0, 0.34, 0.92, 0.07, 0.055, 0.055, 2.4)],
                         k=20, n_between=1)
    parts["dark"].add(V, F, UV)
    v, f, uv = C.box(0, 0.47, 0.955, 0.16, 0.06, 0.05)
    parts["accent"].add(v, f, uv)

    # nose tip accent sleeve
    V, F, UV = body_loft(chassis[:3], k=32, n_between=3)
    V = V * np.array([1.015, 1.0, 1.0]) + np.array([0, 0, 0.001])
    parts["accent"].add(V, F, UV)

    # ---- sidepods ----------------------------------------------------------------------
    pod = [
        (0.50, -0.42, 0.42, 0.012, 0.012, 0.012, 2.0),
        (0.50, -0.40, 0.42, 0.170, 0.150, 0.130, 3.6),
        (0.52, -0.10, 0.41, 0.235, 0.165, 0.160, 3.4),
        (0.50, 0.40, 0.37, 0.225, 0.150, 0.170, 3.0),
        (0.43, 0.95, 0.30, 0.170, 0.100, 0.140, 2.6),
        (0.32, 1.45, 0.23, 0.100, 0.060, 0.090, 2.4),
        (0.22, 1.85, 0.18, 0.040, 0.030, 0.040, 2.2),
    ]
    V, F, UV = body_loft(pod, k=28, n_between=3, cap_start=False)
    parts["paint"].add(V, F, UV)
    parts["paint"].add(*mirror(V, F, UV))
    inlet = [(0.50, -0.43, 0.43, 0.150, 0.120, 0.105, 3.6), (0.50, -0.38, 0.43, 0.150, 0.120, 0.105, 3.6)]
    V, F, UV = body_loft(inlet, k=24, n_between=1)
    parts["dark"].add(V, F, UV)
    parts["dark"].add(*mirror(V, F, UV))
    # accent stripe along the sidepod shoulder
    stripe = [(s[0] + 0.004, s[1], s[2] + 0.004, s[3] * 0.9, s[4], s[5] * 0.2, s[6]) for s in pod[1:5]]
    V, F, UV = body_loft(stripe, k=28, n_between=3)
    keep = V[:, 2] > np.interp(V[:, 1], [p[1] for p in stripe], [p[2] + p[4] * 0.55 for p in stripe])
    Fs = [f for f in F if all(keep[list(f)])]
    parts["white"].add(V * np.array([1, 1, 1.0]) + np.array([0, 0, 0.003]), Fs, UV)
    parts["white"].add(*mirror(V + np.array([0, 0, 0.003]), Fs, UV))

    # ---- floor, edges and diffuser -----------------------------------------------------
    floor_outline = [(-0.30, -1.15), (-0.62, -0.75), (-0.80, -0.35), (-0.82, 1.40), (-0.70, 1.80), (-0.52, 2.10),
                     (0.52, 2.10), (0.70, 1.80), (0.82, 1.40), (0.80, -0.35), (0.62, -0.75), (0.30, -1.15)]
    o = np.array(floor_outline)
    k = len(o)
    Vf = np.vstack([np.c_[o, np.full(k, 0.035)], np.c_[o, np.full(k, 0.065)]])
    Ff = [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)]
    parts["carbon"].add(Vf, Ff, np.zeros((len(Vf), 2)))
    # floor edge wings / fences
    for x in (0.80, -0.80):
        V, F, UV = plate(outline_yz=[(-0.35, 0.065), (1.3, 0.065), (1.3, 0.13), (-0.2, 0.10)], x0=x, thickness=0.012)
        parts["carbon"].add(V, F, UV)
    # diffuser ramp + strakes
    dif = np.array([[-0.52, 2.10, 0.065], [0.52, 2.10, 0.065], [0.50, 2.55, 0.32], [-0.50, 2.55, 0.32]])
    parts["carbon"].add(dif, [(0, 1, 2, 3)], np.zeros((4, 2)))
    for x in (-0.48, -0.26, 0.0, 0.26, 0.48):
        V, F, UV = plate(outline_yz=[(2.10, 0.04), (2.55, 0.29), (2.55, 0.34), (2.10, 0.08)], x0=x, thickness=0.012)
        parts["carbon"].add(V, F, UV)

    # ---- front wing ----------------------------------------------------------------------
    span = np.linspace(-0.98, 0.98, 33)
    def fw_main(x):
        ax = abs(x)
        return (x, -2.86 + 0.06 * (ax / 0.98) ** 2, 0.090 + 0.03 * (ax < 0.25), 0.34 - 0.05 * ax, 4.0)
    parts["carbon"].add(*wing_element([fw_main(x) for x in span], thick=0.10))
    for e, (dy, dz, ch, ang) in enumerate([(0.30, 0.055, 0.17, 14), (0.43, 0.120, 0.14, 24), (0.53, 0.190, 0.11, 34)]):
        st = []
        for x in span:
            ax = abs(x)
            rise = (max(ax - 0.25, 0) / 0.73) ** 1.6
            st.append((x, -2.86 + dy - 0.05 * rise, 0.09 + dz + 0.06 * rise * (e + 1) / 2 + (0.03 if ax < 0.25 else 0),
                       ch * (0.75 + 0.25 * (ax > 0.25)), ang + 8 * rise))
        mat = "carbon" if e < 2 else "accent"
        parts[mat].add(*wing_element(st, thick=0.09))
    for x in (0.985, -0.985):
        V, F, UV = plate(outline_yz=[(-2.88, 0.05), (-2.30, 0.05), (-2.30, 0.30), (-2.50, 0.36), (-2.80, 0.27)],
                         x0=x, thickness=0.014)
        parts["accent"].add(V, F, UV)
    # nose pillars to the wing
    for x in (0.10, -0.10):
        V, F, UV = plate(outline_yz=[(-2.70, 0.10), (-2.45, 0.10), (-2.40, 0.27), (-2.62, 0.25)], x0=x, thickness=0.012)
        parts["carbon"].add(V, F, UV)

    # ---- rear wing -----------------------------------------------------------------------
    rspan = np.linspace(-0.50, 0.50, 25)
    def rw(x, base_z, y0, ch, ang):
        ax = abs(x) / 0.5
        return (x, y0 + 0.02 * ax, base_z - 0.10 * ax ** 6, ch, ang + 6 * ax ** 4)
    parts["carbon"].add(*wing_element([rw(x, 0.80, 2.48, 0.32, 8) for x in rspan], thick=0.11))
    parts["paint"].add(*wing_element([rw(x, 0.90, 2.70, 0.17, 30) for x in rspan], thick=0.09))
    # beam wing
    parts["carbon"].add(*wing_element([(x, 2.50, 0.30, 0.16, 10) for x in np.linspace(-0.45, 0.45, 9)], thick=0.12))
    for x in (0.505, -0.505):
        V, F, UV = plate(outline_yz=[(2.42, 0.36), (2.92, 0.40), (2.94, 0.96), (2.80, 1.02), (2.55, 0.96), (2.42, 0.70)],
                         x0=x, thickness=0.016)
        parts["paint"].add(V, F, UV)
    # swan-neck pylon and rain light
    V, F, UV = plate(outline_yz=[(2.30, 0.34), (2.45, 0.34), (2.66, 0.84), (2.56, 0.86)], x0=0, thickness=0.018)
    parts["carbon"].add(V, F, UV)
    v, f, uv = C.box(0, 2.60, 0.30, 0.10, 0.03, 0.05)
    parts["light"].add(v, f, uv)

    # ---- halo, mirrors -------------------------------------------------------------------
    hoop = []
    for a in np.linspace(math.radians(-150), math.radians(150), 25):
        hoop.append((0.25 * math.sin(a), -0.08 - 0.33 * math.cos(a), 0.955 - 0.03 * (1 + math.cos(a)) / 2))
    hoop = np.array(hoop)
    leg_a, leg_b = np.array([-0.26, 0.42, 0.66]), np.array([0.26, 0.42, 0.66])
    path = np.vstack([np.linspace(leg_a, hoop[0], 4)[:-1], hoop, np.linspace(hoop[-1], leg_b, 4)[1:]])
    parts["carbon"].add(*tube(path, 0.03, k=10))
    front = np.array([[0, -0.84, 0.66], [0, -0.70, 0.80], [0, -0.52, 0.90], [0, -0.42, 0.925]])
    parts["carbon"].add(*tube(front, 0.028, k=10))
    for x in (0.47, -0.47):
        v, f = icosphere_like(x, -0.42, 0.80, 0.085, 0.035, 0.045)
        parts["paint"].add(v, f, np.zeros((len(v), 2)))
        parts["carbon"].add(*tube([[x * 0.62, -0.38, 0.66], [x * 0.9, -0.41, 0.77], [x, -0.42, 0.80]], 0.012, k=6))

    # ---- suspension (static) ---------------------------------------------------------------
    for sx in (1, -1):
        hub = np.array([sx * (TRACK_F - 0.14), FRONT_AXLE, WHEEL_R])
        for (cz, hz) in ((0.43, 0.10), (0.30, -0.14)):
            for dy in (-0.25, 0.25):
                parts["susp"].add(*tube([[sx * 0.18, FRONT_AXLE + dy, cz], hub + np.array([0, 0, hz])], 0.016, k=6))
        parts["susp"].add(*tube([[sx * 0.15, FRONT_AXLE + 0.05, 0.58], hub + np.array([0, 0.03, -0.10])], 0.014, k=6))
        hub = np.array([sx * (TRACK_R - 0.18), REAR_AXLE, WHEEL_R])
        for (cz, hz) in ((0.42, 0.12), (0.24, -0.12)):
            for dy in (-0.25, 0.22):
                parts["susp"].add(*tube([[sx * 0.10, REAR_AXLE + dy, cz], hub + np.array([0, 0, hz])], 0.016, k=6))
        # brake ducts
        v, f, uv = C.box(sx * (TRACK_F - 0.18), FRONT_AXLE, 0.22, 0.10, 0.30, 0.30)
        parts["carbon"].add(v, f, uv)
        v, f, uv = C.box(sx * (TRACK_R - 0.25), REAR_AXLE, 0.20, 0.10, 0.32, 0.34)
        parts["carbon"].add(v, f, uv)

    for name, mb in parts.items():
        ob = mb.build("body_" + name, M[name], smooth=True)
        if ob:
            ob.parent = root

    # ---- wheels ------------------------------------------------------------------------------
    for label, x, y, width in (("FL", TRACK_F, FRONT_AXLE, 0.305), ("FR", -TRACK_F, FRONT_AXLE, 0.305),
                               ("RL", TRACK_R, REAR_AXLE, 0.405), ("RR", -TRACK_R, REAR_AXLE, 0.405)):
        wheel(label, x, y, width, M, root)

    C.export_glb(os.path.join(C.ASSETS, "models", "car.glb"))


def icosphere_like(cx, cy, cz, rx, ry, rz, lat=12, lon=20):
    v = []
    for i in range(lat + 1):
        th = math.pi * i / lat
        for j in range(lon):
            ph = 2 * math.pi * j / lon
            v.append((cx + rx * math.sin(th) * math.cos(ph), cy + ry * math.sin(th) * math.sin(ph), cz + rz * math.cos(th)))
    f = []
    for i in range(lat):
        for j in range(lon):
            a = i * lon + j
            b = i * lon + (j + 1) % lon
            f.append((a, b, b + lon, a + lon))
    return np.array(v), f


def wheel(label, x, y, width, M, root):
    """Tyre with sidewall marking ring, wheel cover and rim, revolved around X."""
    R, r_rim = WHEEL_R, 0.235
    hw = width / 2
    seg = 40
    side = 1 if x > 0 else -1
    # tyre cross-section (radial r, axial a), outer side positive a
    prof = [(r_rim, -hw + 0.02), (r_rim + 0.03, -hw), (R - 0.045, -hw - 0.006), (R - 0.012, -hw + 0.01),
            (R, -hw + 0.045), (R, hw - 0.045), (R - 0.012, hw - 0.01), (R - 0.045, hw + 0.006),
            (r_rim + 0.03, hw), (r_rim, hw - 0.02)]
    tyre = revolve(prof, seg, closed=False)
    ob_parts = C.MeshBuilder()
    ob_parts.add(*tyre, mat_index=0)
    # marking rings on both sidewalls
    for sgn in (1, -1):
        rp = [(R - 0.07, sgn * (hw + 0.004)), (R - 0.055, sgn * (hw + 0.005))]
        ob_parts.add(*revolve(rp, seg, closed=False), mat_index=1)
    # rim + wheel cover discs (flat, slightly recessed)
    for sgn in (1, -1):
        disc = [(0.0, sgn * (hw - 0.03)), (r_rim - 0.005, sgn * (hw - 0.025)), (r_rim + 0.004, sgn * (hw - 0.012))]
        ob_parts.add(*revolve(disc, seg, closed=False), mat_index=2)
    # hub nut
    nut = [(0.0, side * (hw + 0.0) * 0 + hw - 0.01), (0.045, hw - 0.015), (0.05, hw - 0.04)]
    ob_parts.add(*revolve(nut, 12, closed=False), mat_index=3)
    ob = ob_parts.build("wheel_" + label, materials=[M["tyre"], M["ring"], M["rim"], M["accent"]], smooth=True)
    # outer face of the wheel points away from the car
    if side < 0:
        me = ob.data
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        co[:, 0] *= -1
        me.vertices.foreach_set("co", co.ravel())
        me.flip_normals()
        me.update()
    ob.location = (x, y, WHEEL_R)
    ob.parent = root


def revolve(profile, seg, closed=False):
    """Revolve (r, a) profile points around the X axis; a maps to X."""
    prof = np.asarray(profile, float)
    k = len(prof)
    V = []
    for j in range(seg):
        t = 2 * math.pi * j / seg
        for (r, a) in prof:
            V.append((a, r * math.cos(t), r * math.sin(t)))
    F = []
    for j in range(seg):
        j2 = (j + 1) % seg
        for i in range(k - 1):
            F.append((j * k + i, j * k + i + 1, j2 * k + i + 1, j2 * k + i))
    UV = np.zeros((len(V), 2))
    return np.array(V), F, UV


if __name__ == "__main__":
    build()
