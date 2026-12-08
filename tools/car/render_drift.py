# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
"""Render the car of Datalog's Drift scene: from a chase camera, every 2.5 degrees, its front wheels on their own.

    blender -b -P tools/car/render_drift.py -- <car.fbx> <out dir> [--test]

The model is not in this repo (its licence allows pictures of it, not passing the model on). tools/car/pack_drift.py
packs what this writes into renderer/prebuilt/garage_drift.bin, read by apps/p96_datalog/driftcar.js.

The car stands at the world's origin (the ground is z = 0, its middle over the origin) and turns; the camera and the
lights stay, and the lights are the same on both sides, so 0 to 180 degrees is enough: the other half is the mirror
image. Yaw 0 is seen from behind, a larger yaw turns the nose to the left. Per yaw:

    b_YYYY.png     the car without its front wheels, with its shadow on the ground (YYYY: tenths of a degree)
    m_YYYY.png     where the paint is (white)
    t_YYYY.png     only the light of the tail lamps      k_YYYY.png     only the light of the brake lamps
    w_YYYY_SS.png  only the front wheels, turned by STEERS[SS] degrees (+ left), where the body leaves them in sight
"""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

W, H = 840, 560                          # px; pack_drift.py cuts each frame to what it holds
ELEV, DIST, TARGET_Z = 21.0, 9.0, 0.62   # the camera: degrees up, metres from the target, the target's height
PXM = 112.0                              # px per metre at the target
STEP, STEERS = 2.5, list(range(-36, 37, 9))
PIVOT_Y = 0.13                           # the model's own y of its middle
LIFT = 0.44                              # the model's tyres stand at z = -0.44

argv = sys.argv[sys.argv.index('--') + 1:]
fbx, out, test = argv[0], argv[1], '--test' in argv
os.makedirs(out, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
try:
    bpy.ops.import_scene.fbx(filepath=fbx)
except Exception:
    bpy.ops.wm.fbx_import(filepath=fbx)
sc = bpy.context.scene
col = sc.collection

# ---------- the car under one turning point ----------
root = bpy.data.objects.new('root', None)
col.objects.link(root)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    mw = o.matrix_world.copy()
    for md in list(o.modifiers):
        o.modifiers.remove(md)
    o.parent = None
    o.matrix_world = Matrix.Translation((0, -PIVOT_Y, LIFT)) @ mw
bpy.context.view_layer.update()


def bounds(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return [min(p[i] for p in pts) for i in range(3)], [max(p[i] for p in pts) for i in range(3)]


front = {}
for o in meshes:
    if o.name.startswith('wheel_'):
        lo, hi = bounds(o)
        c = [(lo[i] + hi[i]) / 2 for i in range(3)]
        if c[1] > 0:
            front['l' if c[0] < 0 else 'r'] = (o, Vector(c))
wheels = [front['l'][0], front['r'][0]]
knuckle = {}
for s in front:
    o, c = front[s]
    e = bpy.data.objects.new('knuckle_' + s, None)
    col.objects.link(e)
    e.location = c
    e.parent = root
    knuckle[s] = e
bpy.context.view_layer.update()
for o in meshes:
    mw = o.matrix_world.copy()
    s = next((k for k in front if front[k][0] is o), None)
    o.parent = knuckle[s] if s else root
    o.matrix_parent_inverse = (knuckle[s] if s else root).matrix_world.inverted()
    o.matrix_world = mw


# ---------- materials ----------
def principled(m):
    m.use_nodes = True
    t = m.node_tree
    b = next((n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if b is None:
        t.nodes.clear()
        b = t.nodes.new('ShaderNodeBsdfPrincipled')
        o = t.nodes.new('ShaderNodeOutputMaterial')
        t.links.new(b.outputs[0], o.inputs[0])
    return t, b


def plain(m, rgb, metal=0.0, rough=0.4, alpha=1.0, coat=0.0):
    t, b = principled(m)
    for l in list(t.links):
        if l.to_node == b:
            t.links.remove(l)
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    b.inputs['Alpha'].default_value = alpha
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = 0.04


for m in bpy.data.materials:
    n = m.name
    if n == 'paint' or 'PRIMARY' in n:
        plain(m, (0.30, 0.30, 0.30), 0.55, 0.30, 1.0, 1.0)
    elif n.startswith('glass'):
        plain(m, (0.010, 0.012, 0.016), 0.0, 0.16, 0.9, 0.0)
        principled(m)[1].inputs['Specular IOR Level'].default_value = 0.22
    elif n.startswith('t_logo') or n == 't_bmlogo':
        plain(m, (0.03, 0.03, 0.035), 0.3, 0.3)          # no maker's mark
    elif n.startswith('tune_chrm'):
        plain(m, (0.05, 0.05, 0.055), 0.8, 0.2)
    elif n.startswith('black'):
        plain(m, (0.012, 0.012, 0.014), 0.0, 0.35)
    else:
        t, b = principled(m)
        for k in ('Alpha',):
            for l in list(t.links):
                if l.to_node == b and l.to_socket.name == k and n.startswith('t_whs'):
                    t.links.remove(l)
                    b.inputs[k].default_value = 1
# the lamps' covers are glass one sees through, the windows are dark
clear = bpy.data.materials.new('cover')
plain(clear, (0.5, 0.06, 0.06), 0.0, 0.05, 0.25)
lens = bpy.data.materials.new('lens')
plain(lens, (0.5, 0.55, 0.6), 0.0, 0.05, 0.18)
paint = bpy.data.materials['paint']
for o in meshes:
    if o.name.startswith(('taillight', 'headlight')):
        for i, s in enumerate(o.material_slots):
            if s.material and s.material.name.startswith('glass'):
                s.link = 'OBJECT'
                s.material = clear if o.name.startswith('tail') else lens
    if o.name == 'boot':
        # the type's letters in the body's colour: half of the pictures are mirrored, letters would read backwards
        for s in o.material_slots:
            if s.material and s.material.name.startswith(('tune_chrm', 'black')):
                s.link = 'OBJECT'
                s.material = paint

# ---------- the ground that only takes the shadow ----------
bpy.ops.mesh.primitive_plane_add(size=30)
floor = bpy.context.object
floor.is_shadow_catcher = True

# ---------- camera ----------
e = math.radians(ELEV)
cam = bpy.data.cameras.new('cam')
co = bpy.data.objects.new('cam', cam)
col.objects.link(co)
co.location = (0, -DIST * math.cos(e), TARGET_Z + DIST * math.sin(e))
co.rotation_euler = (math.pi / 2 - e, 0, 0)
cam.sensor_fit = 'HORIZONTAL'
cam.sensor_width = 36
cam.lens = 36 * PXM * DIST / W
sc.camera = co


# ---------- light: the same on both sides ----------
def area(loc, at, sx, sy, power, rgb=(1, 1, 1)):
    l = bpy.data.lights.new('a', 'AREA')
    l.shape = 'RECTANGLE'
    l.size, l.size_y, l.energy, l.color = sx, sy, power, rgb
    o = bpy.data.objects.new('a', l)
    col.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    o.visible_camera = False
    return o


lights = [area((0, 0.5, 6.0), (0, 0, 0), 3.2, 7.0, 190), area((0, -8, 3.4), (0, 0, 0.6), 7, 1.2, 70)]
for s in (-1, 1):
    lights.append(area((s * 6.5, -1.5, 2.4), (0, 0, 0.5), 7, 1.1, 85, (0.86, 0.93, 1)))
    lights.append(area((s * 4.5, 6.5, 2.2), (0, 0, 0.7), 3, 1.2, 190, (0.8, 0.9, 1)))
world = bpy.data.worlds.new('w')
sc.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs[0].default_value = (0.55, 0.68, 0.9, 1)
bg.inputs[1].default_value = 0.16

# ---------- render settings ----------
sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        pr.compute_device_type = kind
        pr.get_devices()
        if any(d.type == kind for d in pr.devices):
            for d in pr.devices:
                d.use = d.type == kind
            sc.cycles.device = 'GPU'
            print('GPU', kind)
            break
    except Exception as x:
        print('no', kind, x)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
sc.render.film_transparent = True
sc.render.use_persistent_data = True
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 6
sc.cycles.sample_clamp_indirect = 4
sc.view_settings.view_transform = 'Standard'
if test:
    sc.render.image_settings.compression = 15


def shoot(name, samples):
    sc.cycles.samples = samples
    sc.render.filepath = os.path.join(out, name)
    bpy.ops.render.render(write_still=True)


white, black = bpy.data.materials.new('white'), bpy.data.materials.new('blk')
lampred = bpy.data.materials.new('lampred')
for m, rgb, k in ((white, (1, 1, 1), 1), (black, (0, 0, 0), 0), (lampred, (1, 1, 1), 14)):
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    em = t.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value, em.inputs[1].default_value = (*rgb, 1), k
    ou = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(em.outputs[0], ou.inputs[0])
slots = [(s, s.material) for o in meshes for s in o.material_slots]
lamp_slots = {
    't': [(s, s.material) for o in meshes if o.name.startswith('taillight') for s in o.material_slots if s.material and s.material.name.startswith('t_light')],
    'k': [(s, s.material) for o in meshes if o.name.startswith('brakelight') for s in o.material_slots],
}


def turn(yaw, steer=0):
    root.rotation_euler = (0, 0, math.radians(yaw))
    for s in knuckle:
        knuckle[s].rotation_euler = (0, 0, math.radians(steer))


def points():
    from bpy_extras.object_utils import world_to_camera_view as w2c
    bpy.context.view_layer.update()
    r = {}
    for n in ('l', 'r'):
        p = w2c(sc, co, knuckle[n].matrix_world.translation)
        r['hub_' + n] = [p[0] * W, (1 - p[1]) * H]
    return r


yaws = [0, 35, 80, 140] if test else [i * STEP for i in range(int(180 / STEP) + 1)]
steers = [len(STEERS) - 2] if test else range(len(STEERS))
meta = {'w': W, 'h': H, 'elev': ELEV, 'dist': DIST, 'target': TARGET_Z, 'pxm': PXM, 'step': STEP, 'steers': STEERS,
        'axles': [round(front['l'][1].y, 3), round(min(bounds(o)[0][1] + 0.34 for o in meshes if o.name.startswith('wheel_')), 3)],
        'track': round(abs(front['l'][1].x), 3), 'yaws': yaws, 'pts': {}}
for yaw in yaws:
    n = '%04d' % round(yaw * 10)
    turn(yaw)
    meta['pts'][n] = points()
    if os.path.isfile(os.path.join(out, 'w_%s_%02d.png' % (n, steers[-1]))):
        continue
    for w in wheels:
        w.visible_camera = False
    shoot('b_' + n, 96)
    # the paint's mask
    floor.hide_render = True
    for s, m in slots:
        s.material = white if m and (m.name == 'paint' or 'PRIMARY' in m.name) else black
    sc.cycles.use_denoising = False
    shoot('m_' + n, 24)
    for s, m in slots:
        s.material = m
    sc.cycles.use_denoising = True
    # the lamps' light alone, on the car as it is
    for l in lights:
        l.hide_render = True
    bg.inputs[1].default_value = 0
    for k in ('t', 'k'):
        for s, m in lamp_slots[k]:
            s.material = lampred
        shoot(k + '_' + n, 48)
        for s, m in lamp_slots[k]:
            s.material = m
    for l in lights:
        l.hide_render = False
    bg.inputs[1].default_value = 0.16
    # the front wheels alone, what the body hides cut out of them
    for w in wheels:
        w.visible_camera = True
    for o in meshes:
        o.is_holdout = o not in wheels
    p = meta['pts'][n]
    sc.render.use_border, sc.render.use_crop_to_border = True, False
    xs, ys = [p['hub_l'][0], p['hub_r'][0]], [p['hub_l'][1], p['hub_r'][1]]
    sc.render.border_min_x, sc.render.border_max_x = max(0, (min(xs) - 70) / W), min(1, (max(xs) + 70) / W)
    sc.render.border_min_y, sc.render.border_max_y = max(0, 1 - (max(ys) + 70) / H), min(1, 1 - (min(ys) - 70) / H)
    for i in steers:
        turn(yaw, STEERS[i])
        shoot('w_%s_%02d' % (n, i), 32)
    sc.render.use_border = False
    for o in meshes:
        o.is_holdout = False
    floor.hide_render = False
    print('yaw', yaw, flush=True)
json.dump(meta, open(os.path.join(out, 'meta.json'), 'w'))
