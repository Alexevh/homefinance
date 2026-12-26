"""Edificios del reino. Cada función dibuja en un Kit, con el frente hacia -y y el piso en z=0."""
import math, random
from kit import Kit


def door(b, w, h, wood='wood'):
    b.arch(0, 0, w, h, wood, t=.45, out=.25)
    for z in (.28, .62):
        b.box(0, -.3, h * z, w * .92, .06, .16, 'iron')


def wall(b, p, q, h, t=2.0):
    L = math.hypot(q[0] - p[0], q[1] - p[1])
    with b.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0, math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))):
        b.box(0, 0, 0, L, t * 1.25, h * .12, 'stone')
        b.box(0, 0, 0, L, t, h, 'stone')
        b.box(0, 0, h, L, t + .5, .35, 'trim')
        b.crenels((-L / 2, -t / 2 + .1), (L / 2, -t / 2 + .1), h + .35, .5, 'stone')
        b.crenels((-L / 2, t / 2 - .1), (L / 2, t / 2 - .1), h + .35, .5, 'stone')


def gate(b, w=11, h=13, banner='red'):
    b.box(0, 0, 0, w, 6, h, 'stone')
    b.box(0, 0, h, w + .8, 6.8, .5, 'trim')
    for y in (-3.1, 3.1):
        b.crenels((-w / 2, y), (w / 2, y), h + .5, .6, 'stone')
    with b.at(0, -3):
        door(b, 4.6, 7)
        for x in (-w * .34, w * .34):
            banner_cloth(b, x, h - 1.5, 1.5, 5.5, banner)
        for x in (-1.6, 1.6):
            b.arch(x, h - 4, .9, 2.4, 'glass')


def banner_cloth(b, x, z, w, h, mat):
    b.box(x, -.25, z, w + .5, .16, .16, 'iron')
    b.poly([(x - w / 2, -.3, z), (x - w / 2, -.36, z - h), (x, -.36, z - h - w * .5), (x + w / 2, -.36, z - h), (x + w / 2, -.3, z)][::1], mat)
    b.box(x, -.42, z - h * .55, w * .4, .05, w * .4, 'gold')


def castle(level):
    b = Kit()
    if level == 1:
        b.box(0, 2, 0, 15, 13, 4.5, 'stone')
        b.box(0, 2, 4.5, 13.6, 11.6, 9, 'planks')
        b.box(0, 2, 13.5, 16, 14, .6, 'beam')
        b.box(0, 2, 14.1, 15.4, 13.4, 4.4, 'planks')
        for x in (-6.8, -2.3, 2.3, 6.8):
            b.beam((x, -3.95, 4.5), (x, -3.95, 13.5), .5, 'beam')
        for s in (-1, 1):
            b.beam((s * 6.8, -4, 5), (s * 2.3, -4, 13), .4, 'beam')
            b.beam((s * 7.7, -4.75, 14.1), (s * 7.7, -4.75, 18.5), .5, 'beam')
        with b.at(0, -4.5):
            door(b, 3, 4)
            for x in (-4.4, 0, 4.4):
                b.window(x, 15.3, 1.3, 1.9)
            b.window(0, 8, 1.4, 2.2)
        b.hip(0, 2, 18.5, 15.4, 13.4, 8.5, 'tile', 1.2)
        b.flag(0, 2, 26.8, 5, 'red')
        rnd = random.Random(3)
        for i in range(120):
            a = math.tau * i / 120
            if abs(a - math.tau * .75) < .13:
                continue
            h = 4.6 + rnd.random() * .7
            x, y = 24 * math.cos(a), 2 + 17 * math.sin(a)
            b.cyl(x, y, -2, .55, .5, h + 2, 'log', 7)
            b.cyl(x, y, h, .5, 0, 1, 'log', 7)
        for x in (-3.3, 3.3):
            b.box(x, -15, -1, 2.4, 2.4, 9, 'planks')
            b.hip(x, -15, 8, 2.4, 2.4, 2.4, 'tile', .5)
        b.beam((-3, -15, 6.5), (3, -15, 6.5), .7, 'beam')
        with b.at(13, 4, 0, 25):
            cottage(b, 0, 'thatch')
        return b

    n = level
    kw, kd, kh = [(20, 16, 19), (22, 18, 23), (24, 19, 26)][n - 2]
    gold = n == 4
    roof = 'slate'
    # Torre del homenaje
    b.box(0, 4, 0, kw * 1.05, kd * 1.05, 2, 'stone')
    b.box(0, 4, 0, kw, kd, kh, 'stone')
    b.box(0, 4, kh, kw + .9, kd + .9, .5, 'trim')
    for y in (4 - kd / 2, 4 + kd / 2):
        b.crenels((-kw / 2, y), (kw / 2, y), kh + .5, .6, 'stone')
    b.hip(0, 4, kh + .5, kw - 2.6, kd - 2.6, 9, roof, .3)
    with b.at(0, 4 - kd / 2):
        b.arch(0, 11, 3, 6, 'glass', t=.4, pointed=True)
        for x in (-kw * .24, kw * .24):
            b.arch(x, 11, 1.5, 4.4, 'glass')
            b.arch(x, 4.5, 1.2, 3.2, 'glass')
        if n == 2:
            door(b, 4.4, 6.6)
        if n > 2:
            for x in (-kw * .38, kw * .38):
                banner_cloth(b, x, kh - 3, 1.8, 7, 'red')
    for s in (-1, 1):
        b.tower(s * (kw / 2 + .5), 4 - kd / 2, 4, kh + 4, 12, flag='red', windows=3, gold=gold)
    if n == 2:
        for s in (-1, 1):
            wall(b, (s * 14, -2), (s * 25, 2), 8)
            b.tower(s * 26, 3, 3, 10, 0, windows=1)
        return b

    b.tower(0, 9, 5.6, [38, 41][n - 3], [14, 16][n - 3], flag='red', windows=5, gold=gold)
    for s in (-1, 1):
        b.tower(s * (kw / 2 + 1), 4 + kd / 2, 3.4, kh + 9, 11, windows=3, gold=gold)
        # Alas laterales
        b.box(s * 18, 8, 0, 12, 11, 13, 'stone')
        b.gable(s * 18, 8, 13, 12, 11, 6, roof, 'stone', .5)
        with b.at(s * 18, 2.5):
            for x in (-3.4, 0, 3.4):
                b.arch(x, 5.5, 1.3, 4, 'glass')
    X, F, R = 30, -15, 17
    for p, q in (((-X, F), (-5, F)), ((5, F), (X, F)), ((-X, F), (-X, R)), ((X, F), (X, R)), ((-X, R), (X, R))):
        wall(b, p, q, 10)
    with b.at(0, F - 1):
        gate(b, 11, 14)
    for s in (-1, 1):
        b.tower(s * 6.4, F - 2, 2.9, 16.5, 8, flag='red' if gold else None, windows=2, gold=gold)
        b.tower(s * X, F, 4, 14.5, 9.5, flag='red', windows=2, gold=gold)
        b.tower(s * X, R, 3.6, 14, 9, windows=2, gold=gold)
    if gold:
        for s in (-1, 1):
            b.tower(s * 7.2, 4, 2.3, 34, 10, flag='red', windows=3, gold=True)
            b.tower(s * 24.5, 11, 3, 25, 11, flag='red', windows=3, gold=True)
            b.tower(s * 18, F, 2.4, 13.5, 7.5, windows=1, gold=True)
        with b.at(0, 4 - kd / 2 - .15):
            for i in range(12):  # rosetón
                a = math.tau * i / 12
                b.beam((0, -.2, 21), (2.4 * math.cos(a), -.2, 21 + 2.4 * math.sin(a)), .16, 'gold')
                a2 = math.tau * (i + 1) / 12
                b.beam((2.5 * math.cos(a), -.2, 21 + 2.5 * math.sin(a)), (2.5 * math.cos(a2), -.2, 21 + 2.5 * math.sin(a2)), .4, 'gold')
                b.poly([(0, -.1, 21), (2.5 * math.cos(a), -.1, 21 + 2.5 * math.sin(a)), (2.5 * math.cos(a2), -.1, 21 + 2.5 * math.sin(a2))], 'glow')
    return b


ROOFS = ['tile', 'thatch', 'tile2', 'shingle']


def cottage(b, seed, roof=None):
    """Casa con base de piedra y entramado de madera. Las de semilla impar tienen piso alto."""
    r = random.Random(seed)
    roof = roof or ROOFS[seed % 4]
    tall = seed % 2 == 1
    w, d = 8.5 + r.random() * 1.6, 6.8 + r.random()
    b.box(0, 0, -1, w + .3, d + .3, 1.7, 'stone')
    H = 3.7
    base = 'stone' if tall else 'plaster'
    b.box(0, 0, .7, w, d, H, base)
    z = .7 + H
    def timber(z0, h, ww, dd):
        y = -dd / 2 - .02
        n = 4
        for i in range(n + 1):
            x = -ww / 2 + ww * i / n
            b.box(x, y, z0, .3, .22, h, 'beam')
        for zz in (z0, z0 + h - .28):
            b.box(0, y, zz, ww, .24, .28, 'beam')
        for i in (0, n - 1):
            x = -ww / 2 + ww * i / n
            x2 = x + ww / n
            b.beam((x, y, z0 + .1), (x2, y, z0 + h - .1) if i == 0 else (x2, y, z0 + h - .1), .2, 'beam')
        for s in (-1, 1):
            for yy in (-dd / 2, 0, dd / 2):
                b.box(s * (ww / 2 + .02), yy, z0, .22, .3, h, 'beam')
            b.box(s * (ww / 2 + .02), 0, z0 + h - .28, .24, dd, .28, 'beam')
            b.beam((s * (ww / 2 + .03), -dd / 2, z0), (s * (ww / 2 + .03), 0, z0 + h), .2, 'beam')
    if tall:
        b.box(0, 0, z, w + .9, d + .9, .3, 'beam')
        z += .3
        b.box(0, 0, z, w + .7, d + .7, 3.2, 'plaster')
        timber(z, 3.2, w + .7, d + .7)
        with b.at(0, -(d + .7) / 2):
            for x in (-w * .27, w * .02, w * .29):
                b.window(x, z + 1, 1, 1.35)
        z += 3.2
    else:
        timber(.7, H, w, d)
    ww, dd = (w + .7, d + .7) if tall else (w, d)
    b.gable(0, 0, z, ww, dd, 4.6, roof, 'plaster', .75)
    with b.at(0, -d / 2):
        b.box(-w * .12, -.12, .7, 1.5, .25, 2.5, 'wood')
        b.box(-w * .12, -.6, 0, 1.9, 1.2, .5, 'trim')
        b.window(w * .28, 1.7, 1.25, 1.35)
        b.window(-w * .37, 1.7, .9, 1.2)
    with b.at(ww / 2, 0, 0, 90):
        b.window(0, z + 1, .9, 1.2)
        b.window(1.4, 1.7, 1, 1.2)
    b.box(w * .28, 1.2, z + .5, 1.2, 1.2, 6, 'stone')
    b.box(w * .28, 1.2, z + 6.5, 1.5, 1.5, .3, 'trim')


def house(seed):
    b = Kit()
    cottage(b, seed)
    return b


def fountain():
    b = Kit()
    # Plaza empedrada con bancos y faroles
    b.cyl(0, 0, -2, 8.6, 8.6, 2.12, 'trim', 48)
    b.cyl(0, 0, .12, 8.1, 8.1, .06, 'cobble', 48)
    for i in range(6):
        a = 60 * i + 30
        with b.at(0, 0, .18, a):
            b.box(0, -7.1, .45, 2.4, .7, .14, 'planks')
            for s in (-.9, .9):
                b.box(s, -7.1, 0, .25, .6, .45, 'trim')
            if i % 2 == 0:
                b.box(3.7, -6.6, 0, .18, .18, 3.4, 'iron')
                b.box(3.7, -6.6, 3.4, .5, .5, .7, 'glow')
                b.hip(3.7, -6.6, 4.1, .5, .5, .4, 'iron', .1)
    b.cyl(0, 0, -.6, 5.6, 5.6, .9, 'trim', 40)
    b.lathe(0, 0, .3, [(4.7, 0), (4.7, 1.3), (4.9, 1.5), (4.3, 1.5), (4.2, .5)], 'marble', 40)
    b.cyl(0, 0, .3, 4.25, 4.25, .95, 'poolwater', 40)
    b.lathe(0, 0, .3, [(1.2, 0), (.8, 1), (.55, 2.4), (.8, 2.9), (2.5, 3.6), (2.6, 3.9), (2.3, 3.8), (2.25, 3.6)], 'marble')
    b.cyl(0, 0, 3.6, 2.28, 2.28, .42, 'poolwater')
    b.lathe(0, 0, 4, [(.6, 0), (.35, .8), (.4, 1.6), (1.2, 2.1), (1.25, 2.3), (1, 2.25)], 'marble')
    b.lathe(0, 0, 6.1, [(.5, 0), (.5, .3), (.2, .9), (.42, 1.4), (0, 2)], 'gold')
    for r0, z0, r1, n in ((2.4, 4.1, 3.6, 18), (1.15, 6.3, 1.9, 12)):
        for i in range(n):
            a = math.tau * i / n
            prev = None
            for k in range(7):
                t = k / 6
                rr = r0 + (r1 - r0) * t
                p = (rr * math.cos(a), rr * math.sin(a), z0 + .5 * t - (z0 - (1.3 if z0 < 5 else 4) + .5) * t * t)
                if prev:
                    b.beam(prev, p, .055, 'spray')
                prev = p
    return b


def granary():
    b = Kit()
    b.box(0, 0, -1, 15.4, 10.4, 2, 'stone')
    b.box(0, 0, 1, 15, 10, 5.5, 'planks')
    for x in (-7.5, -3.7, 3.7, 7.5):
        b.box(x, -5.05, 1, .45, .3, 5.5, 'beam')
    b.box(0, -5.05, 6.2, 15.3, .35, .4, 'beam')
    b.gable(0, 0, 6.5, 15, 10, 6, 'thatch', 'planks', 1)
    # Hastial central con portón
    b.box(0, -5.4, 1, 6, 1.6, 6.5, 'planks')
    with b.at(0, -4.4, 0, 90):
        b.gable(0, 0, 7.5, 3.6, 6, 3.4, 'thatch', 'planks', .6)
    with b.at(0, -6.2):
        door(b, 3.6, 5)
        b.window(0, 6.7, 1.2, 1.2)
    with b.at(0, -5):
        for x in (-5.6, 5.6):
            b.window(x, 3, 1.2, 1.4)
    # Silo
    b.cyl(11, 1, -1, 3.2, 3.1, 11.5, 'stone')
    b.cyl(11, 1, 10.5, 4, 0, 5.5, 'thatch')
    with b.at(11, -2.2):
        b.arch(0, 0, 1.4, 2.6, 'wood')
    for x, y in ((-10, -5), (-10.6, -2.8), (-9.4, -3.6), (6.5, -7.5), (8, -7)):
        b.cyl(x, y, 0, .8, .8, 1.6, 'hay', 14)
    return b


def market():
    b = Kit()
    b.box(0, 3.5, -.6, 13, 7.6, 1, 'stone')
    b.box(0, 3.5, .4, 12, 6.6, 4, 'plaster')
    for x in (-6, -3, 0, 3, 6):
        b.box(x, .18, .4, .35, .3, 4, 'beam')
    b.box(0, .15, 4.1, 12.3, .35, .35, 'beam')
    b.gable(0, 3.5, 4.4, 12, 6.6, 4.6, 'tile', 'plaster', .8)
    with b.at(0, .15):
        for x in (-4.5, -1.5, 1.5, 4.5):
            b.window(x, 1.6, 1.4, 1.6)
    b.box(0, 3.5, 8.5, 2, 2, 3, 'planks')
    b.hip(0, 3.5, 11.5, 2, 2, 2.6, 'tile', .5)
    rnd = random.Random(4)
    for i, (x, y, rot, c) in enumerate(((-7, -4.6, 8, 'red'), (0, -5.2, 0, 'blue'), (7, -4.6, -8, 'green'), (-11.5, 0, 50, 'yellow'), (11.5, 0, -50, 'red'))):
        with b.at(x, y, 0, rot):
            for px in (-2.3, 2.3):
                b.box(px, -1.4, 0, .18, .18, 2.7, 'beam')
                b.box(px, 1.4, 0, .18, .18, 3.7, 'beam')
            for k in range(8):
                x0 = -2.7 + 5.4 * k / 8
                m = c if k % 2 else 'cloth'
                b.slab((x0, -2.1, 2.6), (x0 + .675, -2.1, 2.6), (x0 + .675, 1.6, 3.9), (x0, 1.6, 3.9), .06, m)
                b.poly([(x0, -2.1, 2.1), (x0 + .675, -2.1, 2.1), (x0 + .675, -2.1, 2.6), (x0, -2.1, 2.6)], m)
            b.box(0, -.8, 0, 4.4, 1.3, 1.1, 'planks')
            for k in range(4):
                gx = -1.65 + k * 1.1
                b.box(gx, -.8, 1.1, .95, 1.1, .3, 'wood')
                m = rnd.choice(['fruit1', 'fruit2', 'fruit3', 'hay'])
                for q in range(12):
                    b.lathe(gx + rnd.uniform(-.35, .35), -.8 + rnd.uniform(-.4, .4), 1.35 + rnd.random() * .15, [(0, 0), (.13, .08), (.13, .18), (0, .26)], m, 6)
    return b


def dock():
    b = Kit()
    # Depósito en la orilla y muelle hacia +x
    with b.at(-9, 3, 0, 0):
        b.box(0, 0, -1, 8.4, 7, 1.6, 'stone')
        b.box(0, 0, .6, 8, 6.6, 4, 'planks')
        b.gable(0, 0, 4.6, 8, 6.6, 3.8, 'shingle', 'planks', .7)
        with b.at(0, -3.3):
            door(b, 2.6, 3.4)
            b.window(-2.8, 2, 1, 1.2)
            b.window(2.8, 2, 1, 1.2)
    z = .2
    for x0, x1, y0, y1 in ((-5, 17, -5.5, -1.5), (12, 17, -14, 8)):
        n = round((x1 - x0) / .55) if y1 - y0 < x1 - x0 else round((y1 - y0) / .55)
        for i in range(n):
            if y1 - y0 < x1 - x0:
                b.box(x0 + (i + .5) * (x1 - x0) / n, (y0 + y1) / 2, z, .48, y1 - y0, .2, 'planks')
            else:
                b.box((x0 + x1) / 2, y0 + (i + .5) * (y1 - y0) / n, z, x1 - x0, .48, .2, 'planks')
        for x in [x0 + .3] + [x0 + k * 3.6 for k in range(1, int((x1 - x0) / 3.6) + 1)]:
            for y in [y0 + .2] + [y0 + k * 3.6 for k in range(1, int((y1 - y0) / 3.6) + 1)]:
                b.cyl(x, y, -5, .28, .28, 6.2, 'log', 9)
    for x, y in ((-2, -5.2), (12.4, 7.6), (16.6, -13.6)):
        b.box(x, y, z, .2, .2, 4, 'beam')
        b.box(x + .4, y, z + 3.8, 1, .12, .12, 'iron')
        b.box(x + .8, y, z + 3.1, .4, .4, .6, 'glow')
    return b


def forge():
    b = Kit()
    b.box(0, 0, -1, 11.4, 8.4, 1.5, 'stone')
    b.box(1.5, 0, .5, 8, 8, 4.4, 'stone')
    b.gable(.5, 0, 4.9, 11, 8, 4.8, 'slate2', 'planks', .7)
    for y in (-3.7, 3.7):
        b.box(-4.8, y, .5, .45, .45, 4.4, 'beam')
    b.box(-4.8, 0, 4.6, .45, 8, .4, 'beam')
    b.box(3.4, 1.5, 0, 2.6, 2.6, 13, 'stone')
    b.box(3.4, 1.5, 13, 3.1, 3.1, .5, 'trim')
    with b.at(1.5, -4):
        b.arch(-1.3, .5, 2.8, 3.2, 'fire', t=.5, out=.3)
        b.window(2.2, 2.2, 1.2, 1.3)
    b.box(-3.2, -5, 0, 1, 1, .8, 'log')
    b.box(-3.2, -5, .8, 1.6, .55, .5, 'iron')
    b.beam((-4, -5, 1.15), (-4.7, -5, 1.2), .3, 'iron')
    b.box(-1.2, 0, .5, 2.5, 2, 1.6, 'stone')
    b.box(-1.2, 0, 2.1, 2, 1.5, .15, 'fire')
    for i in range(5):
        b.beam((-6.2 + i * .35, -3.4, 0), (-6 + i * .35, -3, 2.6), .09, 'iron')
    for i in range(9):
        b.beam((6.8 + (i % 3) * .55 + (i // 3) * .27, -4, .3 + (i // 3) * .45), (6.8 + (i % 3) * .55 + (i // 3) * .27, 0, .3 + (i // 3) * .45), .45, 'log')
    return b


def beacon():
    b = Kit()
    b.cyl(0, 0, -1.5, 6.4, 6, 2.2, 'stone', 36)
    H, r1, r2 = 24, 4.2, 2.9
    for i in range(6):
        t0, t1 = i / 6, (i + 1) / 6
        b.cyl(0, 0, .7 + H * t0, r1 + (r2 - r1) * t0, r1 + (r2 - r1) * t1, H / 6, 'plaster' if i % 2 == 0 else 'redpaint', 36)
    z = .7 + H
    b.lathe(0, 0, z - 1, [(2.9, 0), (4.1, .9), (4.1, 1.3), (0, 1.3)], 'trim')
    for i in range(16):
        a = math.tau * i / 16
        b.box(3.85 * math.cos(a), 3.85 * math.sin(a), z + .3, .1, .1, 1.2, 'iron')
        a2 = math.tau * (i + 1) / 16
        for zz in (.9, 1.45):
            b.beam((3.85 * math.cos(a), 3.85 * math.sin(a), z + zz), (3.85 * math.cos(a2), 3.85 * math.sin(a2), z + zz), .09, 'iron')
    b.cyl(0, 0, z + .3, 1.2, 1.2, 3, 'glow', 16)
    for i in range(10):
        a = math.tau * i / 10
        b.box(2.1 * math.cos(a), 2.1 * math.sin(a), z + .3, .16, .16, 3.2, 'iron')
    b.lathe(0, 0, z + 3.4, [(2.7, 0), (2.5, .5), (1.6, 1.7), (.4, 2.5), (.3, 3), (.45, 3.3), (0, 4)], 'copper')
    with b.at(0, -4.2):
        b.arch(0, .5, 1.7, 3.2, 'wood')
    for k in (.35, .55, .76):
        with b.at(0, -(r1 + (r2 - r1) * k)):
            b.arch(0, .7 + H * k, .9, 1.9, 'glass')
    with b.at(7.5, 1.5, 0, 0, .8):
        cottage(b, 2, 'tile2')
    return b


def gatehouse():
    b = Kit()
    gate(b, 9, 9.5)
    for s in (-1, 1):
        b.tower(s * 6, -.6, 2.8, 11, 6.5, flag='red', windows=2)
        wall(b, (s * 8.5, 0), (s * 12.5, 0), 6)
        b.tower(s * 13.4, 0, 1.9, 7.5, 0, windows=1)
    return b


def library():
    b = Kit()
    for i in range(5):
        b.box(0, 0 - i * -.35, -1 if i == 0 else i * .4, 27 - i * .9, 17 - i * .9, 1.4 if i == 0 else .4, 'trim')
    b.box(0, 1.5, 2, 24, 12, 8, 'marble')
    b.box(0, 1.5, 10, 25, 13, .9, 'trim')
    b.box(0, 1.5, 10.9, 23, 11, 1, 'marble')
    # Pórtico
    for i in range(6):
        x = -6.2 + i * 2.48
        b.cyl(x, -6, 2, .72, .6, 7.4, 'marble', 18)
        b.box(x, -6, 2, 1.7, 1.7, .4, 'trim')
        b.box(x, -6, 9.2, 1.6, 1.6, .5, 'trim')
    b.box(0, -5.4, 9.7, 15.4, 3.4, 1.3, 'trim')
    with b.at(0, -3.6, 0, 90):
        b.gable(0, 0, 11, 6.6, 15, 3.4, 'copper', 'marble', .4, 'trim')
    b.box(0, -5.7, 2, 15, 3, .1, 'trim')
    with b.at(0, -4.5):
        door(b, 2.6, 5.2)
        for x in (-9.3, 9.3):
            b.arch(x, 3.6, 2, 4.8, 'glass')
        for x in (-4.4, 4.4):
            b.arch(x, 3.4, 1.6, 4.2, 'glass')
    for s in (-1, 1):
        with b.at(s * 12, 1.5, 0, 90 * s):
            for x in (-3.4, 0, 3.4):
                b.arch(x, 3.6, 1.7, 4.8, 'glass')
    # Cúpula
    b.cyl(0, 2, 11.5, 5.8, 5.8, 1, 'trim', 40)
    b.cyl(0, 2, 12.5, 5, 5, 3.8, 'marble', 40)
    for i in range(16):
        a = math.tau * i / 16
        with b.at(5 * math.cos(a), 2 + 5 * math.sin(a), 0, math.degrees(a) + 90):
            b.arch(0, 13, .9, 2.7, 'glass', t=.2)
    b.cyl(0, 2, 16.3, 5.6, 5.6, .6, 'trim', 40)
    b.lathe(0, 2, 16.9, [(5.3 * math.cos(t * math.pi / 24), 5.6 * math.sin(t * math.pi / 24)) for t in range(0, 12)] + [(.9, 5.55)], 'copper', 48)
    b.cyl(0, 2, 22.4, .9, .9, 1.6, 'marble', 12)
    b.lathe(0, 2, 24, [(1.1, 0), (.8, .7), (.15, 1.2), (.3, 1.6), (0, 2.6)], 'gold')
    return b


def arcane():
    b = Kit()
    b.cyl(0, 0, -1.5, 7, 6.2, 3, 'darkstone', 30)
    b.cyl(0, 0, 1.5, 4.6, 3.5, 21, 'darkstone', 30)
    for z, r in ((8, 4.5), (15, 4.1)):
        b.cyl(0, 0, z, r, r, .5, 'trim', 30)
    b.cyl(0, 0, 22, 3.5, 5.2, 1.8, 'trim', 30)
    b.cyl(0, 0, 23.8, 5, 5, 5, 'darkstone', 30)
    for i in range(10):
        a = math.tau * i / 10
        with b.at(5 * math.cos(a), 5 * math.sin(a), 0, math.degrees(a) + 90):
            b.arch(0, 24.4, 1.2, 3.4, 'arcane', pointed=True)
    b.cyl(0, 0, 28.8, 6, 3.2, 4, 'violet', 30)
    b.cyl(0, 0, 32.8, 3.2, 0, 11, 'violet', 30)
    b.lathe(0, 0, 43.3, [(0, 0), (.5, .7), (0, 2.6)], 'arcane', 6)
    b.tower(6.4, -.5, 2.1, 13.5, 8, wall='darkstone', roof='violet', windows=2, crown=False)
    b.beam((3, -.3, 11.5), (6, -.5, 11.5), 1.7, 'darkstone')
    with b.at(0, -4.7):
        b.arch(0, 1.3, 2.2, 4, 'wood', t=.4, pointed=True)
    for z in (10, 17):
        with b.at(0, -4.1):
            b.arch(0, z, 1.1, 3, 'arcane', pointed=True)
    for x, y, z, s in ((-8, -2, 7, 1.3), (-7.4, 1, 17, 1), (8.4, -1.5, 25, 1.2), (-8.6, 0, 27, .8), (9.5, -3, 4.5, 1)):
        b.lathe(x, y, z, [(0, 0), (.6 * s, 1.1 * s), (0, 3 * s)], 'arcane', 6)
    return b


def treasury(level):
    """Entrada a la cámara del tesoro; el peñasco se agrega aparte."""
    b = Kit()
    w = [4, 5.2, 6.6, 7.6][level - 1]
    h = w * 1.25
    y = -[7.0, 8.9, 10.6, 11.6][level - 1]
    rnd = random.Random(level)
    with b.at(0, y):
        b.box(0, 2, -3, w + 6, 8, 3.3, 'trim')
        # Dovelas de piedra alrededor de la boca
        for i in range(13):
            a = math.pi * i / 12
            with b.at(0, 0):
                cx, cz = (w / 2 + .55) * math.cos(a), h - w / 2 + (w / 2 + .55) * math.sin(a)
                b.beam((cx, -.5, cz), (cx, 2.5, cz), 1.05, 'stone')
        for s in (-1, 1):
            b.box(s * (w / 2 + .6), 1, 0, 1.3, 3, h - w / 2, 'stone')
        if level == 1:
            b.arch(0, .3, w, h, 'wood', t=.1, out=-.6)
            for z in (1.3, 3):
                b.box(0, .45, z, w * .9, .1, .3, 'iron')
        else:
            b.arch(0, .3, w, h, 'dragonglow' if level == 4 else 'goldglow', t=.05, out=-1.2)
            n = [0, 0, 220, 520, 1100][level]
            for i in range(n):
                R = w * .55 * math.sqrt(rnd.random())
                a = rnd.random() * math.tau
                k = max(0, 1 - R / (w * .55))
                b.cyl(R * math.cos(a), .2 + .7 * R * math.sin(a), .3 + k * w * .44 * rnd.random() ** .15, .2, .2, .07, 'gold', 8)
            b.cyl(0, .5, .2, w * .52, .3, w * .42, 'goldpile', 24)
            for s in (-1, 1):
                b.cyl(s * (w / 2 + 2), -.6, 0, .22, .3, 2.4, 'iron', 8)
                b.lathe(s * (w / 2 + 2), -.6, 2.4, [(.2, 0), (.6, .5)], 'iron', 10)
                b.lathe(s * (w / 2 + 2), -.6, 2.6, [(.5, 0), (.4, .6), (0, 1.5)], 'fire', 8)
        if level >= 3:
            # Puerta acorazada, abierta
            with b.at(-w / 2 - .4, -1.2, h * .47, -62):
                R = w * .5
                for (r1, r2, t0, m) in ((R, R, -.35, 'steel'), (R * .8, R * .8, -.5, 'iron'), (R * .3, R * .3, -.7, 'gold')):
                    for i in range(28):
                        a, a2 = math.tau * i / 28, math.tau * (i + 1) / 28
                        p, q = (r1 * math.cos(a) - R, r1 * math.sin(a)), (r1 * math.cos(a2) - R, r1 * math.sin(a2))
                        b.poly([(p[0], .35, p[1]), (q[0], .35, q[1]), (q[0], t0, q[1]), (p[0], t0, p[1])], m)
                        b.poly([(-R, t0, 0), (p[0], t0, p[1]), (q[0], t0, q[1])], m)
                        b.poly([(-R, .35, 0), (q[0], .35, q[1]), (p[0], .35, p[1])], m)
                for i in range(6):
                    a = math.tau * i / 6
                    b.beam((-R, -.65, 0), (-R + R * .7 * math.cos(a), -.65, R * .7 * math.sin(a)), .28, 'gold')
        if level == 4:
            W = w / 2 + 3.6
            for s in (-1, 1):
                for yy in (-1.5, 1.5):
                    b.box(s * W, yy, 0, 2, 2, .8, 'trim')
                    b.cyl(s * W, yy, .8, .8, .68, h - .4, 'marble', 18)
                    b.box(s * W, yy, h + .4, 2, 2, .5, 'gold')
                b.lathe(s * (W + 3), -1.5, 0, [(1, 0), (1, 1.2), (.5, 1.4), (.7, 3), (.95, 4.4), (.35, 5), (.5, 5.6), (0, 6.2)], 'gold', 16)
            b.box(0, 0, h + .9, 2 * W + 2.4, 5, 1.3, 'marble')
            with b.at(0, 0, 0, 90):
                b.gable(0, 0, h + 2.2, 5, 2 * W + 2, 3.2, 'gold', 'marble', .3, 'gold')
            b.lathe(0, -1, h + 5.6, [(1.7, 0), (1.9, 1.4), (1.3, 1.2), (0, 1.3)], 'gold')
            for i in range(8):
                a = math.tau * i / 8
                b.cyl(1.8 * math.cos(a), -1 + 1.8 * math.sin(a), h + 6.8, .4, 0, 1.6, 'gold', 6)
    return b


def plot(w, d):
    """Terreno reservado: estacas, soga y cartel."""
    b = Kit()
    pts = [(-w / 2, -d / 2), (0, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (0, d / 2), (-w / 2, d / 2)]
    for (x, y), (x2, y2) in zip(pts, pts[1:] + pts[:1]):
        b.cyl(x, y, -.6, .17, .14, 2.1, 'log', 7)
        m = ((x + x2) / 2, (y + y2) / 2, .85)
        b.beam((x, y, 1.25), m, .09, 'rope')
        b.beam(m, (x2, y2, 1.25), .09, 'rope')
    for x in (-1, 1):
        b.box(x, -d / 2 + 1, -.5, .25, .25, 3.6, 'beam')
    b.box(0, -d / 2 + .85, 1.7, 3.2, .16, 1.7, 'planks')
    supplies(b, w * .22, d * .15)
    return b


def supplies(b, x, y):
    with b.at(x, y, 0, 25):
        for i in range(6):
            k = (i % 3) if i < 3 else (i - 3) % 2 + .5
            b.beam((-2, k * .5, .25 + (i >= 3) * .43), (2, k * .5, .25 + (i >= 3) * .43), .46, 'log')
        rnd = random.Random(1)
        for i in range(7):
            b.box(-3.6 + (i % 3) * .95, 2.4 + (i // 3) * .1, (i // 3) * .55, .88, .7, .53, 'stone')


def scaffold(w, d, z0, z1, crane=True):
    """Andamio alrededor de una base w×d, entre z0 y z1."""
    b = Kit()
    w, d = w + 2, d + 2
    per = [((-w / 2, -d / 2), (w / 2, -d / 2)), ((w / 2, -d / 2), (w / 2, d / 2)), ((-w / 2, d / 2), (-w / 2, -d / 2))]
    levels = max(1, round((z1 - z0) / 3))
    for p, q in per:
        L = math.hypot(q[0] - p[0], q[1] - p[1])
        n = max(1, round(L / 3.6))
        for i in range(n + 1):
            x, y = p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n
            b.cyl(x, y, z0 - 2, .13, .11, z1 - z0 + 3.4, 'log', 6)
            if i < n:
                x2, y2 = p[0] + (q[0] - p[0]) * (i + 1) / n, p[1] + (q[1] - p[1]) * (i + 1) / n
                k = i % levels
                b.beam((x, y, z0 + (z1 - z0) * k / levels), (x2, y2, z0 + (z1 - z0) * (k + 1) / levels), .12, 'log')
        for k in range(1, levels + 1):
            z = z0 + (z1 - z0) * k / levels
            b.beam((*p, z), (*q, z), 1.15, 'planks', .13)
            b.beam((*p, z + 1), (*q, z + 1), .1, 'log')
    b.beam((-w / 2 + 1, -d / 2 - 1.3, z0), (-w / 2 + 2, -d / 2 - .4, z0 + (z1 - z0) / levels), .1, 'log')
    if crane:
        x, y = w / 2 + 1.6, -d / 2 + 1
        H = z1 + 5
        b.box(x, y, z0 - 1, .5, .5, H - z0 + 1, 'beam')
        b.beam((x + 1.5, y, H - .4), (x - 6, y, H + 2), .4, 'beam')
        b.beam((x, y, H - 3), (x - 2.6, y, H + .8), .28, 'beam')
        b.beam((x - 5.8, y, H + 1.9), (x - 5.8, y, H - 3), .07, 'rope')
        b.box(x - 5.8, y, H - 4, 1.3, .9, 1, 'stone')
    supplies(b, -w * .2, -d / 2 - 4)
    return b


def rowboat():
    b = Kit()
    n = 8
    def side(i, s, k):
        t = -1 + 2 * i / n
        w = 1.05 * math.sqrt(max(0, 1 - t * t)) * k
        return (t * 3 * (.8 + .2 * k), s * w, .25 + .55 * k + .3 * t * t * k)
    for i in range(n):
        for s in (-1, 1):
            q = [side(i, s, 1), side(i + 1, s, 1), side(i + 1, s, .3), side(i, s, .3)]
            b.poly(q if s > 0 else q[::-1], 'planks')
            b.beam(side(i, s, 1), side(i + 1, s, 1), .13, 'beam')
        b.poly([side(i, -1, .3), side(i + 1, -1, .3), side(i + 1, 1, .3), side(i, 1, .3)], 'planks')
    for x in (-1.2, 1):
        b.box(x, 0, .6, .45, 1.8, .1, 'planks')
    b.beam((-1.5, -.5, .8), (1.9, .5, .95), .09, 'log')
    return b


def scarecrow():
    b = Kit()
    b.box(0, 0, -.5, .16, .16, 3.3, 'log')
    b.box(0, 0, 1.9, 2.4, .13, .13, 'log')
    b.box(0, 0, 1.2, .8, .4, 1, 'red')
    b.lathe(0, 0, 2.3, [(0, 0), (.3, .2), (.3, .5), (0, .7)], 'cloth', 10)
    b.cyl(0, 0, 2.85, .65, .6, .07, 'hay', 14)
    b.cyl(0, 0, 2.9, .33, .1, .5, 'hay', 14)
    return b


def wheat(w, d, seed=0, grow=1.0):
    b = Kit()
    r = random.Random(seed)
    rows = round(d / .75)
    for j in range(rows):
        y = -d / 2 + j * .75
        for i in range(round(w / .16)):
            x = -w / 2 + i * .16 + r.uniform(-.06, .06)
            yy, h, a = y + r.uniform(-.16, .16), r.uniform(.75, 1.15) * grow, r.uniform(0, 3.1)
            c, s = .07 * math.cos(a), .07 * math.sin(a)
            b.poly([(x - c, yy - s, -.2), (x + c, yy + s, -.2), (x + c + r.uniform(-.2, .2), yy + s, h), (x - c, yy - s + r.uniform(-.1, .1), h)], 'wheat' if r.random() < .7 else 'hay')
    return b
