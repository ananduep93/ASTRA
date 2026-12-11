"""
Bakes the ASTRA emblem into a small 3D model for the iris-portal intro.

Run (Blender 4.2+ / 5.x, no window):
  blender -b --python scripts/blender/build-emblem-3d.py -- <in.svg> <out.glb>

Steps: import the SVG curves, give them depth and a small bevel, turn them into
ONE mesh, centre it, scale it to 2 units wide (the same width the page uses),
flat-shade it, export a binary glTF (.glb). The emblem's face is the XY plane
(x right, y up) and its front faces +Z, so it looks at a three.js camera as is.
"""
import sys
import bpy
import bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst = argv[0], argv[1]

# --- empty scene ---------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)

# --- import the SVG (curves) --------------------------------------------
bpy.ops.import_curve.svg(filepath=src)
curves = [o for o in bpy.context.scene.objects if o.type == "CURVE"]
assert curves, "SVG import produced no curves"

# --- depth + bevel on every curve, low resolution (small file) -----------
for c in curves:
    d = c.data
    d.dimensions = "2D"
    d.fill_mode = "BOTH"
    d.resolution_u = 3          # segments per curve span: low = small file
    d.extrude = 0.5             # in SVG units here, normalised below
    d.bevel_depth = 0.0
    d.use_fill_caps = True

# --- one mesh -------------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
meshes = []
for c in curves:
    bpy.context.view_layer.objects.active = c
    c.select_set(True)
    bpy.ops.object.convert(target="MESH")
    meshes.append(bpy.context.view_layer.objects.active)
    c.select_set(False)

for m in meshes:
    m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
obj.name = "astra_emblem"

# Apply transforms so the vertices hold the real shape.
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# --- centre, flip y if the importer left the SVG upside down, scale ------
bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
mn = Vector((min(v.x for v in bb), min(v.y for v in bb), min(v.z for v in bb)))
mx = Vector((max(v.x for v in bb), max(v.y for v in bb), max(v.z for v in bb)))
size = mx - mn
centre = (mn + mx) / 2
s = 2.0 / size.x   # 2 units wide
depth = 0.10       # thickness (units) after scaling; the emblem is 2 wide
me = obj.data
me.transform(__import__("mathutils").Matrix.Translation(-centre))
me.transform(__import__("mathutils").Matrix.Scale(s, 4))
# Make the thickness exactly `depth` and centre it on z = 0.
zs = [v.co.z for v in me.vertices]
zmin, zmax = min(zs), max(zs)
zc, zr = (zmin + zmax) / 2, max(zmax - zmin, 1e-6)
for v in me.vertices:
    v.co.z = (v.co.z - zc) / zr * depth

# --- tidy the mesh: merge doubles, smooth, keep the file small -----------
bm = bmesh.new()
bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm.to_mesh(me)
bm.free()
for p in me.polygons:
    p.use_smooth = False   # flat shading reads as machined metal; the shader adds the glow

# Gentle bevel on the sharp outside edges (catches the rim light).
mod = obj.modifiers.new("bevel", "BEVEL")
mod.width = 0.004
mod.segments = 1
mod.limit_method = "ANGLE"
mod.angle_limit = 0.9
bpy.ops.object.modifier_apply(modifier="bevel")

# Triangulate: one predictable index buffer.
tri = obj.modifiers.new("tri", "TRIANGULATE")
bpy.ops.object.modifier_apply(modifier="tri")

print("EMBLEM verts", len(me.vertices), "tris", len(me.polygons))
print("EMBLEM size", tuple(round(x, 3) for x in obj.dimensions))

# --- export ---------------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=False,   # keep Blender's XY plane as the emblem's face: x right, y up, front toward +z (three.js camera)
    export_materials="NONE",
    export_normals=True,
    export_texcoords=False,
    export_cameras=False,
    export_lights=False,
)
print("EMBLEM written", dst)
