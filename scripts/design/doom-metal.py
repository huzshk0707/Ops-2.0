"""Run from repository root with blender -b -t 4 -P scripts/design/doom-metal.py.
Render the rail crest and timer bezel offline. No 3D runtime on the device.
"""
import bpy
import math
import os
from mathutils import Vector

scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 32
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.quality = 94
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world.color = (0.20, 0.23, 0.24)
bpy.ops.object.camera_add(location=(0, 0, 8))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 2.24

def light(x,y,z,size,power,tint):
    bpy.ops.object.light_add(type='AREA',location=(x,y,z))
    lamp=bpy.context.object
    lamp.rotation_euler=(-lamp.location).to_track_quat('-Z','Y').to_euler()
    lamp.data.shape='RECTANGLE'
    lamp.data.size=size
    lamp.data.size_y=0.7
    lamp.data.energy=power
    lamp.data.color=tint
light(-2,2,4,3,340,(0.92,1,1))
light(2,-2,1,4,140,(0.25,1,0.65))
light(2,1,2,2,230,(1,0.91,0.71))
light(-2,-2,0.5,2,180,(0.68,0.79,0.89))

def metal(name,rgb,rough=.24,metallic=.94,glow=0):
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    shader=mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Metallic'].default_value=metallic
    shader.inputs['Roughness'].default_value=rough
    shader.inputs['Emission Color'].default_value=(*rgb,1)
    shader.inputs['Emission Strength'].default_value=glow
    return mat
silver=metal('Sterling',(.62,.69,.67),.29)
black=metal('Gunmetal',(.055,.084,.079),.37)
gold=metal('Pale brass',(.57,.38,.15))
steel=metal('Oxidized silver',(.19,.25,.23))
green=metal('Emerald',(.005,.38,.14),.12,.6,.35)
glow=metal('Mint',(.042,.98,.49),.1,.5,1.1)

def shape(points,faces,mat,bevel=0):
    mesh=bpy.data.meshes.new('Cut')
    mesh.from_pydata(points,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(mat.name,mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel:
        edge=obj.modifiers.new('Machined edges','BEVEL')
        edge.width=bevel
        edge.segments=3
    return obj

def plate(verts,h,mat,b=.015):
    n=len(verts)
    points=[(x,y,z) for z in (h-.06,h) for x,y in verts]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces+=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return shape(points,faces,mat,b)

def diamond(w,h,z,m,b=.02):
    return plate([(0,h),(-w,0),(0,-h),(w,0)],z,m,b)
def draw(name,size):
    scene.render.resolution_x=scene.render.resolution_y=size
    scene.render.filepath=os.path.abspath('src/themes/doom/'+name+'.webp')
    bpy.ops.render.render(write_still=True)

# Symmetric swept silver wings framing a faceted emerald.
diamond(.78,1.06,.03,black)
diamond(.73,1.00,.08,silver,.029)
diamond(.59,.85,.105,black)
diamond(.48,.70,.15,gold,.025)
diamond(.415,.61,.16,steel)
for sign in (-1,1):
    for i in range(3):
        y=.73-i*.25
        xy=[(.40,y-.57),(.75-i*.06,y-.30),(1.05-i*.07,y),(.86-i*.06,y-.42),(.54,y-.69)]
        pts=[(x*sign,j) for x,j in xy]
        plate(pts[::-sign],.10-i*.025,silver if i!=1 else steel,.024)
    plate([(x*sign,y) for x,y in [(0,-1.09),(.12,-.66),(.49,-.37),(.32,-.82)]][::-sign],.195,silver,.022)
gem=[(0,.56, .18),(-.36,0,.18),(0,-.56,.18),(.36,0,.18),
     (0,.31,.33),(-.16,0,.33),(0,-.31,.33),(.16,0,.33)]
for j,m in enumerate([green,glow,green,green]):
    k=(j+1)%4
    shape(gem,[(j,k,k+4,j+4)],m)
shape(gem,[(4,5,6,7)],green)
draw('crest',320)

for obj in list(scene.objects):
    if obj.type=='MESH': bpy.data.objects.remove(obj,do_unlink=True)

def radial(r,a):
    return (r*math.cos(a),r*math.sin(a))
def arc(r,w,z,m,a=0,b=2*math.pi,bevel=.002):
    steps=max(2,round(180*(b-a)/math.pi))
    ang=[a+(b-a)*i/steps for i in range(steps+1)]
    return plate([radial(r,j) for j in ang]+[radial(r-w,j) for j in reversed(ang)],z,m,bevel)
arc(1.09,.19,0,black)
arc(1.087,.012,.038,steel)
arc(.927,.02,.032,silver)
arc(.905,.009,.017,green)
for i in range(12):
    a=math.pi*i/6
    arc(1.06,.074,.04,steel,a+.012,a+.51,.009)
    arc(1.03,.009,.044,black,a+.012,a+.51)
    arc(1.068,.02,.057,silver if i%3 else gold,a-.09,a+.09)
    for j in range(5):
        t=a+j*math.pi/30
        arc(.978,.025 if j else .044,.043,silver if j else glow,t-.006,t+.006)
    if not i%3:
        x,y=radial(1.026,a)
        d=diamond(.044,.044,.09,gold,.009)
        d.location=(x,y,0)
        d=diamond(.028,.028,.105,green,.005)
        d.location=(x,y,0)
draw('bezel',512)
