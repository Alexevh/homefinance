"""
Renderiza las ilustraciones del Reino con Blender (Cycles).

  python tools/kingdom/fetch_assets.py <recursos>
  blender -b --factory-startup -P tools/kingdom/scene.py -- <recursos> <salida> [--only s00a,p-forge] [--samples N] [--scale PCT]
  python tools/kingdom/optimize.py <salida>      # reduce, pasa a WebP y copia a src/kingdom/art

Renderiza al doble del tamaño final: al reducir se limpia el ruido del follaje.

Escenas: sNNa / sNNb = NN obras terminadas y la siguiente recién empezada / avanzada; s24 = reino completo.
Retratos: p-<obra>. El interior de la cueva se hace con cave.py.
"""
import argparse, math, os, random, sys
import bpy
from mathutils import Matrix, Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
import buildings as B
from kit import append, MATS, Kit, Nodes, cut, finish, image, new_mat, pbr, plain, ramp, rock

ap = argparse.ArgumentParser()
ap.add_argument('assets')
ap.add_argument('out')
ap.add_argument('--only', default='')
ap.add_argument('--samples', type=int, default=32)
ap.add_argument('--scale', type=int, default=200)
args = ap.parse_args(sys.argv[sys.argv.index('--') + 1:])
kit.ASSETS = os.path.abspath(args.assets)
args.out = os.path.abspath(args.out)

# Mismo orden que WORKS en src/kingdom/rules.ts.
WORKS = ['castle-1', 'village-1', 'fountain', 'fields', 'granary', 'village-2', 'market', 'castle-2',
         'treasury-1', 'dock-1', 'forge', 'village-3', 'dock-2', 'treasury-2', 'gatehouse', 'beacon', 'castle-3',
         'library', 'treasury-3', 'village-4', 'dock-3', 'arcane', 'treasury-4', 'castle-4']

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- Materiales ----------
pbr('cobble', 'cobblestone_floor_08', 4, sat=.7, val=1.2)
pbr('stone', 'castle_wall_slates', 6, (1.0, .96, .9), .75, 1.75)
pbr('darkstone', 'castle_wall_slates', 6, (.62, .62, .78), .6, 1.2)
pbr('trim', 'marble_01', 5, (.92, .88, .82), .5, 1.1)
pbr('marble', 'marble_01', 7, (1, .98, .95), .35, 1.5)
pbr('plaster', 'medieval_wall_01', 5, (1, .95, .84), .8, 1.25, .5)
pbr('planks', 'weathered_brown_planks', 3.4, (1, .92, .82), 1.1, 1.35)
pbr('wood', 'dark_wooden_planks', 2.4, (1, .82, .62), 1.2, 1.4)
pbr('beam', 'dark_wooden_planks', 3, (.8, .62, .46), 1, .85)
pbr('log', 'weathered_brown_planks', 2, (.95, .8, .62), 1, 1.15)
pbr('tile', 'clay_roof_tiles_03', 4.5, (1, .92, .85), 1, 1.35)
pbr('tile2', 'clay_roof_tiles_02', 5, (1, .85, .72), .95, 1.2)
pbr('slate', 'roof_slates_03', 9, (.36, .55, 1.0), 1.6, 1.05)
pbr('slate2', 'roof_slates_03', 8, (.9, .95, 1.05), .8, .9)
pbr('shingle', 'roof_slates_02', 5, (.95, .85, .72), 1, 1.0)
pbr('violet', 'roof_slates_03', 8, (.55, .3, .95), 1.6, 1.05)
pbr('thatch', 'thatch_roof_angled', 4, (1.25, 1.0, .62), 1.2, 2.3)
plain('glass', (.05, .05, .06), .12, emit=.05, emit_color=(1, .55, .18))
plain('glow', (1, .75, .35), .4, emit=2.5, emit_color=(1, .62, .22))
plain('fire', (.2, .03, 0), .5, emit=1.1, emit_color=(1, .13, .006))
plain('goldglow', (.05, .03, .015), .8, emit=.05, emit_color=(1, .55, .12))
plain('arcane', (.3, .8, 1), .15, emit=1.3, emit_color=(.25, .75, 1))
plain('gold', (1, .66, .2), .24, 1.0)
plain('goldpile', (.95, .58, .14), .42, .9, bump=1.0)
plain('iron', (.09, .09, .1), .45, .9)
plain('steel', (.5, .52, .56), .3, 1.0)
plain('copper', (.16, .42, .36), .5, .25, bump=.25)
plain('redpaint', (.5, .06, .04), .55, bump=.2)
plain('red', (.55, .02, .03), .8)
plain('blue', (.04, .13, .45), .8)
plain('green', (.05, .3, .12), .8)
plain('yellow', (.8, .45, .05), .8)
plain('cloth', (.85, .8, .7), .85)
plain('rope', (.5, .38, .22), .9)
plain('hay', (.62, .43, .14), .95, bump=.8)
plain('wheat', (.8, .55, .16), .85)
plain('grassblade', (.115, .18, .04), .7)
plain('fruit1', (.6, .05, .03), .35)
plain('fruit2', (.85, .35, .03), .4)
plain('fruit3', (.2, .42, .06), .4)
plain('poolwater', (.05, .22, .27), .04)
plain('spray', (.9, .95, 1), .1, emit=.15)


def rock_mat(name, tint):
    _, n = new_mat(name)
    pos = n('ShaderNodeNewGeometry').outputs['Position']
    def tex(t, kind, size):
        v = n('ShaderNodeMapping', {'Vector': pos, 'Scale': (1 / size,) * 3}).outputs[0]
        return n('ShaderNodeTexImage', {'Vector': v}, image=image(t, kind), projection='BOX', projection_blend=.3).outputs[0]
    col = n.mix(1.0, n('ShaderNodeHueSaturation', {'Saturation': .45, 'Value': 1.5, 'Color': tex('rock_face_03', 'diff', 7)}).outputs[0], (*tint, 1), 'MULTIPLY')
    up = n('ShaderNodeSeparateXYZ', {0: n('ShaderNodeNewGeometry').outputs['Normal']}).outputs[2]
    wob = n.math('ADD', up, n.math('MULTIPLY', n('ShaderNodeTexNoise', {'Vector': pos, 'Scale': .5, 'Detail': 6.0}).outputs[0], .5))
    grass = n('ShaderNodeHueSaturation', {'Saturation': .9, 'Value': 1.5, 'Color': tex('rocky_terrain_02', 'diff', 9)}).outputs[0]
    col = n.mix(n.smooth(wob, .92, 1.12), col, grass)
    h = tex('rock_face_03', 'rough', 7)
    nor = n('ShaderNodeBump', {'Strength': .8, 'Distance': .5, 'Height': h}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .85, 'Normal': nor}))


rock_mat('rock', (.95, .93, .9))

# ---------- Terreno ----------
CASTLE = (0, 64)
PLACES = {  # x, y, rotación, radio aplanado, (ancho, fondo) de la obra
    'castle': (0, 64, 0, 35, (62, 36)),
    'treasury': (-29, 29, 14, 13, (14, 10)),
    'granary': (31, 24, -8, 12, (24, 12)),
    'dock': (43, 3, 0, 0, (10, 9)),
    'forge': (32, -7, -10, 9, (13, 10)),
    'market': (-13, 3, 6, 12, (22, 13)),
    'fountain': (-26, -11, 0, 8, (12, 12)),
    'gatehouse': (8, -10, 0, 9, (29, 7)),
    'library': (-71, 70, 12, 17, (28, 19)),
    'arcane': (57, 78, 0, 9, (14, 13)),
    'beacon': (86, 66, -12, 10, (13, 13)),
}
HOUSES = [  # x, y, rotación, semilla
    (-46, 13, 8, 0), (-58, 5, 14, 3),
    (-45, 22, 0, 2), (-70, 14, 20, 5), (-43, -2, 4, 8),
    (-56, 27, 6, 7), (-73, 30, 22, 4), (-36, 41, -4, 6), (-85, 22, 24, 1),
    (-52, 41, 2, 9), (-68, 45, 14, 12), (-90, 38, 25, 11),
]
HOUSES_BY_LEVEL = [2, 5, 9, 12]
ROADS = [
    [(8, -70), (8, -10), (7, 6), (12, 20), (15, 30), (5, 38), (0, 48)],
    [(8, -2), (-8, -10), (-26, -4), (-50, 4), (-64, 10), (-80, 14), (-130, 20)],
    [(7, 5), (20, 8), (34, 6), (45, 1)],
    [(11, 22), (-6, 21), (-22, 20), (-27, 22)],
    [(-50, 4), (-50, 18), (-62, 24), (-62, 38), (-68, 52), (-70, 60)],
    [(34, 6), (44, 24), (48, 50), (56, 68), (72, 62), (84, 58)],
]


def spline(pts, step=1.0):
    out = []
    P = [Vector(p) for p in pts]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
        n = max(2, int((c - b).length / step))
        for i in range(n):
            t = i / n
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]


ROAD_PTS = {}
for r in ROADS:
    for p in spline(r):
        ROAD_PTS.setdefault((int(p.x // 6), int(p.y // 6)), []).append(p)


def road_dist(x, y):
    q, best = Vector((x, y)), 9.0
    i, j = int(x // 6), int(y // 6)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for p in ROAD_PTS.get((i + a, j + b), ()):
                best = min(best, (p - q).length)
    return best


COAST = [(-90, 34), (-30, 41), (0, 49), (20, 54), (40, 64), (55, 84), (72, 100), (100, 128), (140, 190), (260, 240), (2000, 260)]


def coast(y):
    for (y0, x0), (y1, x1) in zip(COAST, COAST[1:]):
        if y <= y1:
            return x0 + (x1 - x0) * ramp(y, y0, y1)
    return COAST[-1][1]


def fbm(x, y, s, o=5):
    return noise.fractal(Vector((x * s, y * s, 3.7)), 1, 2, o)


def h0(x, y):
    d = coast(y) + 2.2 * fbm(x, y, .06) - x  # distancia hacia tierra
    z = 2.6 + 1.1 * fbm(x, y, .025)
    r = math.hypot((x - CASTLE[0]) / 1.15, y - CASTLE[1]) + 3 * fbm(x, y, .04)
    z += 13 * (1 - ramp(r, 29, 53))
    z += 17 * ramp(y, 95, 210) * (.75 + .6 * fbm(x + 90, y, .012))
    z += 7 * ramp(-x, 80, 150)
    if y > 230:
        ridge = noise.ridged_multi_fractal(Vector((x * .0052 + 4.3, y * .0052, 1.9)), 1.0, 2.1, 7, 1.0, 2.0)
        z += ramp(y, 230, 560) * (8 + 62 * ridge * (.8 + .5 * noise.noise(Vector((x * .003, 7, 0)))))
    return -7 + (z + 7) * ramp(d, -16, 4) if d < 4 else z


PADS = [(p[0], p[1], p[3]) for k, p in PLACES.items() if p[3] and k != 'castle'] + [(h[0], h[1], 5.5) for h in HOUSES]
PADS = [(x, y, r, max(2.2, h0(x, y))) for x, y, r in PADS]


def height(x, y):
    z = h0(x, y)
    for px, py, r, pz in PADS:
        d = math.hypot(x - px, y - py)
        if d < r * 1.6:
            z += (pz - z) * (1 - ramp(d, r, r * 1.6))
    return z


def terrain(name, x0, x1, y0, y1, step, near):
    nx, ny = int((x1 - x0) / step) + 1, int((y1 - y0) / step) + 1
    V, C = [], []
    for j in range(ny):
        for i in range(nx):
            x, y = x0 + i * step, y0 + j * step
            z = height(x, y)
            V.append((x, y, z - (0 if near else 1.0)))
            if near:
                road = 1 - ramp(road_dist(x, y) + .5 * fbm(x, y, .3), 1.6, 2.9)
                dirt = max((1 - ramp(math.hypot(x - px, y - py) + 1.6 * fbm(x, y, .2), r * .75, r * 1.15) for px, py, r, _ in PADS if abs(x - px) < 25 and abs(y - py) < 25), default=0)
            else:
                road = dirt = 0
            C += [road, dirt, 0, 1]
    F = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    me.color_attributes.new('mask', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', C)
    me.polygons.foreach_set('use_smooth', [True] * len(F))
    me.materials.append(MATS['ground'])
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o


def ground_mat():
    m, n = new_mat('ground')
    geo = n('ShaderNodeNewGeometry')
    pos = geo.outputs['Position']
    def tex(t, kind, size, box=False):
        v = n('ShaderNodeMapping', {'Vector': pos, 'Scale': (1 / size,) * 3}).outputs[0]
        return n('ShaderNodeTexImage', {'Vector': v}, image=image(t, kind), projection='BOX' if box else 'FLAT', projection_blend=.3).outputs[0]
    def noise_(s, d=6.0):
        return n('ShaderNodeTexNoise', {'Vector': pos, 'Scale': s, 'Detail': d}).outputs[0]
    def hsv(c, h=.5, s=1.0, v=1.0):
        return n('ShaderNodeHueSaturation', {'Hue': h, 'Saturation': s, 'Value': v, 'Color': c}).outputs[0]
    mask = n('ShaderNodeSeparateColor', {0: n('ShaderNodeVertexColor', layer_name='mask').outputs[0]})
    # Los caminos y la tierra pisada aparecen a medida que se puebla el reino.
    trails, settled = n('ShaderNodeValue', name='trails'), n('ShaderNodeValue', name='settled')
    road = n.math('MULTIPLY', mask.outputs[0], trails.outputs[0])
    dirt = n.math('MULTIPLY', mask.outputs[1], settled.outputs[0])
    z = n('ShaderNodeSeparateXYZ', {0: pos}).outputs[2]
    slope = n('ShaderNodeSeparateXYZ', {0: geo.outputs['Normal']}).outputs[2]

    lush = hsv(tex('rocky_terrain_02', 'diff', 14), .5, .95, 1.9)
    dry = hsv(tex('sparse_grass', 'diff', 9), .53, .95, 2.6)
    grass = n.mix(n.smooth(noise_(.045), .42, .64), lush, dry)
    grass = n.mix(n.smooth(noise_(.3), .35, .75), grass, n.mix(1.0, grass, (.62, .72, .5, 1), 'MULTIPLY'))
    earth = hsv(tex('grass_path_2', 'diff', 7), .5, 1.0, 1.35)
    col = n.mix(n.math('MULTIPLY', dirt, .62), grass, earth)
    paved = n('ShaderNodeValue', name='paved')
    path = n.mix(paved.outputs[0], hsv(tex('grass_path_2', 'diff', 5), .5, 1.0, 2.0), hsv(tex('cobblestone_floor_08', 'diff', 5), .5, .7, 1.35))
    col = n.mix(road, col, path)
    sand = hsv(tex('coast_sand_01', 'diff', 8), .5, 1.1, 1.9)
    wob = n.math('ADD', z, n.math('MULTIPLY', noise_(.25), 1.2))
    col = n.mix(n.math('SUBTRACT', 1.0, n.smooth(wob, 1.7, 2.5)), col, sand)
    stone = hsv(tex('rock_face_03', 'diff', 26, True), .5, .5, 1.0)
    rocky = n.math('SUBTRACT', 1.0, n.smooth(n.math('ADD', slope, n.math('MULTIPLY', noise_(.12), .22)), .84, .95))
    rocky = n.math('MAXIMUM', rocky, n.smooth(n.math('ADD', z, n.math('MULTIPLY', noise_(.03), 40.0)), 48, 75))
    col = n.mix(rocky, col, stone)
    snowline = n.math('ADD', n.math('ADD', z, n.math('MULTIPLY', noise_(.035), 45.0)), n.math('MULTIPLY', slope, 85.0))
    snow = n.smooth(snowline, 176, 190)
    col = n.mix(snow, col, (.86, .9, .97, 1))
    bump = n('ShaderNodeBump', {'Strength': .75, 'Distance': .4, 'Height': n.math('ADD', noise_(1.3, 10.0), n.math('MULTIPLY', n.math('MULTIPLY', tex('cobblestone_floor_08', 'rough', 5), road), -1.0))}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': .92, 'Specular IOR Level': .2, 'Normal': bump}))
    return paved, trails, settled


PAVED, TRAILS, SETTLED = ground_mat()
terrain('near', -250, 190, -75, 200, .9, True)
terrain('far', -900, 900, 196, 1100, 5, False)


def water():
    _, n = new_mat('water')
    pos = n('ShaderNodeNewGeometry').outputs['Position']
    depth = n('ShaderNodeVertexColor', layer_name='depth').outputs[0]
    col = n('ShaderNodeValToRGB', {0: depth})
    e = col.color_ramp.elements
    e[0].color, e[1].color = (.17, .3, .25, 1), (.008, .045, .075, 1)
    e[1].position = .8
    m = e.new(.25)
    m.color = (.035, .15, .165, 1)
    w = n('ShaderNodeTexNoise', {'Vector': n('ShaderNodeMapping', {'Vector': pos, 'Scale': (.5, 1.1, 1)}).outputs[0], 'Scale': 1.0, 'Detail': 8.0}).outputs[0]
    bump = n('ShaderNodeBump', {'Strength': .22, 'Distance': .5, 'Height': w}).outputs[0]
    foam = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 1.0, n.smooth(n.math('ADD', depth, n.math('MULTIPLY', w, .06)), .03, .075)), .75), col.outputs[0], (.85, .9, .9, 1))
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': foam, 'Roughness': .09, 'Normal': bump}))
    V, C, step = [], [], 2
    xs, ys = range(20, 420, step), range(-90, 420, step)
    for y in ys:
        for x in xs:
            V.append((x, y, .75))
            d = max(0, min(1, (.75 - height(x, y)) / 7.7))
            C += [d, d, d, 1]
    nx = len(xs)
    F = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(len(ys) - 1) for i in range(nx - 1)]
    me = bpy.data.meshes.new('water')
    me.from_pydata(V, [], F)
    me.color_attributes.new('depth', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', C)
    me.materials.append(MATS['water'])
    scene.collection.objects.link(bpy.data.objects.new('water', me))
    me = bpy.data.meshes.new('sea')
    me.from_pydata([(250, 416, .74), (9000, 416, .74), (9000, 13000, .74), (250, 13000, .74), (416, -90, .74), (9000, -90, .74)], [], [(0, 1, 2, 3), (4, 5, 1, 0)])
    me.color_attributes.new('depth', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', [1] * 24)
    me.materials.append(MATS['water'])
    scene.collection.objects.link(bpy.data.objects.new('sea', me))


water()


# ---------- Modelos de Poly Haven ----------
def green(mats, tint, trans=True):
    """Aclara el follaje para que no se vea negro a la distancia."""
    for m in mats:
        if not m or not m.use_nodes or not any(k in m.name for k in ('twig', 'leaves')):
            continue
        t = m.node_tree
        for p in [x for x in t.nodes if x.type == 'BSDF_PRINCIPLED']:
            s = p.inputs['Base Color']
            if s.is_linked:
                src = s.links[0].from_socket
                n = Nodes(t)
                t.links.new(n.mix(1.0, src, (*tint, 1), 'MULTIPLY'), s)


firs = append('fir_sapling_medium', [f'fir_sapling_medium_{v}_LOD0' for v in 'abc'])
leafy = append('jacaranda_tree', ['jacaranda_tree_LOD1'])
olive = append('island_tree_02', ['island_tree_02_LOD1'])
bushes = append('searsia_burchellii', ['searsia_burchellii_small_LOD2', 'searsia_burchellii_medium_LOD2'])
green(firs[0].data.materials, (1.5, 1.9, 1.25))
green(leafy[0].data.materials, (1.35, 1.35, .9))
green(olive[0].data.materials, (1.3, 1.5, .9))
green(bushes[0].data.materials, (1.5, 1.8, 1.0))


def place(src, x, y, s, rot, sink=.1, z=None):
    o = bpy.data.objects.new(src.name, src.data)
    o.matrix_world = Matrix.Translation((x, y, (height(x, y) if z is None else z) - sink)) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Scale(s, 4)
    scene.collection.objects.link(o)
    return o


rnd = random.Random(11)


def free(x, y, margin):
    if x > coast(y) - 5 or road_dist(x, y) < 2.6 + margin * .5:
        return False
    if math.hypot(x / 1.05, y - 62) < 41 + margin:
        return False
    if -72 < x < -46 and -19 < y < -4 or -40 < x < -33 and -22 < y < -8:
        return False
    # Franja que taparía la cámara del tesoro, la biblioteca o las casas.
    for px, py, r, _ in PADS:
        if math.hypot(x - px, y - py) < r + margin or (abs(x - px) < r * .8 and 0 < py - y < r + 7 + margin):
            return False
    return True


count = 0
while count < 330:  # bosque cercano, en manchones
    x, y = rnd.uniform(-165, 165), rnd.uniform(-30, 200)
    clump = fbm(x + 40, y, .03) + .45 * ramp(y, 60, 130) + .35 * ramp(abs(x), 60, 110)
    if clump < .3 or not free(x, y, 3):
        continue
    place(firs[rnd.randrange(3)], x, y, rnd.uniform(.95, 1.7), rnd.uniform(0, 6.3))
    count += 1
for _ in range(9000):  # laderas lejanas
    x, y = rnd.uniform(-420, 420), rnd.uniform(195, 520)
    if fbm(x, y, .012) < -.05 or x > coast(y) - 8:
        continue
    z = height(x, y)
    if z < 52 and abs(height(x + 3, y) - z) < 2.4:
        place(firs[rnd.randrange(3)], x, y, rnd.uniform(1.2, 2.1), rnd.uniform(0, 6.3), 1.2)
for x, y, s in ((-9, -14, .42), (41, 14, .4), (17, 4, .36), (-78, -4, .5), (-95, 8, .5), (-40, 52, .45), (44, 40, .45), (66, 50, .42), (-22, 44, .3), (-90, 62, .5), (40, 62, .4), (-48, 62, .45), (14, -20, .34), (-62, 57, .36), (98, 74, .3)):
    place(leafy[0], x, y, s, rnd.uniform(0, 6.3))
for x, y, s in ((20, 14, 1.4), (-33, 9, 1.5), (-3, -20, 1.3), (39, 33, 1.7), (-64, 18, 1.6), (-80, 40, 1.6), (47, 66, 1.6)):
    place(olive[0], x, y, s, rnd.uniform(0, 6.3))
count = 0
while count < 420:
    x, y = rnd.uniform(-110, 100), rnd.uniform(-35, 110)
    if fbm(x, y + 70, .05) < .02 or x > coast(y) - 5 or road_dist(x, y) < 2.6 or any(math.hypot(x - px, y - py) < r * .95 for px, py, r, _ in PADS) or math.hypot(x / 1.1, y - 64) < 34:
        continue
    place(bushes[rnd.randrange(2)], x, y, rnd.uniform(.3, .75), rnd.uniform(0, 6.3))
    count += 1

boulder = append('namaqualand_boulder_02', ['namaqualand_boulder_02_LOD1'])[0]
boulder.data.materials[0] = MATS['rock']
count = 0
while count < 130:
    y = rnd.uniform(-40, 130)
    x = coast(y) + rnd.uniform(-5, 4) if count < 85 else rnd.uniform(-100, 60)
    if road_dist(x, y) < 3 or any(math.hypot(x - px, y - py) < r for px, py, r, _ in PADS) or (-14 < y < 13 and x > 36) or math.hypot(x / 1.1, y - 64) < 34:
        continue
    place(boulder, x, y, rnd.uniform(.7, 2.6), rnd.uniform(0, 6.3), .3)
    count += 1

# Pasto: matas instanciadas sobre los vértices de una malla invisible.
for k in range(4):
    b = Kit()
    for _ in range(26):
        a, r, h = rnd.uniform(0, 6.3), rnd.uniform(0, .55), rnd.uniform(.35, .8)
        x, y, c, s = r * math.cos(a), r * math.sin(a), .035 * math.sin(a), .035 * math.cos(a)
        b.poly([(x - c, y - s, -.1), (x + c, y + s, -.1), (x * 1.5, y * 1.5, h)], 'grassblade')
    tuft = b.obj(f'tuft{k}')
    pts = []
    while len(pts) < 7000:
        x, y = rnd.uniform(-90, 60), rnd.uniform(-42, 60)
        if x < coast(y) - 5 and road_dist(x, y) > 2.4 and fbm(x, y, .1) > -.25 and not any(math.hypot(x - px, y - py) < r * .9 for px, py, r, _ in PADS):
            pts.append((x, y, height(x, y)))
    me = bpy.data.meshes.new('tufts')
    me.from_pydata(pts, [], [])
    host = bpy.data.objects.new('tufts', me)
    scene.collection.objects.link(host)
    host.instance_type = 'VERTS'
    host.show_instancer_for_render = False
    tuft.parent = host

# ---------- Construcciones ----------
objs = {}      # id -> objetos terminados
partial = {}   # (obra, 'a'|'b') -> objetos de la obra en curso
plots = {}


def put(o, x, y, rot, z=None):
    o.matrix_world = Matrix.Translation((x, y, height(x, y) if z is None else z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z')
    return o


def top_of(o):
    return max(v.co.z for v in o.data.vertices)


def prop(asset, x, y, s, rot, z):
    group = []
    for src in append(asset, None):
        if src.type != 'MESH':
            continue
        scene.collection.objects.link(src)
        src.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Scale(s, 4) @ src.matrix_basis
        group.append(src)
    return group


def stages(work, o, x, y, rot, size, z, extra=()):
    """Obra recién empezada (a) y avanzada (b), con andamios."""
    H = top_of(o)
    for tag, f in (('a', .22), ('b', .62)):
        c = cut(o, H * f, f'{work}-{tag}')
        s = B.scaffold(*size, 0, max(3, H * f + 1.5)).obj(f'scaffold-{work}-{tag}')
        put(s, x, y, rot, z)
        partial[work, tag] = [c, s, *extra]


for name in ('granary', 'dock', 'forge', 'market', 'fountain', 'gatehouse', 'library', 'arcane', 'beacon'):
    x, y, rot, r, size = PLACES[name]
    z = 1.9 if name == 'dock' else height(x, y)
    o = put(getattr(B, name)().obj(name), x, y, rot, z)
    objs[name] = [o]
    if name == 'dock':
        sx, sy = x - 9, y + 3
        stages(name, o, sx, sy, 0, size, z)
        plots[name] = [put(B.plot(9, 8).obj('plot-dock'), sx, sy, 0)]
        hull = append('dutch_ship_medium', None)
        fleet = []  # por barco: casco, aparejo y velas
        for i, (bx, by, brot, bs) in enumerate(((x + 23.5, y - 2, 172, .98), (80, 27, 205, .95), (92, 41, 150, .95))):
            parts = []
            for kind in ('hull', 'rigging', 'sails'):
                src = next(o for o in hull if kind in o.name)
                s = bpy.data.objects.new(f'ship{i}-{kind}', src.data)
                scene.collection.objects.link(s)
                s.matrix_world = Matrix.Translation((bx, by, .2)) @ Matrix.Rotation(math.radians(brot), 4, 'Z') @ Matrix.Scale(bs, 4)
                parts.append(s)
            fleet.append(parts)
        boats = [put(B.rowboat().obj(f'boat{i}'), x + bx, y + by, brot, .55) for i, (bx, by, brot) in enumerate(((3.5, -9, 12), (8.5, 1.8, -20), (19.5, 9, 80)))]
        barrels = [b for i, (bx, by) in enumerate(((13, -7), (14, -7.6), (13.4, 3), (2, -4.8), (-3, -1))) for b in prop('wine_barrel_01', x + bx, y + by, 1.5, i, z + (.4 if bx > -5 else 0))]
        crates = [c for i, (bx, by) in enumerate(((15.8, 1), (15.6, 4.2), (5, -2), (-2, -7.5))) for c in prop('wooden_crate_01', x + bx, y + by, 2.4, i * .7, z + (.4 if by > -7 else 0))]
        objs['dock-1'] = objs.pop(name) + boats + barrels
        objs['dock-2'] = objs['dock-1'] + crates + fleet[0]
        objs['dock-3'] = objs['dock-2'] + fleet[1] + fleet[2]
        plots['dock-1'] = plots.pop(name)
        for t in 'ab':
            partial['dock-1', t] = partial.pop((name, t))
        # Los barcos se arman a flote: primero el casco, después los mástiles y las velas.
        partial['dock-2', 'a'] = objs['dock-1'] + crates[:3] + fleet[0][:1]
        partial['dock-2', 'b'] = objs['dock-1'] + crates + fleet[0][:2]
        partial['dock-3', 'a'] = objs['dock-2'] + fleet[1][:2]
        partial['dock-3', 'b'] = objs['dock-2'] + fleet[1] + fleet[2][:2]
    else:
        stages(name, o, x, y, rot, size, z)
        plots[name] = [put(B.plot(min(size[0], 15), min(size[1], 11)).obj('plot-' + name), x, y, rot)]
        if name == 'market':
            objs[name] += [b for i, (bx, by) in enumerate(((-9, -8), (-10, -7.4), (10.5, -6))) for b in prop('wine_barrel_01', x + bx, y + by, 1.4, i, z)]

cx, cy = CASTLE
cz = height(cx, cy)
for lv in range(1, 5):
    objs[f'castle-{lv}'] = [put(B.castle(lv).obj(f'castle-{lv}'), cx, cy, 0, cz - .4)]
for lv in range(1, 5):
    work = f'castle-{lv}'
    size = {1: (17, 15), 2: (26, 22), 3: (66, 40), 4: (28, 24)}[lv]
    old = objs[f'castle-{lv - 1}'] if lv > 1 else []
    dy = {1: 2, 2: 3, 3: 1, 4: 4}[lv]
    for tag, f in (('a', .1), ('b', .42 if lv > 1 else .6)):
        new = cut(objs[work][0], top_of(objs[work][0]) * f, f'{work}-{tag}')
        # El castillo anterior sigue en pie; al ampliarlo se lo encoge apenas para que las caras no coincidan.
        s = put(B.scaffold(*size, 0, max(5, top_of(objs[work][0]) * f), lv != 3).obj(f'scaffold-{work}-{tag}'), cx, cy + dy, 0, cz)
        partial[work, tag] = [new, s] + (old if lv > 2 or tag == 'a' else [])

def smoke_material():
    _, n = new_mat('smoke')
    pos = n('ShaderNodeNewGeometry').outputs['Position']
    # Se desvanece hacia el borde de cada bocanada.
    core = n.math('POWER', n.math('SUBTRACT', 1.0, n('ShaderNodeLayerWeight', {'Blend': .5}).outputs['Facing']), 2.0)
    wisps = n('ShaderNodeTexNoise', {'Vector': pos, 'Scale': .55, 'Detail': 6.0}).outputs[0]
    alpha = n.math('MULTIPLY', core, n.math('MULTIPLY', wisps, .75))
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': (.62, .58, .55, 1), 'Roughness': 1.0, 'Alpha': alpha}))


def smoke(x, y, z, rot):
    """Humo del dragón: sale por la boca de la cueva y sube."""
    group, rnd = [], random.Random(3)
    for i in range(15):
        t = i / 14
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16)
        o = bpy.context.object
        o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
        o.data.materials.append(MATS['smoke'])
        p = Matrix.Rotation(math.radians(rot), 4, 'Z') @ Vector((1.5 * math.sin(t * 5) + 3.5 * t, -13.5 - 2.5 * math.sin(t * 3), 5.5 + 17 * t))
        s = (1.3 + 2.6 * t) * rnd.uniform(.85, 1.15)
        o.matrix_world = Matrix.Translation(Vector((x, y, z)) + p) @ Matrix.Diagonal((s, s, s * .85, 1))
        group.append(o)
    return group


def glow_material():
    # Resplandor del fuego: más fuerte cerca del oro, casi oscuro arriba.
    _, n = new_mat('dragonglow')
    z = n('ShaderNodeSeparateXYZ', {0: n('ShaderNodeTexCoord').outputs['Object']}).outputs['Z']
    k = n('ShaderNodeMapRange', {'Value': z, 'From Min': 1.0, 'From Max': 9.0, 'To Min': 1.0, 'To Max': 0.0}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': (.05, .03, .015, 1), 'Roughness': .8, 'Emission Color': (1, .2, .015, 1), 'Emission Strength': n.math('MULTIPLY', n.math('POWER', k, 1.6), 1.1)}))


glow_material()
smoke_material()
tx, ty, trot = PLACES['treasury'][:3]
tz = height(tx, ty)
for lv in range(1, 5):
    o = put(B.treasury(lv).obj(f'treasury-{lv}'), tx, ty, trot, tz)
    k = [1, 1.14, 1.32, 1.42][lv - 1]
    r = put(rock(f'mound-{lv}', (8.4 * k, 7.6 * k, 8.6 * k), 'rock', 5), tx, ty, trot, tz)
    r.data.transform(Matrix.Translation((0, 1.6, 0)))
    group = [o, r]
    if lv > 1:
        for i, s in enumerate(((-1, 1) if lv < 4 else (-1.35, 1.35, -.9, .9))):
            w = Matrix.Rotation(math.radians(trot), 4, 'Z') @ Vector((s * (4.6 + lv * .7), -[0, 0, 10, 12, 14][lv] + (i // 2) * -1.5, 0))
            group += prop('treasure_chest', tx + w.x, ty + w.y, 2.6, math.radians(trot + s * 14), tz + .1)
    objs[f'treasury-{lv}'] = group + (smoke(tx, ty, tz, trot) if lv == 4 else [])
objs['treasury-0'] = objs['treasury-1'][1:]  # el peñasco, todavía sin excavar
for lv in range(1, 5):
    for tag, f in (('a', .3), ('b', .8)):
        s = put(B.scaffold(13 + lv * 2, 15 + lv, 0, 13 * f).obj(f'scaffold-treasury-{lv}-{tag}'), tx, ty, trot, tz)
        partial[f'treasury-{lv}', tag] = objs[f'treasury-{lv - 1}'] + [s] + ([cut(objs['treasury-1'][0], 5.5 * f, 'portal-' + tag)] if lv == 1 else [])

houses = []
for x, y, rot, seed in HOUSES:
    houses.append(put(B.house(seed).obj(f'house-{seed}'), x, y, rot))
for lv in range(1, 5):
    objs[f'village-{lv}'] = houses[:HOUSES_BY_LEVEL[lv - 1]]
objs['village-0'] = objs['castle-0'] = objs['dock-0'] = []
for lv in range(1, 5):
    new = list(zip(HOUSES, houses))[HOUSES_BY_LEVEL[lv - 2] if lv > 1 else 0:HOUSES_BY_LEVEL[lv - 1]]
    for tag, f in (('a', .3), ('b', .62)):
        group = []
        for (x, y, rot, _), o in new:
            H = top_of(o)
            group += [cut(o, H * f, o.name + tag), put(B.scaffold(9.5, 7.5, 0, H * f + 1, False).obj('scaffold-house'), x, y, rot)]
        partial[f'village-{lv}', tag] = objs[f'village-{lv - 1}'] + group

# Sembrados
for tag, grow in (('a', .22), ('b', .55), ('', 1)):
    group = []
    for x, y, w, d, rot, lv in ((-59, -12, 24, 13, 6, 1), (-35, -17, 5, 8, 6, 2)):
        o = B.wheat(w, d, lv, grow).obj(f'wheat-{lv}{tag}')
        for v in o.data.vertices:
            p = Matrix.Rotation(math.radians(rot), 4, 'Z') @ v.co + Vector((x, y, 0))
            v.co = (p.x, p.y, v.co.z + height(p.x, p.y))
        group.append(o)
    if tag:
        partial['fields', tag] = group
    else:
        objs['fields'] = group + [put(B.scarecrow().obj('scarecrow'), -56, -13, 10)]

VARIABLE = {o for g in (*objs.values(), *partial.values(), *plots.values()) for o in g}


def show(done, tag=None):
    """Muestra el reino con `done` obras terminadas y, si hay `tag`, la siguiente en curso."""
    levels = {'castle': 0, 'treasury': 0, 'village': 0, 'dock': 0}
    built = []
    for w in WORKS[:done]:
        if '-' in w:
            p, lv = w.split('-')
            levels[p] = int(lv)
        else:
            built.append(w)
    now = WORKS[done] if tag and done < len(WORKS) else None
    visible = set()
    for w in built:
        visible.update(objs[w])
    for p, lv in levels.items():
        if not (now and now.startswith(p + '-')):
            visible.update(objs[f'{p}-{lv}'])
    if now:
        visible.update(partial[now, tag])
    # Se marca el terreno de las próximas obras, no el de todas.
    for w, g in plots.items():
        if w in WORKS[done + 1:done + 5]:
            visible.update(g)
    for o in VARIABLE:
        o.hide_render = o not in visible
    PAVED.outputs[0].default_value = 1.0 if levels['village'] >= 3 else 0.0
    TRAILS.outputs[0].default_value = min(1, done * .3)
    SETTLED.outputs[0].default_value = min(1, done / 8)


# ---------- Luz, cámara y render ----------
world = bpy.data.worlds.new('sky')
scene.world = world
world.use_nodes = True
world.node_tree.nodes.clear()
n = Nodes(world.node_tree)
hdr = bpy.data.images.load(os.path.join(kit.ASSETS, 'sky.hdr'))
import numpy as np
W, H = hdr.size
px = np.empty(W * H * 4, dtype=np.float32)
hdr.pixels.foreach_get(px)
lum = px.reshape(H, W, 4)[:, :, :3].sum(2)
sun_u = (int(lum.argmax()) % W + .5) / W
SUN_AZ = math.atan2(-.8, -.62)  # el sol, detrás y a la izquierda de la cámara
rot = (0.5 - sun_u) * math.tau - SUN_AZ
vec = n('ShaderNodeMapping', {'Vector': n('ShaderNodeTexCoord').outputs['Generated'], 'Rotation': (0, 0, rot)}).outputs[0]
sky = n('ShaderNodeTexEnvironment', {'Vector': vec}, image=hdr).outputs[0]
# La cámara solo ve la franja del horizonte: se le muestra una parte más alta del cielo, con azul y nubes.
high = n('ShaderNodeMapping', {'Vector': vec, 'Location': (0, 0, .3), 'Scale': (1, 1, 2.5)}).outputs[0]
seen = n('ShaderNodeTexEnvironment', {'Vector': high}, image=hdr).outputs[0]
seen = n.mix(.3, n.mix(1.0, seen, (1.5, 1.5, 1.5, 1), 'MULTIPLY'), (.55, .78, 1.1, 1))
sky = n.mix(n('ShaderNodeLightPath').outputs['Is Camera Ray'], sky, seen)
n('ShaderNodeOutputWorld', {'Surface': n('ShaderNodeBackground', {'Color': sky, 'Strength': .85}).outputs[0]})

sun = bpy.data.lights.new('sun', 'SUN')
sun.energy, sun.color, sun.angle = 2.6, (1, .86, .68), math.radians(.8)
so = bpy.data.objects.new('sun', sun)
so.rotation_euler = Vector((.8, .62, -.72)).to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(so)

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
cam.data.clip_end = 20000
scene.collection.objects.link(cam)
scene.camera = cam


def aim(pos, target, lens):
    cam.location = pos
    cam.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens


def main_camera():
    pitch = math.radians(-10)
    aim((0, -160, 65), (0, -160 + math.cos(pitch), 65 + math.sin(pitch)), 37)


r = scene.render
kit.cycles(scene, args.samples, args.scale)
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = -.1

# Bruma con la distancia (el cielo, que queda al infinito, no se toca).
layer = scene.view_layers[0]
layer.use_pass_mist = True
world.mist_settings.start, world.mist_settings.depth, world.mist_settings.falloff = 170, 14000, 'LINEAR'
scene.use_nodes = True
t = scene.node_tree
t.nodes.clear()
rl = t.nodes.new('CompositorNodeRLayers')
cr = t.nodes.new('CompositorNodeValToRGB')
els = cr.color_ramp.elements
els[0].color, els[1].color = (0, 0, 0, 1), (0, 0, 0, 1)
els[1].position = 1
for p, v in ((.013, .13), (.054, .42), (.2, .75), (.98, .85)):
    e = els.new(p)
    e.color = (v, v, v, 1)
mix = t.nodes.new('CompositorNodeMixRGB')
mix.inputs[2].default_value = (.5, .66, .86, 1)
out = t.nodes.new('CompositorNodeComposite')
t.links.new(rl.outputs['Mist'], cr.inputs[0])
t.links.new(cr.outputs[0], mix.inputs[0])
t.links.new(rl.outputs['Image'], mix.inputs[1])
t.links.new(mix.outputs[0], out.inputs[0])

jobs = [f's{i:02d}{t}' for i in range(len(WORKS)) for t in 'ab'] + [f's{len(WORKS)}'] + ['p-' + w for w in WORKS]
only = [j for j in args.only.split(',') if j]
os.makedirs(args.out, exist_ok=True)

for j in only or jobs:
    if j[0] == 's':
        main_camera()
        r.resolution_x, r.resolution_y = 1600, 900
        show(int(j[1:3]), j[3:] or None)
    else:
        w = j[2:]
        show(WORKS.index(w) + 1)
        r.resolution_x = r.resolution_y = 400
        g = {'dock-2': fleet[0] + objs['dock-1'][:1], 'dock-3': fleet[0] + fleet[1] + fleet[2], 'fields': objs['fields']}.get(w, objs[w] if w.startswith('village') else objs[w][:1])
        if w.startswith('village'):
            g = g[:[2, 5, 9, 12][int(w[-1]) - 1]]
        P = [o.matrix_world @ Vector(cc) for o in g for cc in o.bound_box]
        lo, hi = Vector([min(p[i] for p in P) for i in range(3)]), Vector([max(p[i] for p in P) for i in range(3)])
        mid, rad = (lo + hi) / 2, (hi - lo).length / 2
        dist = rad * {'dock-1': 3.2, 'dock-2': 2.9, 'dock-3': 2.6, 'fields': 2.6}.get(w, 3.5)
        aim(mid + Vector((.22, -1, .34)).normalized() * dist, mid, 50 * 1.22)
    r.filepath = os.path.join(args.out, j + '.png')
    bpy.ops.render.render(write_still=True)
    print('LISTO', j, flush=True)
