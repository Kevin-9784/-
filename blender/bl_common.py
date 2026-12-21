"""Shared Blender helpers: scene reset, mesh construction from numpy arrays,
procedural textures and materials, glTF export.

Works both inside the Blender application (`blender -b -P script.py`) and
with the `bpy` Python module (`pip install bpy`).
"""
import math
import os
import sys

import bpy
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "web", "assets")


def script_args():
    """Arguments after `--` (Blender app) or after the script (bpy module)."""
    if "--" in sys.argv:
        return sys.argv[sys.argv.index("--") + 1:]
    return sys.argv[1:]


def reset():
    _IMAGES.clear()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.objects):
        for block in list(coll):
            coll.remove(block)


# --------------------------------------------------------------------------- meshes
def mesh_object(name, verts, faces, uvs=None, material=None, smooth=True, colors=None,
                parent=None, location=None, materials=None, face_mat=None):
    """Create an object from numpy vertex/face arrays.

    verts: (N,3) floats; faces: (M,k) ints or list of tuples; uvs: (N,2) per
    vertex; colors: (N,3|4) per-vertex sRGB colours.
    """
    me = bpy.data.meshes.new(name)
    verts = np.asarray(verts, dtype=np.float64)
    if isinstance(faces, np.ndarray):
        faces_l = faces.tolist()
    else:
        faces_l = [tuple(f) for f in faces]
    me.from_pydata(verts.tolist(), [], faces_l)
    if uvs is not None:
        uvs = np.asarray(uvs, dtype=np.float32)
        uv = me.uv_layers.new(name="UVMap")
        lv = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", lv)
        uv.data.foreach_set("uv", uvs[lv].ravel())
    if colors is not None:
        colors = np.asarray(colors, dtype=np.float32)
        if colors.shape[1] == 3:
            colors = np.c_[colors, np.ones(len(colors), np.float32)]
        attr = me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
        attr.data.foreach_set("color_srgb", colors.ravel())
    me.validate(clean_customdata=False)
    me.update()
    if smooth:
        me.shade_smooth()
    else:
        me.shade_flat()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if materials:
        for m in materials:
            me.materials.append(m)
        if face_mat is not None:
            me.polygons.foreach_set("material_index", np.asarray(face_mat, dtype=np.int32))
    elif material is not None:
        me.materials.append(material)
    if parent is not None:
        ob.parent = parent
    if location is not None:
        ob.location = location
    return ob


def strip_faces(rings, ring_size, closed_loop=False, closed_ring=False):
    """Quad faces connecting `rings` consecutive rings of `ring_size` verts."""
    faces = []
    nr = rings if not closed_loop else rings + 1
    cols = ring_size - 1 if not closed_ring else ring_size
    for r in range(nr - 1):
        a0 = (r % rings) * ring_size
        b0 = ((r + 1) % rings) * ring_size
        for c in range(cols):
            c1 = (c + 1) % ring_size
            faces.append((a0 + c, b0 + c, b0 + c1, a0 + c1))
    return faces


class MeshBuilder:
    """Accumulates geometry so many parts can share one object/material."""

    def __init__(self):
        self.v, self.f, self.uv, self.col, self.fm = [], [], [], [], []
        self.n = 0

    def add(self, verts, faces, uvs=None, colors=None, mat_index=0):
        verts = np.asarray(verts, dtype=np.float64)
        self.v.append(verts)
        self.f.extend([tuple(i + self.n for i in face) for face in faces])
        self.fm.extend([mat_index] * len(faces))
        self.uv.append(np.zeros((len(verts), 2)) if uvs is None else np.asarray(uvs))
        self.col.append(None if colors is None else np.asarray(colors))
        self.n += len(verts)

    def empty(self):
        return self.n == 0

    def build(self, name, material=None, smooth=True, use_colors=False, materials=None, **kw):
        if self.n == 0:
            return None
        verts = np.vstack(self.v)
        uvs = np.vstack(self.uv)
        colors = None
        if use_colors:
            colors = np.vstack([c if c is not None else np.ones((len(v), 3))
                                for c, v in zip(self.col, self.v)])
        return mesh_object(name, verts, self.f, uvs, material, smooth, colors,
                           materials=materials, face_mat=self.fm if materials else None, **kw)


def box(cx, cy, cz, sx, sy, sz, rot=0.0):
    """Axis box (size sx,sy,sz) centred at (cx,cy,cz-bottom), rotated about Z."""
    hx, hy = sx / 2, sy / 2
    pts = np.array([[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]])
    c, s = math.cos(rot), math.sin(rot)
    pts = pts @ np.array([[c, s], [-s, c]])
    v = []
    for z in (cz, cz + sz):
        for p in pts:
            v.append((cx + p[0], cy + p[1], z))
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    # simple planar UVs (world metres / 4)
    uv = [(x / 4 + y / 4, z / 4) for x, y, z in v]
    return np.array(v), f, np.array(uv)


def cylinder(cx, cy, z0, r, h, seg=12, r_top=None, cap=True):
    r_top = r if r_top is None else r_top
    v, uv = [], []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        v.append((cx + r * math.cos(a), cy + r * math.sin(a), z0))
        uv.append((k / seg, 0))
        v.append((cx + r_top * math.cos(a), cy + r_top * math.sin(a), z0 + h))
        uv.append((k / seg, 1))
    f = [(2 * k, 2 * k + 2, 2 * k + 3, 2 * k + 1) for k in range(seg)]
    if cap:
        top = [2 * k + 1 for k in range(seg)]
        f.append(tuple(top))
        bot = [2 * k for k in range(seg)][::-1]
        f.append(tuple(bot))
    return np.array(v), f, np.array(uv)


# --------------------------------------------------------------------------- textures
def _upsample_wrap(g, h, w):
    rh, rw = g.shape
    y = np.arange(h) * rh / h
    x = np.arange(w) * rw / w
    y0 = np.floor(y).astype(int)
    x0 = np.floor(x).astype(int)
    fy = y - y0
    fx = x - x0
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    y1 = (y0 + 1) % rh
    x1 = (x0 + 1) % rw
    a = g[y0][:, x0]
    b = g[y0][:, x1]
    c = g[y1][:, x0]
    d = g[y1][:, x1]
    fx = fx[None, :]
    fy = fy[:, None]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(h, w=None, octaves=6, base=4, persistence=0.5, seed=0):
    """Tileable fractal value noise in [0,1]."""
    w = w or h
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        rh, rw = base * 2 ** o, base * 2 ** o * w // h
        if rh > h:
            break
        out += amp * _upsample_wrap(rng.random((rh, max(rw, 1))), h, w)
        total += amp
        amp *= persistence
    return out / total


_IMAGES = {}


def image(name, rgb):
    """Create (once) an image from an (H,W,3) sRGB float array."""
    if name in _IMAGES:
        return _IMAGES[name]
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.concatenate([np.clip(rgb, 0, 1), np.ones((h, w, 1))], axis=2).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = "JPEG"
    img.pack()
    _IMAGES[name] = img
    return img


def tex_asphalt(size=512, seed=1, tone=0.25, tint=(1.0, 1.0, 1.02)):
    n1 = fbm(size, octaves=7, base=8, persistence=0.6, seed=seed)
    n2 = fbm(size, octaves=3, base=2, persistence=0.5, seed=seed + 7)
    grain = np.random.default_rng(seed + 3).random((size, size))
    v = tone + 0.06 * (n1 - 0.5) + 0.05 * (n2 - 0.5) + 0.05 * (grain - 0.5)
    speck = grain > 0.985
    v = np.where(speck, v + 0.12, v)
    return np.clip(np.stack([v * tint[0], v * tint[1], v * tint[2]], 2), 0, 1)


def tex_grass(size=512, seed=2, hue="lush", stripes=2):
    n1 = fbm(size, octaves=7, base=8, persistence=0.55, seed=seed)
    n2 = fbm(size, octaves=3, base=2, seed=seed + 1)
    grain = np.random.default_rng(seed + 9).random((size, size))
    if hue == "dry":
        base = np.array([0.42, 0.47, 0.22])
        alt = np.array([0.55, 0.52, 0.30])
    else:
        base = np.array([0.20, 0.42, 0.13])
        alt = np.array([0.30, 0.50, 0.16])
    m = np.clip(0.5 * n1 + 0.5 * n2, 0, 1)[..., None]
    col = base * (1 - m) + alt * m
    col = col * (0.88 + 0.24 * grain[..., None])
    if stripes:
        ys = (np.arange(size) * stripes // size) % 2
        col = col * np.where(ys[:, None, None] == 0, 0.92, 1.06)
    return np.clip(col, 0, 1)


def tex_gravel(size=512, seed=4):
    rng = np.random.default_rng(seed)
    n = fbm(size, octaves=7, base=16, persistence=0.7, seed=seed)
    grain = rng.random((size, size))
    base = np.array([0.72, 0.64, 0.50])
    col = base * (0.75 + 0.35 * n[..., None]) * (0.85 + 0.25 * grain[..., None])
    return np.clip(col, 0, 1)


def tex_stripes(colors, size=64, vertical=True):
    """Hard stripes of the given colours along V (rows)."""
    k = len(colors)
    img = np.zeros((size, 8, 3))
    for i in range(size):
        img[i, :] = colors[(i * k) // size]
    return img


def tex_concrete(size=256, seed=5, tone=0.72):
    n = fbm(size, octaves=6, base=4, persistence=0.6, seed=seed)
    grain = np.random.default_rng(seed).random((size, size))
    v = tone + 0.08 * (n - 0.5) + 0.04 * (grain - 0.5)
    return np.clip(np.stack([v, v, v * 0.98], 2), 0, 1)


def tex_crowd(w=512, h=256, seed=6, rows=16):
    """Seated spectators: colourful heads/shirts in rows on grey seats."""
    rng = np.random.default_rng(seed)
    img = np.ones((h, w, 3)) * np.array([0.35, 0.36, 0.40])
    palette = np.array([[0.85, 0.1, 0.1], [0.95, 0.95, 0.95], [0.1, 0.2, 0.6], [0.95, 0.75, 0.1],
                        [0.1, 0.5, 0.2], [0.9, 0.4, 0.1], [0.2, 0.2, 0.2], [0.6, 0.8, 0.9]])
    skin = np.array([[0.85, 0.65, 0.5], [0.6, 0.42, 0.3], [0.95, 0.78, 0.65]])
    rh = h // rows
    cw = 6
    for r in range(rows):
        for c in range(0, w, cw):
            if rng.random() < 0.12:
                continue
            col = palette[rng.integers(len(palette))]
            y0 = r * rh
            img[y0 + 1:y0 + rh - 3, c + 1:c + cw - 1] = col
            img[y0 + rh - 4:y0 + rh - 1, c + 2:c + cw - 2] = skin[rng.integers(3)]
    return img


def tex_windows(w=256, h=256, seed=7, frame=(0.75, 0.76, 0.78), glass=(0.18, 0.26, 0.34)):
    rng = np.random.default_rng(seed)
    img = np.ones((h, w, 3)) * np.array(frame)
    cell_w, cell_h = 16, 16
    for y in range(0, h, cell_h):
        for x in range(0, w, cell_w):
            g = np.array(glass) * (0.8 + 0.5 * rng.random())
            img[y + 3:y + cell_h - 3, x + 2:x + cell_w - 2] = g
    return img


def tex_garages(w=512, h=128, doors=4, color=(0.85, 0.86, 0.88)):
    img = np.ones((h, w, 3)) * np.array(color)
    dw = w // doors
    for d in range(doors):
        x0 = d * dw + 8
        img[8:h - 2, x0:x0 + dw - 16] = np.array([0.12, 0.13, 0.15])
        for y in range(12, h - 2, 8):
            img[y, x0:x0 + dw - 16] = np.array([0.22, 0.23, 0.26])
    img[:6] = np.array([0.15, 0.15, 0.18])
    return img


def tex_tyrewall(w=256, h=64):
    img = np.ones((h, w, 3)) * 0.07
    # belt with alternating colour panels
    for x in range(w):
        c = np.array([0.80, 0.08, 0.08]) if (x // 32) % 2 == 0 else np.array([0.92, 0.92, 0.92])
        img[14:50, x] = c
    return img


def tex_armco(w=64, h=64):
    y = np.arange(h)
    shade = 0.62 + 0.18 * np.cos(y / h * 2 * np.pi * 2)
    img = np.ones((h, w, 3)) * shade[:, None, None]
    img[:4] = 0.3
    img[-4:] = 0.3
    return img


# --------------------------------------------------------------------------- materials
def material(name, color=(0.8, 0.8, 0.8), roughness=0.6, metallic=0.0, image=None,
             emission=None, emission_strength=1.0, coat=0.0, alpha=None, use_vcol=False):
    mat = bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.get("Material Output") or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    lin = [srgb_to_linear(c) for c in color[:3]]
    bsdf.inputs["Base Color"].default_value = (*lin, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if image is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = image
        if use_vcol:
            vc = nt.nodes.new("ShaderNodeVertexColor")
            vc.layer_name = "Col"
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            nt.links.new(tex.outputs["Color"], mix.inputs[6])
            nt.links.new(vc.outputs["Color"], mix.inputs[7])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    elif use_vcol:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*[srgb_to_linear(c) for c in emission], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if coat:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.05
    if alpha is not None:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            mat.surface_render_method = "BLENDED"
        except Exception:
            pass
    return mat


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


# --------------------------------------------------------------------------- export
def export_glb(path, selection=None, draco=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    kw = dict(
        filepath=path, export_format="GLB", export_apply=True, export_yup=True,
        export_image_format="JPEG", export_jpeg_quality=82, export_cameras=False,
        export_lights=False, export_extras=False, export_vertex_color="ACTIVE",
    )
    if draco:
        # generous quantisation: circuits span kilometres but decals sit 1 cm
        # above the road surface
        kw.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7,
                  export_draco_position_quantization=20, export_draco_normal_quantization=10,
                  export_draco_texcoord_quantization=16, export_draco_color_quantization=8,
                  export_draco_generic_quantization=12)
    if selection is not None:
        bpy.ops.object.select_all(action="DESELECT")
        for ob in selection:
            ob.select_set(True)
        kw["use_selection"] = True
    bpy.ops.export_scene.gltf(**kw)
    print("exported", path, "%.1f KB" % (os.path.getsize(path) / 1024))
