"""Export the starter car for Roblox Studio's 3D Importer.

Usage: blender -b -P blender/export_roblox_car.py   |   python blender/export_roblox_car.py
Output: roblox/assets/ApexCar.fbx

Builds the same car as build_car.py, then reshapes it the way the Roblox game
expects (see roblox/src/shared/Build/CarModel.luau, CarModel.fromImported):

* one mesh per material, named after it (body_paint, body_accent, ...): the
  game colours parts by name, so the livery colours apply whatever the
  importer does with materials;
* each wheel is an empty named wheel_FL / wheel_FR / wheel_RL / wheel_RR at
  the hub, holding one mesh per material (wheel_FL_tyre, wheel_FL_rim, ...);
* no root object, and every mesh is checked against Roblox's triangle limit.

Orientation and scale are worked out in the game from the wheel positions, so
the importer's axis and unit settings do not matter.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import bmesh  # noqa: E402  (only importable once bpy is loaded)

import bl_common as C  # noqa: E402
import build_car  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "roblox", "assets", "ApexCar.fbx")
MAX_TRIS = 20000  # Roblox MeshPart limit

# material name -> short tag the game understands (CarModel.luau IMPORTED_COLOURS)
TAGS = {
    "car_paint": "paint", "car_accent": "accent", "car_white": "white", "car_carbon": "carbon",
    "car_dark": "dark", "tyre_rubber": "tyre", "tyre_mark": "mark", "rim": "rim",
    "helmet": "helmet", "visor": "visor", "suspension": "susp", "rain_light": "light",
}


def split_by_material(ob):
    """One new object per material slot used by ob; returns [(tag, object)]."""
    out = []
    for k, slot in enumerate(ob.material_slots):
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != k], context="FACES")
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
        if not bm.faces:
            bm.free()
            continue
        for f in bm.faces:
            f.material_index = 0
        me = bpy.data.meshes.new(ob.name + "_" + TAGS[slot.material.name])
        bm.to_mesh(me)
        bm.free()
        me.materials.append(slot.material)
        piece = bpy.data.objects.new(me.name, me)
        bpy.context.scene.collection.objects.link(piece)
        out.append((TAGS[slot.material.name], piece))
    return out


def triangles(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def main():
    # build the car without re-exporting the web prototype's glb
    exported = []
    C.export_glb = lambda path, **kw: exported.append(path)
    build_car.build()
    bpy.context.view_layer.update()  # evaluate matrix_world after parenting

    for ob in list(bpy.data.objects):
        if ob.type == "MESH" and ob.name.startswith("body_"):
            world = ob.matrix_world.copy()
            ob.parent = None
            ob.matrix_world = world
            tag = TAGS[ob.material_slots[0].material.name]
            ob.name = ob.data.name = "body_" + tag
    for label in ("FL", "FR", "RL", "RR"):
        wheel = bpy.data.objects["wheel_" + label]
        hub = wheel.matrix_world.copy()
        wheel.name = "wheel_" + label + "_src"
        group = bpy.data.objects.new("wheel_" + label, None)
        bpy.context.scene.collection.objects.link(group)
        group.matrix_world = hub
        for tag, piece in split_by_material(wheel):
            piece.name = piece.data.name = "wheel_%s_%s" % (label, tag)
            piece.parent = group
            piece.matrix_parent_inverse.identity()
        bpy.data.objects.remove(wheel)
    bpy.data.objects.remove(bpy.data.objects["car"])

    total = 0
    for ob in sorted(bpy.data.objects, key=lambda o: o.name):
        if ob.type != "MESH":
            continue
        n = triangles(ob)
        total += n
        if n > MAX_TRIS:
            raise SystemExit("%s has %d triangles, over the Roblox limit of %d" % (ob.name, n, MAX_TRIS))
        print("  %-18s %6d tris" % (ob.name, n))
    print("  %-18s %6d tris" % ("total", total))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.fbx(
        filepath=OUT, object_types={"EMPTY", "MESH"}, use_mesh_modifiers=True,
        mesh_smooth_type="FACE", add_leaf_bones=False, bake_anim=False,
        apply_scale_options="FBX_SCALE_UNITS", axis_forward="-Z", axis_up="Y",
    )
    print("exported", OUT, "%.1f KB" % (os.path.getsize(OUT) / 1024))


if __name__ == "__main__":
    main()
