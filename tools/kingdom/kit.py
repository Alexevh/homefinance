"""Piezas para construir: mallas con UV en metros, materiales fotográficos y formas básicas."""
import math, os, random
import bpy, bmesh
from mathutils import Matrix, Vector, noise

ASSETS = ''
MATS = {}


def ramp(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ---------- Materiales ----------

def image(tex, kind):
    img = bpy.data.images.load(os.path.join(ASSETS, 'tex', f'{tex}_{kind}.jpg'), check_existing=True)
    img.colorspace_settings.name = 'sRGB' if kind == 'diff' else 'Non-Color'
    return img


class Nodes:
    """Atajo para armar nodos: n('ShaderNodeX', prop=..., Entrada=valor o salida)."""

    def __init__(self, tree):
        self.t = tree

    def __call__(self, kind, inputs=None, **props):
        node = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(node, k, v)
        for k, v in (inputs or {}).items():
            sock = node.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, sock)
            else:
                sock.default_value = v
        return node

    def mix(self, fac, a, b, mode='MIX'):
        m = self('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        for i, v in ((0, fac), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, m.inputs[i])
            else:
                m.inputs[i].default_value = v
        return m.outputs[2]

    def math(self, op, a, b=0.0, clamp=False):
        m = self('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, m.inputs[i])
            else:
                m.inputs[i].default_value = v
        return m.outputs[0]

    def smooth(self, x, a, b):
        return self('ShaderNodeMapRange', {'Value': x, 'From Min': a, 'From Max': b}, interpolation_type='SMOOTHSTEP').outputs[0]


def new_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.node_tree.nodes.clear()
    MATS[name] = m
    n = Nodes(m.node_tree)
    return m, n


def finish(n, shader):
    n('ShaderNodeOutputMaterial', {'Surface': shader.outputs[0]})


def pbr(name, tex, size, tint=(1, 1, 1), sat=1.0, val=1.0, bump=1.0, rough=0.0):
    """Material con textura fotográfica; `size` es cuántos metros cubre una repetición."""
    _, n = new_mat(name)
    uv = n('ShaderNodeUVMap').outputs[0]
    v = n('ShaderNodeMapping', {'Vector': uv, 'Scale': (1 / size,) * 3}).outputs[0]
    col = n('ShaderNodeTexImage', {'Vector': v}, image=image(tex, 'diff')).outputs[0]
    col = n('ShaderNodeHueSaturation', {'Saturation': sat, 'Value': val, 'Color': col}).outputs[0]
    col = n.mix(1.0, col, (*tint, 1), 'MULTIPLY')
    # Manchas grandes: rompen la repetición y envejecen la superficie.
    pos = n('ShaderNodeNewGeometry').outputs['Position']
    stain = n('ShaderNodeTexNoise', {'Vector': pos, 'Scale': 0.35, 'Detail': 6.0}).outputs[0]
    shade = n('ShaderNodeMapRange', {'Value': stain, 'From Min': 0.3, 'From Max': 0.7, 'To Min': 0.72, 'To Max': 1.12}).outputs[0]
    col = n.mix(1.0, col, n('ShaderNodeCombineColor', {0: shade, 1: shade, 2: shade}).outputs[0], 'MULTIPLY')
    r = n('ShaderNodeTexImage', {'Vector': v}, image=image(tex, 'rough')).outputs[0]
    r = n.math('ADD', r, rough, True)
    nor = n('ShaderNodeNormalMap', {'Strength': bump, 'Color': n('ShaderNodeTexImage', {'Vector': v}, image=image(tex, 'nor')).outputs[0]}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', {'Base Color': col, 'Roughness': r, 'Normal': nor}))


def plain(name, color, rough=0.5, metal=0.0, emit=0.0, emit_color=None, bump=0.0):
    _, n = new_mat(name)
    inp = {'Base Color': (*color, 1), 'Roughness': rough, 'Metallic': metal, 'Emission Color': (*(emit_color or color), 1), 'Emission Strength': emit}
    if bump:
        h = n('ShaderNodeTexNoise', {'Vector': n('ShaderNodeNewGeometry').outputs['Position'], 'Scale': 3.0, 'Detail': 8.0}).outputs[0]
        inp['Normal'] = n('ShaderNodeBump', {'Strength': bump, 'Distance': 0.2, 'Height': h}).outputs[0]
    finish(n, n('ShaderNodeBsdfPrincipled', inp))


# ---------- Mallas ----------

class Kit:
    """Acumula caras con material y UV en metros, bajo una transformación."""

    def __init__(self):
        self.v, self.f, self.uv, self.m, self.mats = [], [], [], [], []
        self.M = Matrix()

    def at(self, x=0, y=0, z=0, rot=0, s=1):
        kit = self

        class Ctx:
            def __enter__(self):
                self.old = kit.M
                kit.M = kit.M @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rot), 4, 'Z') @ Matrix.Scale(s, 4)

            def __exit__(self, *_):
                kit.M = self.old
        return Ctx()

    def poly(self, pts, mat, uv=None):
        P = [self.M @ Vector(p) for p in pts]
        if uv is None:
            nor = (P[1] - P[0]).cross(P[2] - P[0])
            nor = nor.normalized() if nor.length > 1e-9 else Vector((0, 0, 1))
            u = Vector((0, 0, 1)).cross(nor)
            u = u.normalized() if u.length > 1e-3 else Vector((1, 0, 0))
            w = nor.cross(u)
            uv = [(p.dot(u), p.dot(w)) for p in P]
        i = len(self.v)
        self.v += P
        self.f.append(range(i, i + len(P)))
        self.uv += uv
        if mat not in self.mats:
            self.mats.append(mat)
        self.m.append(self.mats.index(mat))

    def box(self, x, y, z, w, d, h, mat, top=None):
        a, b, c, e = x - w / 2, x + w / 2, y - d / 2, y + d / 2
        t = z + h
        for pts in ([(a, c, z), (b, c, z), (b, c, t), (a, c, t)], [(b, c, z), (b, e, z), (b, e, t), (b, c, t)],
                    [(b, e, z), (a, e, z), (a, e, t), (b, e, t)], [(a, e, z), (a, c, z), (a, c, t), (a, e, t)]):
            self.poly(pts, mat)
        self.poly([(a, c, t), (b, c, t), (b, e, t), (a, e, t)], top or mat)
        self.poly([(a, e, z), (b, e, z), (b, c, z), (a, c, z)], mat)

    def beam(self, p, q, t, mat, t2=None):
        p, q = Vector(p), Vector(q)
        d = q - p
        side = d.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        up = side.cross(d).normalized()
        a, b = side * t / 2, up * (t2 or t) / 2
        A = [p - a - b, p + a - b, p + a + b, p - a + b]
        C = [x + d for x in A]
        for i in range(4):
            j = (i + 1) % 4
            self.poly([A[j], A[i], C[i], C[j]], mat)
        self.poly(A, mat)
        self.poly(C[::-1], mat)

    def cyl(self, x, y, z, r1, r2, h, mat, n=28, cap=None, a0=0.0, a1=math.tau):
        slant = math.hypot(h, r1 - r2)
        R = max(r1, r2)
        ring = [(math.cos(a0 + (a1 - a0) * i / n), math.sin(a0 + (a1 - a0) * i / n), (a1 - a0) * i / n * R) for i in range(n + 1)]
        for (c, s, u), (c2, s2, u2) in zip(ring, ring[1:]):
            pts = [(x + r1 * c, y + r1 * s, z), (x + r1 * c2, y + r1 * s2, z), (x + r2 * c2, y + r2 * s2, z + h), (x + r2 * c, y + r2 * s, z + h)]
            uv = [(u, 0), (u2, 0), (u2, slant), (u, slant)]
            if r2 < 1e-4:
                pts, uv = pts[:3], uv[:3]
            self.poly(pts, mat, uv)
        if r2 > 1e-4:
            self.poly([(x + r2 * c, y + r2 * s, z + h) for c, s, _ in ring[:-1]], cap or mat)

    def lathe(self, x, y, z, prof, mat, n=32):
        for (r1, z1), (r2, z2) in zip(prof, prof[1:]):
            for i in range(n):
                a, b = math.tau * i / n, math.tau * (i + 1) / n
                pts = [(x + r * math.cos(t), y + r * math.sin(t), z + zz) for r, zz, t in ((r1, z1, a), (r1, z1, b), (r2, z2, b), (r2, z2, a))]
                if r2 < 1e-4:
                    pts = pts[:3]
                elif r1 < 1e-4:
                    pts = [pts[0], pts[2], pts[3]]
                self.poly(pts, mat)

    def slab(self, a, b, c, d, t, mat, edge=None):
        """Losa inclinada de esquinas a-b (abajo) y c-d (arriba), con espesor hacia abajo."""
        q = [Vector(p) for p in (a, b, c, d)]
        n = (q[1] - q[0]).cross(q[2] - q[0]).normalized() * t
        low = [p - n for p in q]
        self.poly(q, mat)
        self.poly(low[::-1], edge or mat)
        for i in range(4):
            j = (i + 1) % 4
            self.poly([low[i], low[j], q[j], q[i]], edge or mat)

    def gable(self, x, y, z, w, d, h, roof, wall, ov=0.7, edge='beam'):
        """Techo a dos aguas con cumbrera a lo largo de x."""
        k = h / (d / 2)
        a, b, y0, y1, e = x - w / 2 - ov, x + w / 2 + ov, y - d / 2 - ov, y + d / 2 + ov, z - ov * k
        self.slab((a, y0, e + .3), (b, y0, e + .3), (b, y, z + h + .3), (a, y, z + h + .3), .3, roof, edge)
        self.slab((b, y1, e + .3), (a, y1, e + .3), (a, y, z + h + .3), (b, y, z + h + .3), .3, roof, edge)
        self.poly([(x + w / 2, y - d / 2, z), (x + w / 2, y + d / 2, z), (x + w / 2, y, z + h)], wall)
        self.poly([(x - w / 2, y + d / 2, z), (x - w / 2, y - d / 2, z), (x - w / 2, y, z + h)], wall)
        self.beam((a, y, z + h + .35), (b, y, z + h + .35), .35, edge)

    def hip(self, x, y, z, w, d, h, roof, ov=0.8, ridge=None):
        a, b, c, e = x - w / 2 - ov, x + w / 2 + ov, y - d / 2 - ov, y + d / 2 + ov
        r = (max(0, (w - d) / 2) if ridge is None else ridge / 2)
        p, q, t = (x - r, y, z + h), (x + r, y, z + h), z
        self.poly([(a, c, t), (b, c, t), q, p] if r else [(a, c, t), (b, c, t), p], roof)
        self.poly([(b, e, t), (a, e, t), p, q] if r else [(b, e, t), (a, e, t), p], roof)
        self.poly([(b, c, t), (b, e, t), q], roof)
        self.poly([(a, e, t), (a, c, t), p], roof)
        self.poly([(a, e, t), (b, e, t), (b, c, t), (a, c, t)], roof)

    # Aberturas sobre una pared que mira a -y, con la pared en y=0.
    def arch(self, x, z, w, h, mat, frame='trim', t=0.28, out=0.12, pointed=False):
        def outline(g):
            hw, top = w / 2 + g, z + h - w / 2
            pts = [(x - hw, z - g * .3), (x + hw, z - g * .3)]
            for i in range(9):
                a = math.pi * i / 8
                k = 1.45 if pointed else 1
                pts.append((x + hw * math.cos(a), top + hw * math.sin(a) * k))
            return pts
        big, small = outline(t), outline(0)
        self.poly([(px, -out, pz) for px, pz in big], frame)
        for (ax, az), (bx, bz) in zip(big, big[1:] + big[:1]):
            self.poly([(ax, 0.05, az), (bx, 0.05, bz), (bx, -out, bz), (ax, -out, az)], frame)
        self.poly([(px, -out - .02, pz) for px, pz in small], mat)

    def window(self, x, z, w, h, mat='glass', frame='beam'):
        self.box(x, 0, z - .15, w + .3, .3, h + .3, frame)
        self.box(x, -.1, z, w, .16, h, mat)
        self.box(x, -.15, z, .09, .12, h, frame)
        self.box(x, -.15, z + h / 2, w, .12, .09, frame)

    def flag(self, x, y, z, h, mat, w=3.2):
        self.cyl(x, y, z, .11, .08, h, 'iron', 6)
        n = 7
        for i in range(n):
            def p(j, k):
                u = j / n
                return (x + u * w, y + .28 * math.sin(u * 7) * u, z + h - k * (1.7 - u * .5) - .2 * u)
            self.poly([p(i, 1), p(i + 1, 1), p(i + 1, 0), p(i, 0)], mat)

    def crenels(self, p, q, z, t, mat, h=1.1, w=1.1):
        p, q = Vector((*p, 0)), Vector((*q, 0))
        L = (q - p).length
        n = max(2, round(L / (w * 1.9)))
        ang = math.degrees(math.atan2(q.y - p.y, q.x - p.x))
        for i in range(n):
            c = p.lerp(q, (i + .5) / n)
            with self.at(c.x, c.y, z, ang):
                self.box(0, 0, 0, w, t, h, mat)

    def tower(self, x, y, r, h, roof_h, wall='stone', roof='slate', flag=None, z=0, windows=2, gold=False, crown=True):
        self.cyl(x, y, z, r * 1.06, r, h, wall)
        self.cyl(x, y, z, r * 1.2, r * 1.08, h * .07, wall)
        self.cyl(x, y, z + h - .6, r, r + .7, .9, 'trim')
        self.cyl(x, y, z + h + .3, r + .7, r + .7, 1.0, wall)
        if crown:
            n = max(8, round(r * 3.4))
            for i in range(n):
                a = math.tau * i / n
                with self.at(x + (r + .45) * math.cos(a), y + (r + .45) * math.sin(a), z + h + 1.3, math.degrees(a) + 90):
                    self.box(0, 0, 0, .95, .5, .95, wall)
        if roof_h:
            self.cyl(x, y, z + h + 1.3, r * .84, r * .84, 1.6, wall)
            e = r * .84 + .75
            base = z + h + 2.7
            self.cyl(x, y, base, e, e * .62, roof_h * .33, roof)
            self.cyl(x, y, base + roof_h * .33, e * .62, 0, roof_h * .67, roof)
            self.cyl(x, y, base - .12, e, e, .14, 'gold' if gold else 'trim')
            self.lathe(x, y, base + roof_h - .5, [(0, 0), (.32, .3), (.32, .6), (0, 1)], 'gold')
            if flag:
                self.flag(x, y, base + roof_h + .2, 4.2, flag)
        for i in range(windows):
            for da in (-28, 22) if r > 3.4 else (-8,):
                a = math.radians(-90 + da + (i % 2) * 9)
                with self.at(x + r * 1.01 * math.cos(a), y + r * 1.01 * math.sin(a), 0, math.degrees(a) + 90):
                    self.arch(0, z + h * (.32 + .55 * i / max(1, windows)), .8, 2.3, 'glass')

    def obj(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], [list(f) for f in self.f])
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', [c for uv in self.uv for c in uv])
        for m in self.mats:
            me.materials.append(MATS[m])
        me.polygons.foreach_set('material_index', self.m)
        me.update()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        return o


def cut(o, z, name):
    """Copia de `o` construida solo hasta la altura z."""
    c = bpy.data.objects.new(name, o.data.copy())
    c.matrix_world = o.matrix_world
    bpy.context.scene.collection.objects.link(c)
    bm = bmesh.new()
    bm.from_mesh(c.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_outer=True)
    bm.to_mesh(c.data)
    bm.free()
    return c


def rock(name, size, mat, seed=0, rough=0.35, squash=0.0):
    """Peñasco: esfera deformada con ruido."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1)
    for v in bm.verts:
        p = v.co.normalized()
        d = 1 + rough * noise.fractal(p * 1.3 + Vector((seed, 0, 0)), 1, 2, 6) + .12 * abs(noise.noise(p * 4 + Vector((seed, 9, 0))))
        v.co = Vector((p.x * size[0], p.y * size[1], p.z * size[2])) * d
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(MATS[mat])
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


# ---------- Modelos y render ----------

def append(asset, names=None):
    """Trae objetos de un modelo de Poly Haven, sin enlazarlos a la escena."""
    path = os.path.join(ASSETS, 'mod', asset, asset + '.blend')
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = [o for o in src.objects if (o in names if names else True)]
    return list(dst.objects)


def cycles(scene, samples, scale):
    r, c = scene.render, scene.cycles
    r.engine = 'CYCLES'
    c.device = 'GPU'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = d.type == 'OPTIX'
    c.samples = samples
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO'
    c.max_bounces = 6
    c.transparent_max_bounces = 160
    c.sample_clamp_indirect = 4
    r.use_persistent_data = True
    r.image_settings.file_format = 'PNG'
    r.resolution_percentage = scale
