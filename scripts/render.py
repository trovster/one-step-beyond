"""Renders brand/ from nothing but this file: blender -b -P scripts/render.py -- [draft out=<folder>] [logo] [icon] [scene]. See docs/artwork.md."""
import sys
from math import cos, pi, radians, sin, tau
from pathlib import Path
from random import Random

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / 'node_modules/@fontsource/fredoka/files/fredoka-latin-700-normal.woff2'
RAINBOW = ['#ff2f8e', '#ff4a3d', '#ff9a1f', '#ffdc2e', '#5fdc3f', '#1fc8c0', '#2c8cff', '#7a4dff', '#d63cf0']
rnd = Random(4)


def rgb(hex_):
    """sRGB hex to the linear colour that Blender wants."""
    c = np.array([int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def material(colour=None, rough=.5, coat=0., glow=0.):
    """A plain finish. No colour: take it from the mesh, as the spring does."""
    m = bpy.data.materials.new('finish')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Coat Weight'].default_value = coat
    b.inputs['Coat Roughness'].default_value = .08
    if colour is None:
        a = m.node_tree.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Col'
        m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color'])
        m.node_tree.links.new(a.outputs['Color'], b.inputs['Emission Color'])  # its own colour, even in the shade
        b.inputs['Emission Strength'].default_value = glow
    else:
        b.inputs['Base Color'].default_value = (*rgb(colour), 1)
        if glow:
            b.inputs['Base Color'].default_value = (0, 0, 0, 1)  # or a flame is bleached by its own light
            b.inputs['Emission Color'].default_value = (*rgb(colour), 1)
            b.inputs['Emission Strength'].default_value = glow
    return m


def add(data, mat=None, at=(0, 0, 0)):
    o = bpy.data.objects.new('o', data)
    bpy.context.scene.collection.objects.link(o)
    o.location = at
    if mat:
        data.materials.append(mat)
    return o


def solid(verts, faces, mat, bevel=0.):
    me = bpy.data.meshes.new('m')
    me.from_pydata([tuple(v) for v in verts], [], faces)
    o = add(me, mat)
    if bevel:
        b = o.modifiers.new('b', 'BEVEL')
        b.width, b.segments = bevel, 3
        me.shade_smooth()
        b.harden_normals = True
    return o


def spring(foot, across, drop, radius, wire, turns, up=.3, colours=RAINBOW):
    """A spring caught mid-step: its back foot at `foot`, its front foot `across` to the right and `drop` lower.
    turns = coils in the back stack, the arch and the front stack. The back stack is `up` tall."""
    half = across / 2
    lift = max(0, half * .12)  # a little taller than a half circle
    # The middle line, as (x, z, tilt), and how tightly it is wound along the way.
    n = 4000
    back, front = up, up + drop
    arch = pi * half
    s = np.linspace(0, back + arch + front, n)
    a = np.clip((s - back) / half, 0, pi)
    x = half - half * np.cos(a)
    z = np.where(s < back, s, np.where(s > back + arch, back - (s - back - arch), back + (half + lift) * np.sin(a)))
    density = np.where(s < back, turns[0] / back, np.where(s < back + arch, turns[1] / arch, turns[2] / front * (.55 + .9 * (s - back - arch) / front)))  # piling up as it lands
    k = np.hanning(n // 5)
    density = np.convolve(np.pad(density, len(k) // 2, 'edge'), k / k.sum(), 'same')[len(k) // 2:][:n]
    turn = np.concatenate([[0], np.cumsum((density[1:] + density[:-1]) / 2 * np.diff(s))])
    turn = turn * round(turn[-1]) / turn[-1] + .25  # both ends of the wire finish at the back, out of sight
    # Resample evenly by angle, so that every coil is as smooth as the next.
    t = np.linspace(turn[0], turn[-1], int(turn[-1] * 72))
    x, z = np.interp(t, turn, x), np.interp(t, turn, z)
    tx, tz = np.gradient(x), np.gradient(z)
    ln = np.hypot(tx, tz)
    nx, nz = -tz / ln, tx / ln  # across the coil, in the plane of the arch
    p = np.stack([x + radius * np.cos(t * tau) * nx, radius * np.sin(t * tau), z + radius * np.cos(t * tau) * nz], 1)
    d = np.gradient(p, axis=0)
    d /= np.linalg.norm(d, axis=1)[:, None]
    out = p - np.stack([x, x * 0, z], 1)
    out -= (out * d).sum(1)[:, None] * d
    out /= np.linalg.norm(out, axis=1)[:, None]
    side = np.cross(d, out)
    sides = 18
    # The two ends are rounded off by shrinking the last few rings.
    r = np.full(len(p), wire)
    cap = 6
    q = np.linspace(0, 1, cap)
    r[:cap] = r[-cap:][::-1] = wire * np.sqrt(1 - (1 - q) ** 2) + 1e-4
    r[-cap:] = r[:cap][::-1]
    ring = np.arange(sides) / sides * tau
    v = (p[:, None] + r[:, None, None] * (np.cos(ring)[None, :, None] * out[:, None] + np.sin(ring)[None, :, None] * side[:, None])).reshape(-1, 3)
    i = np.arange(len(p) - 1)[:, None] * sides + np.arange(sides)[None]
    j = np.arange(len(p) - 1)[:, None] * sides + (np.arange(sides)[None] + 1) % sides
    f = np.stack([i, j, j + sides, i + sides], -1).reshape(-1, 4)
    o = solid(v, f.tolist(), material(rough=.22, coat=1, glow=.22))
    o.data.shade_smooth()
    pal = np.array([rgb(c) for c in colours])
    u = np.repeat(np.linspace(0, len(pal) - 1, len(p)), sides)
    col = np.stack([np.interp(u, range(len(pal)), pal[:, c]) for c in range(3)] + [np.ones(len(u))], 1)
    o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', col.astype(np.float32).ravel())
    o.location = foot
    return o


def aim(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o


def light(kind, at, colour, power, size=1., target=(0, 0, 0)):
    l = bpy.data.lights.new('l', kind)
    l.color, l.energy = rgb(colour), power
    if kind == 'AREA':
        l.size = size
    else:
        l.shadow_soft_size = size
    o = aim(add(l, at=at), target)
    o.visible_camera = False
    return o


def camera(at, target, lens=50, ortho=None):
    c = bpy.data.cameras.new('c')
    c.lens = lens
    if ortho:
        c.type, c.ortho_scale = 'ORTHO', ortho
    bpy.context.scene.camera = aim(add(c, at=at), target)


def start(night='#1a0f3d', strength=1.):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type = 'METAL'
        p.refresh_devices()
        s.cycles.device = 'GPU'
    except TypeError:
        pass  # no such GPU: the processor gives the same picture, only slower
    s.cycles.use_denoising = True
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value, bg.inputs['Strength'].default_value = (*rgb(night), 1), strength


def render(name, width, height, transparent=False):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = width, height
    s.render.resolution_percentage = 40 if DRAFT else 100
    s.cycles.samples = 20 if DRAFT else 128
    s.render.film_transparent = transparent
    s.render.image_settings.file_format, s.render.image_settings.quality = 'WEBP' if name.endswith('webp') else 'PNG', 95
    s.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    s.render.filepath = str(OUT / name)
    bpy.ops.render.render(write_still=True)


def wedge(r0, r1, a0, a1, z0, z1, mat, bevel=.03, cuts=6):
    """A block between two radiuses and two angles: a stair, or a stone in a round wall."""
    a = [a0 + (a1 - a0) * i / cuts for i in range(cuts + 1)]
    v = [(r * cos(t), r * sin(t), z) for z in (z0, z1) for r in (r0, r1) for t in a]
    m = cuts + 1
    f = []
    for i in range(cuts):
        f += [(i, i + 1, m + i + 1, m + i), (2 * m + i, 3 * m + i, 3 * m + i + 1, 2 * m + i + 1),
              (i, 2 * m + i, 2 * m + i + 1, i + 1), (m + i, m + i + 1, 3 * m + i + 1, 3 * m + i)]
    f += [(0, m, 3 * m, 2 * m), (cuts, 2 * m + cuts, 3 * m + cuts, m + cuts)]
    me = solid(v, f, mat)
    b = me.modifiers.new('b', 'BEVEL')
    b.width, b.segments, b.limit_method, b.angle_limit = bevel, 3, 'ANGLE', radians(40)
    return me


def logo():
    """The three words are the stairs, and the spring is on its way down them."""
    start('#5a4a90', .55)
    font = bpy.data.fonts.load(str(FONT))
    size, line, depth = 1.75, 1.22, .34
    cream = material('#fff6e2', .3, .5)
    right = []
    for i, (word, x) in enumerate((('ONE', .5), ('STEP', 1.1), ('BEYOND', 0))):
        c = bpy.data.curves.new(word, 'FONT')
        c.body, c.font, c.size, c.space_character = word, font, size, 1.09
        c.extrude, c.bevel_depth, c.bevel_resolution, c.resolution_u = depth - .07, .07, 6, 24
        o = add(c, cream, (x, 0, -i * line))
        o.rotation_euler = (pi / 2, 0, 0)
        bpy.context.view_layer.update()
        right.append(x + max(v[0] for v in o.bound_box))
    top = 1.03  # of a letter, above its line
    wire = .072
    foot = right[0] - .36
    spring((foot, 0, top + wire), right[1] - .36 - foot, line, .33, wire, (2.6, 8.5, 5.6), .34)
    light('AREA', (-3, -9, 6), '#ffffff', 2100, 5, (2, 0, 0))
    light('AREA', (8, -5, 0), '#ffa04a', 170, 4, (2, 0, 0))
    light('AREA', (1, 5, 5), '#a274ff', 1100, 5, (2, 0, 0))
    camera((1.6, -12, 3.6), (2.85, 0, -.25), ortho=7.1)
    render('lettering.webp', 2600, 2400, True)


def icon():
    start('#3a2080', .6)
    stone, lip = material('#6b4fc4', .6), material('#8d6ff0', .5)
    for i, x in enumerate((-1, 1)):
        z = -i * .8
        for m, z0, z1 in ((stone, z - 4, z - .24), (lip, z - .2, z)):
            w = 1.0 if m is lip else .96
            solid([(x + sx * w + (3 * sx if sx == (-1, 1)[i] else 0), y, zz) for zz in (z0, z1) for sx, y in ((-1, -1.1), (1, -1.1), (1, 1.1), (-1, 1.1))],
                  [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m, .05)
    wire = .115
    spring((-1, 0, wire), 2, .8, .62, wire, (2.2, 8.5, 4), .42)
    light('AREA', (-4, -7, 7), '#fff1dd', 1100, 4)
    light('AREA', (6, -3, 2), '#ff8a3a', 300, 3)
    light('AREA', (0, 4, 5), '#ff9a4a', 700, 4)
    # A warm glow behind it, fading to night.
    n, rings = 64, [(0, '#ff9a3c'), (1, '#e8457a'), (2.1, '#7a2fb0'), (3.4, '#35197a'), (9, '#1a0d45')]
    v = [(r * cos(a), 5, r * sin(a) - 1.1) for r, _ in rings for a in np.linspace(0, tau, n, endpoint=False)]
    sky = solid(v, [(j * n + i, j * n + (i + 1) % n, j * n + n + (i + 1) % n, j * n + n + i) for j in range(len(rings) - 1) for i in range(n)], material(rough=1, glow=1))
    sky.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.array([(*rgb(c), 1) for _, c in rings for _ in range(n)], np.float32).ravel())
    sky.visible_diffuse = sky.visible_glossy = False
    camera((-.9, -12, 3.4), (0, 0, .3), ortho=4.65)
    render('icon.png', 1024, 1024)


def scene():
    start('#1c0f45', .35)
    # look up at angles from the middle of the turret: 90 degrees is straight ahead, and the stairs go down to the right
    step, rise, inner, wall = radians(24), .62, 2.5, 4.9
    stone = [material(c, .75) for c in ('#5a43a0', '#634bae', '#523c94', '#6b52b6')]
    tread = [material(c, .55) for c in ('#8a6fd8', '#9378e0', '#8267cf')]
    mortar = material('#33226e', .9)
    mid = pi / 2
    window = (mid + radians(43), 2.25)  # angle, height of its middle
    for i in range(-3, 12):
        a = mid + step / 2 - i * step
        z = -i * rise
        wedge(inner, wall, a - step / 2 - .01, a + step / 2 + .01, z - 1.25, z - .13, stone[i % 4], .03)
        wedge(inner - .09, wall, a - step / 2 - .035, a + step / 2 + .005, z - .13, z, tread[i % 3], .035)
    course, block = .56, radians(9)
    for row in range(-14, 11):
        shift = (row % 2) * block / 2
        for k in range(-13, 14):
            a = mid + k * block + shift
            z = row * course
            if abs(a - window[0]) < radians(8.5) and abs(z + course / 2 - window[1]) < 1.35:
                continue
            deep = rnd.uniform(-.05, .05)
            wedge(wall + deep, wall + .6, a - block / 2 + .006, a + block / 2 - .006, z + .02, z + course - .02, rnd.choice(stone), .045, 3)
        for a0, a1 in ((-120, 120),) if abs(row * course + course / 2 - window[1]) >= 1.35 else ((-120, 34), (52, 120)):
            wedge(wall + .08, wall + .5, mid + radians(a0), mid + radians(a1), row * course, (row + 1) * course, mortar, 0, 60)
    solid([(9 * cos(a), 9 * sin(a), z) for z in (-9, 9) for a in (0, pi / 2, pi)], [(0, 1, 4, 3), (1, 2, 5, 4)], material('#150a33', 1))
    # The window: an arch of stones with the night behind it.
    wa, wz = window
    out, along = Vector((cos(wa), sin(wa), 0)), Vector((-sin(wa), cos(wa), 0))
    def on(u, v, d=0.):
        return out * (wall + d) + along * u + Vector((0, 0, wz + v))
    arch = [(-.5, -1.1), (.5, -1.1)] + [(.5 * cos(t), .45 + .5 * sin(t)) for t in np.linspace(0, pi, 24)]
    solid([on(u * 1.12, v * 1.06, .55) for u, v in arch], [tuple(range(len(arch)))], material('#4a50d8', 1, glow=1.1))
    frame = tread[1]
    def slab(u0, v0, u1, v1, w=.12):
        d = Vector((u1 - u0, v1 - v0)).normalized().orthogonal() * w
        q = [(u0 + d.x, v0 + d.y), (u1 + d.x, v1 + d.y), (u1 - d.x, v1 - d.y), (u0 - d.x, v0 - d.y)]
        solid([on(u, v, z) for z in (-.16, .5) for u, v in q], [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], frame, .03)
    pts = [(-.62, y) for y in (-1.1, -.6, -.1, .42)] + [(.62 * cos(t), .45 + .62 * sin(t)) for t in np.linspace(pi, 0, 8)][1:-1] + [(.62, y) for y in (.42, -.1, -.6, -1.1)]
    for (u0, v0), (u1, v1) in zip(pts, pts[1:]):
        k = .96
        slab(u0, v0, u0 + (u1 - u0) * k, v0 + (v1 - v0) * k)
    slab(-.85, -1.2, .85, -1.2, .1)
    moon = bpy.data.meshes.new('moon')
    moon.from_pydata([tuple(on(.12 + .2 * cos(t), .42 + .2 * sin(t), .5)) for t in np.linspace(0, tau, 48, endpoint=False)], [], [tuple(range(48))])
    add(moon, material('#fff0c8', 1, glow=1.1))
    for u, v in ((-.3, .1), (.14, -.12), (-.12, -.45), (-.28, .62), (.22, -.7)):
        s = bpy.data.meshes.new('star')
        s.from_pydata([tuple(on(u + .016 * cos(t), v + .016 * sin(t), .5)) for t in np.linspace(0, tau, 12, endpoint=False)], [], [tuple(range(12))])
        add(s, material('#ffffff', 1, glow=1.1))
    # Torches, one beside the spring and more on the way down.
    iron, flame, core = material('#2a1c4a', .4), material('#ff7a12', 1, glow=1.1), material('#ffd860', 1, glow=1.2)
    for deg, z in ((-16, 1.75), (-62, .1), (78, 3.6)):
        a = mid + radians(deg)
        at = Vector((cos(a) * (wall - .3), sin(a) * (wall - .3), z))
        for r0, r1, z0, z1, m in ((.05, .13, -.5, 0, iron), (.15, .15, -.02, .05, iron)):
            v = [(at.x + r * cos(t), at.y + r * sin(t), at.z + zz) for r, zz in ((r0, z0), (r1, z1)) for t in np.linspace(0, tau, 20, endpoint=False)]
            solid(v, [(i, (i + 1) % 20, 20 + (i + 1) % 20, 20 + i) for i in range(20)] + [tuple(range(19, -1, -1)), tuple(range(20, 40))], m)
        for w, h, m in ((.15, .55, flame), (.085, .3, core)):
            prof = [(w * sin(pi * q ** .62) + .001, h * q) for q in np.linspace(0, 1, 16)]
            front = -.07 if m is core else 0  # the core shows through
            v = [(at.x * (1 + front / wall) + r * cos(t), at.y * (1 + front / wall) + r * sin(t), at.z + .05 + zz) for r, zz in prof for t in np.linspace(0, tau, 20, endpoint=False)]
            solid(v, [(j * 20 + i, j * 20 + (i + 1) % 20, j * 20 + 20 + (i + 1) % 20, j * 20 + 20 + i) for j in range(15) for i in range(20)], m).data.shade_smooth()
        light('POINT', at * .93 + Vector((0, 0, .1 * at.z + .3)), '#ff8430', 190, .2)
    # The spring, from one stair to the next.
    r = 3.55
    half, y, wire = r * sin(step / 2), r * cos(step / 2), .06
    spring((-half, y, wire), 2 * half, rise, .46, wire, (3.4, 13, 6), .42)
    light('AREA', (-2.5, -1.5, 5), '#ffe9d0', 170, 2, (0, y, .5))
    light('AREA', (on(0, 0, -.4)), '#8a9cff', 60, 1, (0, y, 0))
    light('POINT', (0, .5, -4), '#ff8a3a', 300, .5)
    camera((-.2, -4.2, 3.1), (.1, y, .42), 23)
    render('scene.webp', 2400, 1200)


args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = 'draft' in args
OUT = ROOT / 'brand'
for a in args:
    if a.startswith('out='):
        OUT = Path(a[4:])
if DRAFT and OUT == ROOT / 'brand':
    raise SystemExit('A draft needs out=<folder>, or it would replace the real artwork.')
for name in [a for a in args if a in ('logo', 'icon', 'scene')] or ['logo', 'icon', 'scene']:
    globals()[name]()
