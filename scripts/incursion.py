"""Render two rim-lit planetary layers for the progress-driven incursion."""
import bpy, os
from pathlib import Path
from mathutils import Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=6
scene.cycles.max_bounces=1
scene.cycles.use_denoising=True
scene.render.film_transparent=True
scene.render.resolution_x=scene.render.resolution_y=1024
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='WEBP'
scene.render.image_settings.color_mode='RGBA'
scene.render.image_settings.quality=91
scene.view_settings.view_transform='AgX'
scene.world=bpy.data.worlds.new('Space')
scene.world.color=(.005,.01,.016)
bpy.ops.object.camera_add(location=(0,0,5))
scene.camera=bpy.context.object
scene.camera.data.type='ORTHO'
scene.camera.data.ortho_scale=2.01
bpy.ops.object.light_add(type='SUN',location=(5,2,-3))
sun=bpy.context.object
sun.data.energy=10
sun.data.angle=.1
bpy.ops.mesh.primitive_uv_sphere_add(segments=256,ring_count=128)
orb=bpy.context.object
bpy.ops.object.shade_smooth()
m=bpy.data.materials.new('Crust')
orb.data.materials.append(m)
m.use_nodes=True
nodes=m.node_tree.nodes
links=m.node_tree.links
shader=nodes.get('Principled BSDF')
shader.inputs['Roughness'].default_value=.54
def node(kind):
    return nodes.new('ShaderNode'+kind)
def noise(scale,detail):
    n=node('TexNoise')
    n.inputs['Scale'].default_value=scale
    n.inputs['Detail'].default_value=detail
    n.inputs['Roughness'].default_value=.66
    n.inputs['Distortion'].default_value=.23
    return n.outputs['Fac']
def ramp(src,colors):
    n=node('ValToRGB')
    links.new(src,n.inputs[0])
    points=n.color_ramp.elements
    points.remove(points[1])
    for i,(at,c) in enumerate(colors):
        p=points.new(at) if i else points[0]
        p.position=at
        p.color=(*c,1)
    return n.outputs[0]
def combine(a,b,mode):
    n=node('MixRGB')
    n.blend_type=mode
    n.inputs[0].default_value=1
    links.new(a,n.inputs[1])
    links.new(b,n.inputs[2])
    return n.outputs[0]
relief=noise(4,11)
fine=noise(55,7)
bump=node('Bump')
bump.inputs['Strength'].default_value=.58
bump.inputs['Distance'].default_value=.032
links.new(combine(fine,relief,'MULTIPLY'),bump.inputs['Height'])
links.new(bump.outputs[0],shader.inputs['Normal'])
edge=node('LayerWeight').outputs['Facing']
clouds=ramp(noise(9,10),[(.5,(0,0,0)),(.61,(.6,.64,.68))])
for i,name in enumerate(['verdant','ember']):
    sun.rotation_euler=Vector(((-1 if i==0 else 1)*6,-2,5)).to_track_quat('-Z','Y').to_euler()
    orb.rotation_euler.y=2*i
    tint=(.17,1,.67) if i==0 else (1,.54,.16)
    ground=ramp(relief,[(.42,(.009,.034,.06)),(.49,(.012,.15,.18)),(.50,(.23,.21,.11)),(.54,(.04,.14,.09)),(.64,(.64,.67,.68))] if i==0 else [(.35,(.19,.055,.014)),(.49,(.041,.02,.012)),(.58,(.28,.19,.099)),(.65,(.68,.6,.51))])
    albedo=combine(ground,clouds,'ADD') if i==0 else ground
    links.new(albedo,shader.inputs['Base Color'])
    limb=ramp(edge,[(.58,(0,0,0)),(.94,tuple(.32*x for x in tint)),(1,tuple(3*x for x in tint))])
    fissure=ramp(relief,[(.482,(0,0,0)),(.488,tint),(.493,(0,0,0))])
    dots=ramp(fine,[(.53,(0,0,0)),(.62,tint)])
    links.new(combine(limb,combine(fissure,dots,'MULTIPLY'),'ADD'),shader.inputs['Emission Color'])
    shader.inputs['Emission Strength'].default_value=1.4
    scene.render.filepath=str(Path(__file__).resolve().parents[1]/'public'/'gate'/(name+'.webp'))
    bpy.ops.render.render(write_still=True)
