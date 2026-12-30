"""Blender bake of the supplied Battleworld plate boundaries and ridges.
The output follows Three SphereGeometry vertex order, including the seam.
Run blender --background --factory-startup --python scripts/planet_relief.py
"""
from math import pi, sin, cos
from pathlib import Path
import bpy
from mathutils import Vector, noise

gate = Path(__file__).resolve().parents[1] / "public/gate"
image = bpy.data.images.load(str(gate / "planet.png"))
image.scale(512, 512)
pixels = image.pixels[:]
noise.seed_set(27)
heights = bytearray()
for row in range(241):
    theta = pi * row / 240
    for column in range(385):
        phi = 2 * pi * column / 384
        direction = Vector((-sin(theta)*cos(phi), cos(theta), sin(theta)*sin(phi)))
        x, y, z = direction
        depth = y*sin(.54) + z*cos(.54)
        north = y*cos(.54) - z*sin(.54)
        factor = 3.14 / (3.296 - depth)
        u = round(511 * (.494 + x*factor*.407))
        v = round(511 * max(.105, .518 + north*factor*.46))
        offset = 4*(512*v + u)
        red, green, blue = pixels[offset:offset+3]
        luminance = .26*red+.63*green+.11*blue
        crust = min(1, max(0, (luminance-.013)*16))
        ridge = noise.ridged_multi_fractal(direction * 7, 1.0, 2.0, 6, 1.0, 2.0)
        height = 16 + crust * (106 + 48*ridge) + 22*ridge
        heights.append(min(255, round(height)))
(gate / "relief.bin").write_bytes(heights)
