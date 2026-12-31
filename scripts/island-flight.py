"""Run with blender --background --factory-startup --python scripts/island-flight.py.
Bake the camera and its tracking point in Three.js coordinates, one row per frame.
"""
import bpy
import json
from pathlib import Path
from math import sin, cos, hypot

scene = bpy.context.scene
camera = bpy.data.objects.new("Descent", bpy.data.cameras.new("Flight lens"))
target = bpy.data.objects.new("Valley focus", None)
for obj in (camera, target):
    scene.collection.objects.link(obj)
scene.camera = camera
track = camera.constraints.new("TRACK_TO")
track.target = target
track.track_axis = "TRACK_NEGATIVE_Z"
track.up_axis = "UP_Y"
r = 7600 * hypot(1, 3.14)
# The target advances from the planetary core to the north valley.
shots = [
    (0, (0, r*sin(.54)-7600, r*cos(.54)), (0,-7600,0)),
    (14, (460, 6660, 17300), (0,-5450,0)),
    (30, (1290, 8060, 8850), (70,-870,-110)),
    (44, (960, 5940, 3020), (30,25,-85)),
    (56, (355, 3540, 1020), (15,35,-45)),
    (65, (150, 2290, 770), (0,60,-48)),
    (73, (-65, 1550, 815), (-40,88,-110)),
    (82, (-158, 990, 1000), (-22,113,-52)),
    (93, (-47, 570, 1090), (-6,116,-18)),
    (100, (0,437,1090), (0,108,0)),
]
for frame, eye, focus in shots:
    for obj, (x,y,z) in ((camera,eye), (target,focus)):
        obj.location = x,-z,y
        obj.keyframe_insert(data_path="location", frame=frame)
def read(obj):
    x,y,z = obj.matrix_world.translation
    return [round(v,3) for v in (x,z,-y)]
samples = []
for frame in range(101):
    scene.frame_set(frame)
    samples.append(read(camera)+read(target))
out = Path(__file__).resolve().parents[1]/"components/Island/descent.json"
out.write_text("[\n"+",\n".join(json.dumps(row) for row in samples)+"\n]\n",encoding="utf8")
print("Flight samples",len(samples),samples[0],samples[-1])
