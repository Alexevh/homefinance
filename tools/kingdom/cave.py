"""
Renderiza el interior de la cueva del tesoro: el dragón y su oro, según el nivel de la cueva y lo ahorrado.

  blender -b --factory-startup -P tools/kingdom/cave.py -- <recursos> <salida> [--only d1g0,d4g11] [--samples N] [--scale PCT]

Imágenes: d<nivel de la cueva>g<paso del oro>. El dragón es "Sleeping Dragon" de cebbi (CC BY 4.0), bajado a mano de
https://sketchfab.com/3d-models/8c005da8895a48cabfa3fb182e4762a0 a <recursos>/mod/dragon/sleeping_dragon.glb
"""
import argparse, math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import append, MATS, Kit, finish, image, new_mat, pbr, plain, ramp

ap = argparse.ArgumentParser()
ap.add_argument('assets')
ap.add_argument('out')
ap.add_argument('--only', default='')
ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--scale', type=int, default=200)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
kit.ASSETS = os.path.abspath(args.assets)
args.out = os.path.abspath(args.out)

# El dragón crece con el nivel de la cueva (0 = huevo) y el oro con los ahorros: un paso cada 10 % del objetivo,
# el 11 si se superó. Cada nivel llega hasta el paso HOARD_STEPS: con más ahorros ya se habría abierto el siguiente.
SIZE = {1: 0, 2: .28, 3: .56, 4: 1}
HOARD_STEPS = {1: 2, 2: 5, 3: 8, 4: 11}
VIEWS = {f'd{level}g{step}': (.06 + .94 * step / 11, SIZE[level])
         for level, last in HOARD_STEPS.items() for step in range(last + 1)}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
link = scene.collection.objects.link

# ---------- Materiales ----------
pbr('stone', 'castle_wall_slates', 5, (.8, .76, .7), .6, 1.2)
pbr('trim', 'marble_01', 4, (.62, .56, .48), .5, .9)
plain('gold', (1, .7, .24), .27, 1.0)
plain('velvet', (.25, .005, .02), .9)
plain('silver', (.8, .8, .82), .22, 1.0)
plain('iron', (.07, .07, .08), .45, .9)
plain('fire', (.2, .03, 0), .5, emit=5, emit_color=(1, .33, .05))
for name, col in (('ruby', (.6, .005, .02)), ('emerald', (.01, .4, .1)), ('sapphire', (.02, .06, .6))):
    plain(name, col, .06, emit=.12)


def gold_pile():
    _, n = new_mat('goldpile')
    pos = n('ShaderNodeNewGeometry').outputs['Position']
    cells = n('ShaderNodeTexVoronoi', {'Vector': pos, 'Scale': 4.2})
    tone = n('ShaderNodeSeparateColor', {0: cells.outputs['Color']}).outputs[0]
    col = n.mix(tone, (.85, .48, .12, 1), (1, .74, .28, 1))
    bump = n('ShaderNodeBump', {'Strength': 1.0, 'Distance': .12, 'Height': cells.outputs['Color']}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Metallic': 1.0, 'Roughness': .3, 'Normal': bump}))


def cave_rock():
    _, n = new_mat('cave')
    pos = n('ShaderNodeNewGeometry').outputs['Position']
    v = n('ShaderNodeMapping', {'Vector': pos, 'Scale': (.16,) * 3}).outputs[0]
    def tex(kind):
        return n('ShaderNodeTexImage', {'Vector': v}, image=image('rock_face_03', kind), projection='BOX', projection_blend=.3).outputs[0]
    col = n('ShaderNodeHueSaturation', {'Saturation': .55, 'Value': .95, 'Color': tex('diff')}).outputs[0]
    fine = n('ShaderNodeTexNoise', {'Vector': pos, 'Scale': 1.6, 'Detail': 10.0}).outputs[0]
    bump = n('ShaderNodeBump', {'Strength': .9, 'Distance': .35, 'Height': n.math('ADD', fine, tex('rough'))}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .7, 'Normal': bump}))


gold_pile()
cave_rock()


def scales(name, source=None):
    """Piel de dragón: el relieve de la estatua escaneada, teñido de rojo a ámbar."""
    m, n = new_mat(name)
    if source:
        lum = n('ShaderNodeRGBToBW', {0: n('ShaderNodeTexImage', {'Vector': n('ShaderNodeUVMap').outputs[0]}, image=source).outputs[0]}).outputs[0]
        lo, hi, dist = .04, .42, .12
    else:
        lum = n('ShaderNodeTexVoronoi', {'Vector': n('ShaderNodeTexCoord').outputs['Object'], 'Scale': 7.0}).outputs['Distance']
        lo, hi, dist = 0.0, .75, .06
    t = n('ShaderNodeMapRange', {'Value': lum, 'From Min': lo, 'From Max': hi}).outputs[0]
    r = n('ShaderNodeValToRGB', {0: t})
    e = r.color_ramp.elements
    e[0].color, e[1].color = (.03, .002, .004, 1), (1, .36, .08, 1)
    mid = e.new(.5)
    mid.color = (.5, .025, .018, 1)
    bump = n('ShaderNodeBump', {'Strength': .5, 'Distance': dist, 'Height': lum}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': r.outputs[0], 'Roughness': .36, 'Coat Weight': .25, 'Coat Roughness': .25, 'Normal': bump}))
    return m


# ---------- Dragón ----------
def load_dragon():
    """Quita las baldosas del escaneo y deja el dragón centrado, con el largo normalizado a 1."""
    bpy.ops.import_scene.gltf(filepath=os.path.join(kit.ASSETS, 'mod', 'dragon', 'sleeping_dragon.glb'))
    parts = [o for o in bpy.data.objects if o.type == 'MESH']
    for i, o in enumerate(parts):
        o.data.transform(o.matrix_world)
        o.parent = None
        o.matrix_world = Matrix()
        tex = next(x.image for x in o.data.materials[0].node_tree.nodes if x.type == 'TEX_IMAGE')
        o.data.materials.clear()
        o.data.materials.append(scales(f'dragon{i}', tex))
    co = np.array([v.co[:] for o in parts for v in o.data.vertices])
    floor = co[np.hypot(co[:, 0], co[:, 1] - 1) > 17]
    A, *_ = np.linalg.lstsq(np.c_[floor[:, :2], np.ones(len(floor))], floor[:, 2], rcond=None)
    for o in parts:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        gone = [v for v in bm.verts if v.co.z - (A[0] * v.co.x + A[1] * v.co.y + A[2]) < .4 or math.hypot(v.co.x, v.co.y - 1) > 15.5]
        bmesh.ops.delete(bm, geom=gone, context='VERTS')
        for v in bm.verts:
            v.co.z -= A[0] * v.co.x + A[1] * v.co.y + A[2]
        bm.to_mesh(o.data)
        bm.free()
    co = np.array([v.co[:] for o in parts for v in o.data.vertices])
    lo, hi = co.min(0), co.max(0)
    print('DRAGON', lo, hi)
    M = Matrix.Scale(1 / (hi[0] - lo[0]), 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, 0))
    for o in parts:
        o.data.transform(M)
        for p in o.data.polygons:
            p.use_smooth = True
    return parts


DRAGON = load_dragon()
LENGTH = 11.5  # metros, de adulto

scales('egg')
bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1)
EGG = bpy.context.object
for v in EGG.data.vertices:
    k = 1 - .16 * v.co.z
    v.co = Vector((v.co.x * .62 * k, v.co.y * .62 * k, v.co.z * .88))
for p in EGG.data.polygons:
    p.use_smooth = True
EGG.data.materials.append(MATS['egg'])

b = Kit()  # cáscaras rotas
for x, rot in ((0, 0), (1.1, 70)):
    with b.at(x, 0, 0, rot):
        for i in range(24):
            for j in range(5):
                def q(i, j):
                    a, t = math.tau * i / 24, math.pi * (1 - j / 5 * (.5 + .06 * math.sin(i * 2.6)))
                    return (.62 * math.sin(t) * math.cos(a), .62 * math.sin(t) * math.sin(a), .5 + .7 * math.cos(t))
                b.poly([q(i, j), q((i + 1) % 24, j), q((i + 1) % 24, j + 1), q(i, j + 1)], 'egg')
SHELLS = b.obj('shells')

# ---------- Caverna ----------
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=7, radius=1)
for v in bm.verts:
    p = v.co.normalized()
    d = 1 + .2 * noise.fractal(p * 2.1 + Vector((3, 0, 0)), 1, 2, 7) - .16 * abs(noise.noise(p * 5))
    v.co = Vector((p.x * 25 * d, -6 + p.y * 34 * d, 3 + p.z * 15.5 * d))
    if v.co.z < 0:
        v.co.z = .5 * noise.fractal(Vector((v.co.x * .25, v.co.y * .25, 0)), 1, 2, 5)
bmesh.ops.reverse_faces(bm, faces=bm.faces)
me = bpy.data.meshes.new('cave')
bm.to_mesh(me)
bm.free()
me.materials.append(MATS['cave'])
for p in me.polygons:
    p.use_smooth = True
link(bpy.data.objects.new('cave', me))

rnd = random.Random(8)
for i in range(46):  # estalactitas y estalagmitas
    up = i % 4 == 0
    a, R = rnd.uniform(0, math.tau), rnd.uniform(8, 20)
    x, y = R * math.cos(a), 2 + R * math.sin(a)
    if y < -6 or (up and abs(x) < 13):
        continue
    h, w = rnd.uniform(2, 6) * (.6 if up else 1), rnd.uniform(.35, .9)
    b = Kit()
    prof = [(w * (1 - t) ** 1.4 * (1 + .25 * math.sin(t * 19 + i)), h * t) for t in [k / 14 for k in range(15)]]
    b.lathe(0, 0, 0, prof, 'cave', 14)
    o = b.obj('drip')
    roof = 3 + 15 * math.sqrt(max(.05, 1 - (x / 25) ** 2 - ((y + 6) / 34) ** 2))
    o.matrix_world = Matrix.Translation((x, y, -.3 if up else roof)) @ Matrix.Scale(1 if up else -1, 4, (0, 0, 1))
    for p in o.data.polygons:
        p.use_smooth = True


def light(kind, loc, energy, color, size=.3, target=None, **kw):
    l = bpy.data.lights.new('l', kind)
    l.energy, l.color = energy, color
    if kind == 'AREA':
        l.size = size
    else:
        l.shadow_soft_size = size
    for k, v in kw.items():
        setattr(l, k, v)
    o = bpy.data.objects.new('l', l)
    o.location = loc
    if target:
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    link(o)


b = Kit()
for x, y in ((-12.5, 9), (12.5, 9), (-14.5, -1), (14.5, -1)):  # columnas antiguas con antorchas
    b.box(x, y, -.6, 3, 3, 1.5, 'trim')
    b.cyl(x, y, .9, 1.1, .95, 9, 'stone', 26)
    b.box(x, y, 9.9, 2.8, 2.8, .8, 'trim')
    b.box(x, y, 10.7, 3.4, 3.4, 5, 'stone')
    s = -1 if x > 0 else 1
    tx, ty = x + s * 1.5, y - .9
    b.beam((x + s * .9, y - .5, 3.7), (tx, ty, 4.5), .16, 'iron')
    b.lathe(tx, ty, 4.4, [(.1, 0), (.42, .5), (.36, .55)], 'iron', 12)
    b.lathe(tx, ty, 4.8, [(.32, 0), (.36, .3), (.16, .9), (0, 1.5)], 'fire', 10)
    light('POINT', (tx + s * .5, ty - .5, 5.6), 1100, (1, .62, .3), .5)
b.obj('columns')
light('SPOT', (-8, 9, 15), 14000, (.6, .78, 1), .8, (0, 1.5, 2), spot_size=math.radians(50), spot_blend=.7)
light('AREA', (-9, -13, 11), 1500, (1, .8, .55), 9, (0, 1, 2))
light('AREA', (0, 3, 14.5), 1100, (1, .82, .6), 16, (0, 2, 0))

world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (.16, .13, .11, 1)

# ---------- Tesoro ----------
def mesh(draw, smooth=True):
    b = Kit()
    draw(b)
    o = b.obj('item')
    scene.collection.objects.unlink(o)
    if smooth:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.001)
        for e in bm.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < .7
        for f in bm.faces:
            f.smooth = True
        bm.to_mesh(o.data)
        bm.free()
    return o.data


def crown(b):
    b.cyl(0, 0, 0, .5, .54, .3, 'gold', 24, cap='velvet')
    for i in range(8):
        a = math.tau * i / 8
        b.cyl(.53 * math.cos(a), .53 * math.sin(a), .28, .13, .02, .42, 'gold', 8)
        b.lathe(.53 * math.cos(a), .53 * math.sin(a), .66, [(0, 0), (.07, .07), (0, .14)], 'gold', 8)
        b.lathe(.56 * math.cos(a), .56 * math.sin(a), .06, [(0, 0), (.08, .09), (0, .18)], ('ruby', 'sapphire')[i % 2], 6)


COIN = [mesh(lambda b, m=m: b.cyl(0, 0, 0, .2, .2, .05, m, 16)) for m in ('gold', 'gold', 'gold', 'silver')]
ITEMS = [
    mesh(lambda b: b.lathe(0, 0, 0, [(0, 0), (.32, 0), (.3, .06), (.08, .14), (.07, .5), (.3, .72), (.36, 1.15), (.32, 1.15), (.25, .78), (0, .7)], 'gold', 20)),
    mesh(crown),
    mesh(lambda b: b.lathe(0, 0, 0, [(0, 0), (.75, .08), (.8, .14), (.7, .12), (0, .06)], 'silver', 28)),
    mesh(lambda b: b.lathe(0, 0, 0, [(0, 0), (.3, .05), (.48, .5), (.4, .9), (.16, 1.15), (.24, 1.4), (.2, 1.4), (0, 1.2)], 'gold', 20)),
    mesh(lambda b: b.box(0, 0, 0, .9, .4, .26, 'gold')),
] + [mesh(lambda b, m=m: b.lathe(0, 0, 0, [(0, 0), (.24, .2), (.17, .33), (0, .33)], m, 8), False) for m in ('ruby', 'emerald', 'sapphire')]
CHEST = [o for o in append('treasure_chest') if o.type == 'MESH']


def build(gold, size):
    made = []
    def add(data, M):
        o = bpy.data.objects.new('t', data)
        o.matrix_world = M
        link(o)
        made.append(o)
        return o
    r = random.Random(5)
    R = 2.6 + 12.5 * gold ** .8
    H = .7 + 4.6 * gold
    seat = max(1.0, size * LENGTH * .56)  # meseta donde descansa el dragón
    R = max(R, seat * 1.25)

    def h(x, y):
        d = math.hypot(x / 1.18, (y - 1.5) / .92)
        t = max(0, 1 - max(0, d - seat * .8) / max(.8, R - seat * .8))
        lump = noise.fractal(Vector((x * .35, y * .35, gold * 3)), 1, 2, 4) * .42 * ramp(d, seat * .5, seat * 1.2) * (.3 + gold)
        return H * t ** 1.15 + lump * t - .25 * (1 - t) - (t == 0)  # fuera de la pila, bien por debajo del piso

    step, n = .16, 220
    V = [((i - n / 2) * step, 1.5 + (j - n / 2) * step) for j in range(n) for i in range(n)]
    F = [(j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i) for j in range(n - 1) for i in range(n - 1)]
    me = bpy.data.meshes.new('pile')
    me.from_pydata([(x, y, h(x, y)) for x, y in V], [], F)
    me.materials.append(MATS['goldpile'])
    add(me, Matrix())

    def spot(x, y, tilt, sink=0.0):
        e = .15
        nor = Vector((h(x - e, y) - h(x + e, y), h(x, y - e) - h(x, y + e), 2 * e)).normalized()
        nor = (nor + Vector((r.gauss(0, tilt), r.gauss(0, tilt), 0))).normalized()
        return Matrix.Translation((x, y, max(0, h(x, y)) + sink)) @ nor.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Rotation(r.uniform(0, 6.3), 4, 'Z')

    for _ in range(int(max(900 + 12500 * gold, 60 * R * R))):
        a, d = r.uniform(0, math.tau), R * 1.13 * math.sqrt(r.random())
        add(r.choice(COIN), spot(d * 1.18 * math.cos(a), 1.5 + d * .92 * math.sin(a), .38, r.uniform(-.02, .06)))
    for i in range(int(8 + 120 * gold)):
        a, d = r.uniform(0, math.tau), r.uniform(max(seat * .95, R * .35), R * 1.02)
        k = r.randrange(len(ITEMS))
        s = r.uniform(.6, .9) * (.9 + .4 * gold)
        if d * math.sin(a) < -.8 * R:  # pegado a la cámara taparía la vista
            continue
        add(ITEMS[k], spot(d * 1.18 * math.cos(a), 1.5 + d * .92 * math.sin(a), .5 if k != 1 else .2, -.06) @ Matrix.Scale(s, 4))
    chests = [(-.86, -.42), (.9, -.3), (-.98, .15), (.72, -.72), (1.02, .3), (-.55, -.86), (-.8, .6), (.85, .62)]
    for i, (cx, cy) in enumerate(chests[:1 + round(7 * gold)]):
        x, y = cx * R * 1.1, 1.5 + cy * R * .95
        M = Matrix.Translation((x, y, max(0, h(x, y)) - .12)) @ Matrix.Rotation(math.atan2(x, 9) + r.uniform(-.3, .3), 4, 'Z') @ Matrix.Rotation(r.uniform(-.12, .12), 4, 'X') @ Matrix.Scale(2.1, 4)
        for src in CHEST:
            o = add(src.data, M @ src.matrix_basis)
            for mod in src.modifiers:
                if mod.type == 'WEIGHTED_NORMAL':
                    o.modifiers.new('n', 'WEIGHTED_NORMAL')

    top = h(0, 1.5)
    if size:
        L = size * LENGTH
        for o in DRAGON:
            o.matrix_world = Matrix.Translation((0, 1.5, top - .02 * L)) @ Matrix.Rotation(math.radians(-52), 4, 'Z') @ Matrix.Scale(L, 4)
    else:
        EGG.matrix_world = Matrix.Translation((0, 1.2, top + .55)) @ Matrix.Rotation(.22, 4, 'Y')
    for o in DRAGON:
        o.hide_render = not size
    EGG.hide_render = bool(size)
    SHELLS.hide_render = not 0 < size < .3
    SHELLS.matrix_world = Matrix.Translation((2.3, .3, h(2.3, .3) - .05))
    # La cámara se aleja a medida que crecen el dragón y el tesoro.
    back = 7.5 + 11.5 * ramp(max(gold, size * .8), 0, .85)
    look = Vector((0, 1.2, top + .05 * back + size * 1.1))
    cam.location = (back * .1, 1.2 - back, look.z + back * .24)
    cam.rotation_euler = (look - cam.location).to_track_quat('-Z', 'Y').to_euler()
    return made


cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.lens = 29
link(cam)
scene.camera = cam
kit.cycles(scene, args.samples, args.scale)
scene.cycles.max_bounces = 8
scene.render.resolution_x, scene.render.resolution_y = 1600, 900
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = .45

os.makedirs(args.out, exist_ok=True)
for name in [j for j in args.only.split(',') if j] or VIEWS:
    made = build(*VIEWS[name])
    scene.render.filepath = os.path.join(args.out, name + '.png')
    bpy.ops.render.render(write_still=True)
    for o in made:
        bpy.data.objects.remove(o)
    print('LISTO', name, flush=True)
