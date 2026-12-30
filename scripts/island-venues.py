"""Blender 5.2 --background --factory-startup --python scripts/island-venues.py
Build the additive venue layer in the coordinate system of ASTRA FEST.
"""
import bpy
import math
from pathlib import Path
from math import sin, cos, pi, tau
from mathutils import Vector, Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
output = Path(__file__).resolve().parents[1] / "public/gate/venues.glb"
iron, stone, brass, energy, amber = range(5)
materials = []
for name, rgb, metal, emit in [
    ("Iron", (.027,.049,.055), .6,0), ("Slate", (.13,.17,.18), .35,0),
    ("Brass", (.68,.37,.11), .78,0), ("Flux", (.06,1,.52), .2,1.5),
    ("Lantern", (1,.48,.08), .15,1.7)
]:
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value=(*rgb,1)
    bs.inputs["Metallic"].default_value=metal
    bs.inputs["Roughness"].default_value=.37
    if emit:
        bs.inputs["Emission Color"].default_value=(*rgb,1)
        bs.inputs["Emission Strength"].default_value=emit
    materials.append(m)

def solid(v,f,m):
    start=len(verts)
    verts.extend(v)
    faces.extend(tuple(start+i for i in face) for face in f)
    colors.extend([m]*len(f))

def shaft(a,b,r,s,m,n=8):
    a,b=Vector(a),Vector(b)
    q=(b-a).to_track_quat('Z','Y')
    ring=[q @ Vector((cos(tau*i/n),sin(tau*i/n),0)) for i in range(n)]
    solid([a+r*v for v in ring]+[b+max(.035,s)*v for v in ring],
          [tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],m)

def cyl(x,y,z,r,h,m,n=12,top=None):
    shaft((x,y,z),(x,y,z+h),r,r if top is None else top,m,n)

def box(x,y,z,w,d,h,m,angle=0):
    rot=Matrix.Rotation(angle,3,'Z')
    solid([Vector((x,y,z))+rot@Vector((u*w/2,v*d/2,k*h)) for k in [0,1] for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]],
          [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],m)

def arc(x,y,z,r,width,m,turn=0,span=tau,n=32):
    def p(i):
        t=span*i/n
        return (x+r*cos(t)*cos(turn),y+r*cos(t)*sin(turn),z+r*sin(t))
    for i in range(n):
        shaft(p(i),p(i+1),width,width,m,6)

def spire(x,y,h,r=2,light=amber):
    cyl(x,y,0,r*1.48,h,stone,8,r)
    for z in (1,h*.62,h-1):
        cyl(x,y,z,r*1.55,.65,brass,8)
    cyl(x,y,h,r*1.4,h*.48,iron,8,0)
    for i in range(4):
        t=i*pi/2
        cyl(x+r*1.11*cos(t),y+r*1.11*sin(t),h*.65,.22,h*.28,light,5)

def steps(radius):
    cyl(0,0,-19,radius*.88,18,iron,16,radius)
    for i in range(5):
        cyl(0,0,-1+i*.53,radius-i*.77,.53,[stone,brass,iron,stone,iron][i],32)
    for i in range(16):
        t=tau*i/16
        box((radius-5)*cos(t),(radius-5)*sin(t),1.65,2.7,.28,.12,brass,t)

def hall(w,h,levels,light=amber):
    for i in range(levels):
        radius=w-i*2.1
        z=1+i*h
        cyl(0,3,z,radius,h,stone,12)
        cyl(0,3,z+h-1,radius+1,1.5,iron,12)
        cyl(0,3,z+h,radius+1.2,.3,brass,12)
        for j in range(12):
            t=tau*(j+.5)/12
            box(radius*.966*cos(t),3+radius*.966*sin(t),z+1,.38,1,h-2.6,light,t)
            t=tau*j/12
            cyl(radius*cos(t),3+radius*sin(t),z,.65,h,iron,6)
    cyl(0,3,1+levels*h,radius+1,5,iron,12,radius*.48)

def crystal(x,y,z,r,m=energy):
    cyl(x,y,z-r*1.6,.05,r*1.6,m,5,r)
    cyl(x,y,z,r,r*1.6,m,5,0)

def finish(name):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    for m in materials:
        mesh.materials.append(m)
    for poly,idx in zip(mesh.polygons,colors):
        poly.material_index=idx
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    verts.clear()
    faces.clear()
    colors.clear()

verts,faces,colors=[],[],[]
steps(26)
for side in (-1,1):
    spire(17*side,0,33,3.8)
    spire(11*side,-6,18)
    shaft((side*16,0,29),(0,0,37),2,1,brass)
    box(side*10,0,1,3,4,19,stone)
arc(0,0,19,10,2.2,iron,span=pi)
arc(0,-2,19,10,.45,energy,span=pi)
crystal(0,-2,33,2)
finish("entrance")

# Compass court, beyond the gate
steps(23)
for i in range(8):
    a=i*tau/8
    spire(17*cos(a),17*sin(a),8 if i%2 else 13,1.1)
    shaft((0,0,4),(14*cos(a),14*sin(a),4),1.6,.05,brass,5)
arc(0,0,15,11,.95,brass)
arc(0,0,15,9,.25,energy)
shaft((-6,0,8),(6,0,22),2,.04,energy,4)
crystal(0,0,15,2,amber)
finish("scavenger-hunt")

steps(23)
for i in range(3):
    arc(0,0,16,12-i*2,.7,[brass,energy,brass][i],turn=(i-1)*.67,n=3)
crystal(0,0,16,3.6)
for side in (-1,1):
    spire(side*15,5,14)
finish("logo-design")

steps(24)
for j in range(13):
    t=pi*j/12
    x,y=16*cos(t),16*sin(t)
    h=12+10*sin(t)
    cyl(x,y,1,2,h,iron,6,.6)
    crystal(x,y,h+2,1.4,[energy,amber,brass][j%3])
# Faceted theatre mask with recessed eye slits
for side in (-1,1):
    for i in range(8):
        x=(i+.5)*1.12
        z=6+x*.72
        box(side*x,x*.35,z,1.16,3,23-z+x*.42,stone if i%2 else brass)
        if 1<i<7:
            box(side*x,x*.35-1.6,17+.28*x,1.24,.5,1.6,energy)
finish("face-painting")

steps(25)
hall(14,8,1)
for i in range(3):
    arc(0,2-i*2,21,10-i,1,[brass,iron,energy][i])
for i in range(8):
    t=tau*i/8
    shaft((8*cos(t),0,21+8*sin(t)),(3*cos(t+.6),0,21+3*sin(t+.6)),1.8,.7,stone)
finish("photography")

steps(24)
for x in (-12,12):
    for y in (-10,10):
        cyl(x,y,0,5,13,stone,8)
        cyl(x,y,12,5.8,2,iron,8)
        for j in range(8):
            t=j*tau/8
            box(x+4*cos(t),y+4*sin(t),14,2,2,2,brass,t)
    box(x,0,1,4,20,8,iron)
    shaft((x,10,13),(x*.65,-6,23),2,1,iron)
box(0,10,1,24,6,11,stone)
crystal(0,0,12,3,amber)
finish("mini-militia")

steps(24)
for i in range(4):
    arc(0,-10+6*i,15,13,1.7,iron,n=6)
    arc(0,-11+6*i,15,12,.38,energy,n=6)
for side in (-1,1):
    box(side*15,0,1,5,28,7,stone)
    box(side*15,0,8,5,28,.6,energy)
crystal(0,-7,15,4)
finish("e-sports")

steps(24)
hall(13,8,3,energy)
for side in (-1,1):
    for z in (9,19):
        shaft((side*6,-14,z),(side*13,-14,14),.88,.88,energy)
shaft((-2,-14,7),(2,-14,21),.7,.7,brass)
finish("coding-competition")

steps(25)
for side in (-1,1):
    for i in range(6):
        h=9+4*i
        box(side*11,i*5-14,1,5,4,h,iron)
        box(side*11,i*5-16,2,1,1,h-2,amber)
        box(side*11,i*5-14,h,6,4,1,brass)
box(0,0,1,9,40,1,brass)
arc(0,11,24,11,1.8,stone,span=pi)
finish("corporate-walk")

steps(43)
hall(23,11,4)
for i in range(9):
    t=pi*i/8
    spire(31*cos(t),28*sin(t),38+47*sin(t),4,energy)
for side in (-1,1):
    spire(side*18,-20,32,3.7)
    box(side*6,-20,1,3,4,21,brass)
arc(0,-20,22,6,1.6,brass,span=pi)
crystal(0,-20,31,3)
finish("best-manager")

steps(25)
for i in range(6):
    t=tau*i/6
    x,y=16*cos(t),16*sin(t)
    shaft((x,y,1),(x*.65,y*.65,27),4,.03,stone,5)
    shaft((x*.8,y*.8,1),(x*.65,y*.65,27),.6,.08,energy)
for i in range(4):
    cyl(0,0,2+i*2,13-i,1.4,brass,32)
crystal(0,0,17,4)
finish("shark-tank")

steps(23)
hall(10,7,1)
cyl(0,0,13,1,27,brass)
for i in range(4):
    cyl(0,0,14+i*5,8-i,1,iron,24)
for side in (-1,1):
    for j in range(3):
        for i in range(12):
            def antenna(k):
                t=(k-6)*.14
                return (side*(7+j*4)*cos(t),-6,29+(7+j*4)*sin(t))
            shaft(antenna(i),antenna(i+1),.48,.48,energy)
finish("rj-hunt")

steps(25)
for x in (-9,9):
    arc(x,2,19,8,1.2,brass)
    cyl(x,2,0,1.4,19,iron)
    for i in range(6):
        t=tau*i/6
        shaft((x,2,19),(x+7*cos(t),2,19+7*sin(t)),.8,.8,stone)
box(0,-6,1,30,4,9,iron)
for i in range(15):
    for z in (2,8):
        box(i*2-14,-8,z,1,.2,1,amber)
finish("reel-making")

steps(26)
for x in range(-15,16,5):
    for y in (-10,10):
        cyl(x,y,1,1.5,16,stone)
        cyl(x,y,16,2,1.6,brass)
box(0,0,17,36,25,2,iron)
for i in range(8):
    box(0,0,19+i,36-i*4,25-i,1,brass if i==0 else stone)
crystal(0,-13,22,2)
finish("business-quiz")

steps(24)
for j in range(7):
    h=7+3*j
    x=j*4-12
    box(x,0,1,3.6,12,h,iron)
    box(x,-6,1,2,.4,h,brass)
    box(x,0,h+1,3.6,12,1,energy)
shaft((-16,-9,11),(15,-9,34),.6,.6,energy)
shaft((13,-9,32),(18,-9,36),2.2,.01,energy)
finish("marketing-game")

steps(24)
for i in range(10):
    t=pi*i/9
    x,y=16*cos(t),16*sin(t)
    shaft((x,y,0),(x-5,y,17+8*sin(t)),2,.1,brass)
    shaft((x-5,y,17+8*sin(t)),(x+3,y,28+8*sin(t)),1,.1,energy)
for i in range(4):
    cyl(0,0,2+i,13-i,1,iron if i%2 else brass,32)
finish("theme-dance")

steps(24)
for j in range(5):
    cyl(0,0,4+j*4,5+j*2,3.6,iron,4,7+j*2)
    cyl(0,0,7.6+j*4,7+j*2,.4,energy,4)
for s in [-1,1]:
    spire(s*17,0,17,2)
crystal(0,0,29,3,amber)
finish("reverse-marketing")

steps(23)
for j in range(8):
    t=tau*j/8
    arc(0,0,2,16,1,stone,turn=t,span=pi/2,n=12)
    crystal(16*cos(t),16*sin(t),11,2,amber)
cyl(0,0,0,3,24,brass,8,1)
crystal(0,0,25,5)
finish("best-social-worker")

steps(27)
for i in range(6):
    y=i*5-13
    for s in (-1,1):
        cyl(12*s,y,1,1.2,15,stone,6)
    arc(0,y,16,12,1,energy if i%2 else brass,span=pi,n=12)
box(0,0,1,13,45,1,stone)
for side in (-1,1):
    box(side*6,0,2,.45,45,.3,amber)
finish("fashion-show-group")

steps(24)
for side in (-1,1):
    for i in range(5):
        x=side*(5+i*3)
        shaft((x,5,1),(x*1.1,6,34-i*5),1.6,.1,brass)
arc(0,0,22,11,.7,energy)
arc(0,0,22,12,.5,brass)
crystal(0,0,22,3,amber)
box(0,-8,1,7,28,1,brass)
finish("fashion-show-single")

assert len(bpy.context.scene.objects)==20
bpy.ops.export_scene.gltf(filepath=str(output),export_format="GLB",export_cameras=False,export_lights=False)
