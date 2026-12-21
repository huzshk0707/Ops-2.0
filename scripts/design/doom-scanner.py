"""Build the Scan instrument. From the repo root with Blender 4.3 and ImageMagick:
blender -b -t 4 -P scripts/design/doom-scanner.py
The strip holds 23 camera frames. The last is also the still for reduced motion.
"""
from math import cos, sin, pi, radians
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector

scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 36
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 5
scene.render.film_transparent = True
scene.render.resolution_percentage = 100
scene.render.resolution_x = 350
scene.render.resolution_y = 280
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world.color = (.063, .09, .087)
bpy.ops.object.camera_add(location=(0, -10, 1.8))
scene.camera = bpy.context.object
scene.camera.rotation_euler = Vector((0, 10, -1.8)).to_track_quat('-Z', 'Y').to_euler()
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 3.42


def lamp(spot, size, power, tint):
    bpy.ops.object.light_add(type='AREA', location=spot)
    light = bpy.context.object
    light.rotation_euler = (-light.location).to_track_quat('-Z', 'Y').to_euler()
    light.data.shape = 'RECTANGLE'
    light.data.size = size
    light.data.size_y = .7
    light.data.energy = power
    light.data.color = tint


lamp((-2, -2, 4), 3, 410, (.86, 1, .98))
lamp((3, -2, 1), 3, 225, (.96, .97, .92))
lamp((0, 1.8, -1), 4, 280, (.2, 1, .61))
lamp((0, 2, 3), 3, 460, (.86, 1, 1))
lamp((-4, -1, -1), 3, 130, (.6, .8, 1))


def metal(name, rgb, metallic=.92, rough=.26, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Emission Color'].default_value = (*rgb, 1)
    shader.inputs['Emission Strength'].default_value = emission
    return mat


silver = metal('Sterling', (.65, .72, .71))
steel = metal('Blackened steel', (.052, .09, .097))
gold = metal('Brass', (.6, .42, .2))
light = metal('Jade light', (.02, 1, .47), .4, .18, 2.2)
emerald = metal('Deep emerald', (.002, .32, .13), .72, .09, .4)
jade = metal('Jade', (.002, .46, .18), .62, .11, .66)
dark = metal('Tourmaline', (.002, .12, .07), .8, .13, .18)


def mesh(name, points, faces, mat, parent, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(points, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    obj.parent = parent
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel:
        edge = obj.modifiers.new('Bevel', 'BEVEL')
        edge.width = bevel
        edge.segments = 2
        edge.limit_method = 'ANGLE'
        obj.modifiers.new('Normals', 'WEIGHTED_NORMAL')
    return obj


def band(parent, radius, width, height, mat, z=0, n=128, ticks=False):
    # Lathe a rectangular cross section. The dial graduations are individual inlays.
    points, faces = [], []
    for i in range(n):
        a = 2*pi*i/n
        for t in ([a, a + .023] if ticks else [a]):
            for r, d in [(radius, -height), (radius, height),
                         (radius-width, height), (radius-width, -height)]:
                points.append((r*cos(t), r*sin(t), z+d/2))
        start = (8 if ticks else 4)*i
        end = (start+4) % (4*n) if not ticks else start+4
        for k in range(4):
            j = (k+1) % 4
            faces.append((start+k, end+k, end+j, start+j))
    return mesh('Track', points, faces, mat, parent, min(.009, width/4, height/4))


def pivot(name):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    return obj


def gimbal(radius):
    ring = pivot('Gimbal')
    band(ring, radius, .085, .092, steel)
    band(ring, radius+.005, .020, .11, silver)
    band(ring, radius-.065, .023, .107, silver)
    band(ring, radius-.087, .009, .038, light)
    band(ring, radius+.008, .009, .016, gold)
    band(ring, radius-.021, .042, .098, silver, n=60, ticks=True)
    band(ring, radius+.015, .111, .13, gold, n=12, ticks=True)
    return ring


outer, inner, track = gimbal(1.21), gimbal(1.01), pivot('Equator')
band(track, 1.43, .04, .04, silver)
band(track, 1.38, .01, .012, light)
band(track, 1.47, .13, .025, silver, n=12, ticks=True)

# Cut a double-ended crystal. Offset the girdles for triangular facets.
points, faces = [], []
for z, radius, twist in [(-.78, .01, 0), (-.18, .45, .5), (.17, .45, 0), (.78, .01, .5)]:
    for i in range(8):
        a = pi*(i+twist)/4
        points.append((radius*cos(a), radius*sin(a), z))
for layer in range(3):
    for i in range(8):
        k = 8*layer+i
        j = 8*layer+(i+1) % 8
        faces.extend([(k, j, k+8), (j, j+8, k+8)] if layer != 1
                     else [(k, j, j+8), (k, j+8, k+8)])
gem = mesh('Crystal', points, faces, emerald, None, .004)
for material in (jade, dark, light):
    gem.data.materials.append(material)
for i, face in enumerate(gem.data.polygons):
    face.material_index = [0, 1, 2, 0, 0, 2, 1, 0, 1, 2, 0, 1][i % 12]

out = Path('src/themes/doom')
with TemporaryDirectory() as folder:
    frames = []
    for frame in range(23):
        t = frame/22
        angle = (1-t)**2 * (1 + .5*t)
        outer.rotation_euler = tuple(map(radians, (68-45*angle, 22+36*angle, -26-88*angle)))
        inner.rotation_euler = tuple(map(radians, (48+70*angle, -43+9*angle, 10+120*angle)))
        track.rotation_euler = tuple(map(radians, (6+26*angle, -13, 3+75*angle)))
        gem.rotation_euler.z = radians(11+98*angle)
        frames.append(str(Path(folder) / f'{frame}.png'))
        scene.render.filepath = frames[-1]
        bpy.ops.render.render(write_still=True)
    run(['convert', frames[-1], '-quality', '93', str(out / 'scanner.webp')], check=True)
    run(['convert', *frames, '+append', '-quality', '82', str(out / 'gimbal.webp')], check=True)
