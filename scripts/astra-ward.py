"""ASTRA ward. Render with Blender --background --factory-startup --python
scripts/astra-ward.py. Encode the numbered frames at 24 fps with ffmpeg.
"""
import bpy, os, math
from pathlib import Path
from math import pi, sin, cos
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene
S.render.engine='CYCLES'
S.cycles.samples=5
S.cycles.max_bounces=2
S.cycles.use_denoising=True
S.render.use_persistent_data=True
S.render.film_transparent=True
S.render.resolution_x=S.render.resolution_y=512
S.render.resolution_percentage=100
S.render.image_settings.file_format='PNG'
S.render.image_settings.color_mode='RGB'
S.world=bpy.data.worlds.new('Night')
S.world.color=(0,0,0)
S.view_settings.view_transform='AgX'
out=Path(os.environ['TEMP'])/'astra-warden27'
out.mkdir(exist_ok=True)

def mat(name,rgb,metal=.82,rough=.27,glow=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    for key,value in [('Base Color',(*rgb,1)),('Metallic',metal),('Roughness',rough),('Emission Color',(*rgb,1)),('Emission Strength',glow)]:
        shader.inputs[key].default_value=value
    return m
steel=mat('Cold iron',(.33,.43,.47))
gold=mat('Antique brass',(.81,.47,.16))
black=mat('Patina',(.017,.052,.045),.68,.4)
enamel=mat('Enamel',(.012,.21,.115),.63,.22)
green=mat('Jade',(.028,.96,.46),.14,.17,3.8)
def pivot(name):
    ob=bpy.data.objects.new(name,None)
    S.collection.objects.link(ob)
    return ob
core=pivot('Citadel')
rim=pivot('Astrolabe')
def finish(m,bevel=.018,parent=core):
    ob=bpy.context.object
    ob.parent=parent
    ob.data.materials.append(m)
    if bevel:
        mod=ob.modifiers.new('Chamfer','BEVEL')
        mod.width=bevel
        mod.segments=3
        ob.modifiers.new('Normals','WEIGHTED_NORMAL')
    return ob
def plate(points,z,depth,m,bevel=.022,parent=core):
    n=len(points)
    v=[(x,y,k) for k in (z-depth,z) for x,y in points]
    faces=[list(reversed(range(n))),list(range(n,2*n))]
    faces.extend((i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n))
    mesh=bpy.data.meshes.new(m.name)
    mesh.from_pydata(v,[],faces)
    obj=bpy.data.objects.new(m.name,mesh)
    S.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    return finish(m,bevel,parent)
def disk(r,z,m,depth=.08):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=r,depth=depth,location=(0,0,z))
    finish(m,.016)
def ring(r,z,w,m,parent=core):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=w,major_segments=96,minor_segments=10,location=(0,0,z))
    finish(m,0,parent)
disk(1.25,0,black,.23)
disk(1.14,.12,enamel)
disk(1.065,.16,black)
for r,z,w,m in [(1.24,.105,.044,steel),(1.19,.12,.012,gold),(1.12,.175,.011,green),(1.05,.21,.024,gold)]:
    ring(r,z,w,m)
for r,w,m in [(1.46,.022,gold),(1.57,.014,steel),(1.33,.016,steel)]:
    ring(r,-.03,w,m,rim)
for i in range(48):
    a=i*pi/24
    k=i%6==0
    length=1.8 if k else 1.54 if i%2==0 else 1.44
    width=.076 if k else .023
    ob=plate([(0,1.25),(width,1.4),(0,length),(-width,1.4)],.08,.14,gold if k else steel,.007,rim)
    ob.rotation_euler.z=a
    if k:
        ob=plate([(0,1.36),(.03,1.45),(0,1.62),(-.03,1.45)],.091,.025,green,.003,rim)
        ob.rotation_euler.z=a
# Forged split A, recessed ribs, central blade and rising spires
for sign in [-1,1]:
    def side(points,z,d,m,bevel=.022):
        p=[(sign*x,y) for x,y in points]
        if sign==-1:p.reverse()
        plate(p,z,d,m,bevel)
    for j in range(3):
        x=.43+.18*j
        side([(x-.067,.04),(x+.067,-.33),(x+.08,.5-j*.11),(x,1.14-j*.17),(x-.067,.5-j*.11)],.26,.12,steel,.012)
        side([(x-.015,.22),(x+.015,.14),(x,.84-j*.15)],.275,.02,green,.004)
    side([(.015,1.34),(.94,-.83),(.49,-.65),(.015,.55)],.41,.19,steel,.036)
    side([(.04,1.09),(.79,-.68),(.67,-.62),(.04,.88)],.424,.035,gold,.011)
    side([(.035,-1.3),(.54,-.56),(.89,-.91),(.52,-.76)],.3,.09,gold,.013)
plate([(-.54,-.37),(.42,-.37),(.58,-.15),(-.47,-.15)],.49,.1,gold,.025)
plate([(0,-.99),(.13,-.19),(0,.37),(-.13,-.19)],.52,.1,green,.018)
def light(loc,col,w,size):
    bpy.ops.object.light_add(type='AREA',location=loc)
    o=bpy.context.object
    o.data.energy=w
    o.data.color=col
    o.data.shape='DISK'
    o.data.size=size
    o.rotation_euler=(-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    return o
light((-3,4,5),(.82,1,.96),490,4)
light((2,-3,1),(.09,1,.53),390,2)
key=light((3,2,4),(1,.73,.42),280,2)
bpy.ops.object.camera_add(location=(0,0,8.4))
S.camera=bpy.context.object
S.camera.data.lens=55
S.frame_start=1
S.frame_end=48
for i in range(48):
    a=i*2*pi/48
    core.rotation_euler=(.16*cos(a),.43*sin(a),.04*sin(a))
    rim.rotation_euler=(-.36*cos(a),-.54*sin(a),a/4)
    key.location.x=3*cos(a)
    key.rotation_euler=(-key.location).to_track_quat('-Z','Y').to_euler()
    for o in [core,rim,key]:
        o.keyframe_insert(data_path='rotation_euler',frame=i+1)
    key.keyframe_insert(data_path='location',frame=i+1)
S.render.filepath=str(out/'seal-')
bpy.ops.render.render(animation=True)
