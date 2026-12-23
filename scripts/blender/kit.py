"""Shared modelling helpers, materials and export for the weapon scripts.

    blender -b --factory-startup -P scripts/blender/<gun>.py -- <out.glb> [--size 2048] [--draft]

--draft skips the maps and keeps flat colours, which is enough to check shapes.
Every gun is 1 unit long. -X is the muzzle, +Y the right-hand side, +Z up.
Each overall box matches the model it replaced, so the hand poses, sight heights
and muzzle positions in src/weapons.js still fit.
"""
import bpy, bmesh, math, sys
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT, DRAFT = args[0], '--draft' in args
SIZE = int(args[args.index('--size') + 1]) if '--size' in args else 2048
TAU = math.tau

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
gun = {'bore': 0}                   # height of the barrel axis, the default origin for lathe()
parts = {}                          # node name -> objects
materials = {}


# ------------------------------------------------------------------ geometry
def finish(bm, name, mat, group='body', angle=32):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name); bm.to_mesh(mesh); bm.free()
    ob = bpy.data.objects.new(name, mesh); scene.collection.objects.link(ob)
    mesh.materials.append(materials[mat])
    mesh.shade_smooth(); mesh.set_sharp_from_angle(angle=math.radians(angle))
    parts.setdefault(group, []).append(ob)
    return ob

def loft(rings, name, mat, group='body', angle=32, caps=True):
    bm = bmesh.new()
    rows = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if caps:
        for row in (rows[0], rows[-1]):
            if (row[0].co - row[n // 2].co).length > 1e-6: bm.faces.new(row)
    return finish(bm, name, mat, group, angle)

def lathe(profile, name, mat, group='body', seg=32, origin=None, axis='x', shape=None, angle=32):
    """profile: (distance along the axis, radius). shape(distance, angle) scales the radius."""
    o, rings = Vector(origin or (0, 0, gun['bore'])), []
    for d, r in profile:
        ring = []
        for i in range(seg):
            t = TAU * i / seg; k = r * (shape(d, t) if shape else 1)
            c, s = k * math.cos(t), k * math.sin(t)
            ring.append(o + Vector({'x': (d, c, s), 'y': (c, d, s), 'z': (c, s, d)}[axis]))
        rings.append(ring)
    return loft(rings, name, mat, group, angle)

def block(lo, hi, name, mat, group='body', bevel=.0008, steps=2, turn=None, taper=None):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); lo, hi = [min(a, b) for a, b in zip(lo, hi)], [max(a, b) for a, b in zip(lo, hi)]
    lo, hi = Vector(lo), Vector(hi); mid, size = (lo + hi) / 2, hi - lo
    for v in bm.verts:
        v.co = Vector(v.co[i] * size[i] for i in range(3))
        if taper: taper(v.co)
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=steps, profile=.5, affect='EDGES')
    m = Matrix.Translation(mid) @ (turn.to_4x4() if turn else Matrix())
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, mat, group)

def sweep(points, radius, name, mat, group='body', seg=10, flat=1, smooth=6):
    """A tube through the points. flat < 1 squashes it across its sideways direction."""
    pts = [Vector(p) for p in points]; path = []
    for i in range(len(pts) - 1):
        p = [pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(len(pts) - 1, i + 2)]]
        for s in range(smooth):
            t = s / smooth
            path.append(.5 * (2 * p[1] + (p[2] - p[0]) * t + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * t ** 2 + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * t ** 3))
    path.append(pts[-1]); rings = []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = Vector((0, 1, 0)) if abs(d.y) < .7 else Vector((0, 0, 1))
        up = d.cross(side).normalized(); side = up.cross(d).normalized()
        r = radius(i / (len(path) - 1)) if callable(radius) else radius
        rings.append([p + side * math.cos(TAU * k / seg) * r + up * math.sin(TAU * k / seg) * r * flat for k in range(seg)])
    return loft(rings, name, mat, group)

def cut(ob, *cutters):
    for cutter in cutters:
        m = ob.modifiers.new('cut', 'BOOLEAN'); m.object = cutter; m.solver = 'EXACT'; m.operation = 'DIFFERENCE'
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='cut')
        for group in parts.values():
            if cutter in group: group.remove(cutter)
        bpy.data.objects.remove(cutter)
    ob.data.shade_smooth(); ob.data.set_sharp_from_angle(angle=math.radians(32))
    return ob

def fillet(points, inset=0, steps=5):
    """Turns (x, z) and (x, z, reach) corners into an outline. reach: how far before and after the corner its curve starts."""
    n = len(points); at = [Vector(p[:2]) for p in points]
    turn = 1 if sum(at[i - 1].x * at[i].y - at[i].x * at[i - 1].y for i in range(n)) > 0 else -1
    if inset:                       # move every edge inwards, keeping the corner count
        moved = []
        for i in range(n):
            a, b = (at[i] - at[i - 1]).normalized(), (at[(i + 1) % n] - at[i]).normalized()
            na, nb = Vector((-a.y, a.x)) * turn, Vector((-b.y, b.x)) * turn
            moved.append(at[i] + (na + nb) * inset / max(.35, 1 + na.dot(nb)))
        at = moved
    out = []
    for i, p in enumerate(points):
        c = at[i]
        if len(p) < 3: out.append(c); continue
        a, b = at[i - 1] - c, at[(i + 1) % n] - c
        s, e = c + a.normalized() * min(p[2], a.length * .48), c + b.normalized() * min(p[2], b.length * .48)
        for k in range(steps + 1):
            t = k / steps; out.append(s * (1 - t) ** 2 + c * 2 * t * (1 - t) + e * t * t)
    return out

def plate(outline, lo, hi, name, mat, group='body', bevel=.001, steps=2, angle=32):
    """A side-view outline of (x, z) corners extruded from y = lo to y = hi, with rounded rims."""
    lo, hi = min(lo, hi), max(lo, hi); r = min(bevel, (hi - lo) * .48); rows = [(lo, 0), (hi, 0)]
    if r:
        arc = [(r * (1 - math.sin(t)), r * (1 - math.cos(t))) for t in (math.pi / 2 * k / steps for k in range(steps + 1))]    # inset, depth
        rows = [(lo + d, i) for i, d in arc]; rows += [(hi - d, i) for i, d in reversed(arc)]
    return loft([[Vector((p.x, y, p.y)) for p in fillet(outline, i)] for y, i in rows], name, mat, group, angle)

def narrow(ob, start, end, amount):
    """Tapers the width of a part towards the rear, for example a grip tang."""
    for v in ob.data.vertices:
        t = max(0, min(1, (v.co.x - start) / (end - start))); v.co.y *= 1 - amount * t * t
    return ob

def torus(at, radius, thick, name, mat, group='body', axis='y', seg=28, tube=10, squash=1):
    bm = bmesh.new(); grid = []
    for i in range(seg):
        t = TAU * i / seg; row = []
        for k in range(tube):
            u = TAU * k / tube; r = radius + thick * math.cos(u); a, b, c = r * math.cos(t), thick * math.sin(u), r * math.sin(t) * squash
            row.append(bm.verts.new(Vector(at) + Vector({'y': (a, b, c), 'x': (b, a, c), 'z': (a, c, b)}[axis])))
        grid.append(row)
    for i in range(seg):
        for k in range(tube): bm.faces.new((grid[i][k], grid[(i + 1) % seg][k], grid[(i + 1) % seg][(k + 1) % tube], grid[i][(k + 1) % tube]))
    return finish(bm, name, mat, group, 60)

def column(rows, name, mat, group='body', seg=40, tilt=0, angle=40):
    """An upright form: rows of (z, front x, back x, half width, squareness). tilt drops the back of every row."""
    rings = []
    for z, front, back, half, power in rows:
        ring = []
        for i in range(seg):
            t = TAU * i / seg; c, s = math.cos(t), math.sin(t); x = (back - front) / 2 * math.copysign(abs(c) ** (2 / power), c)
            ring.append(Vector(((front + back) / 2 + x, half * math.copysign(abs(s) ** (2 / power), s), z + x * tilt)))
        rings.append(ring)
    return loft(rings, name, mat, group, angle)

def slotted(at, side, r, name, mat='steel', turn=.5, group='body'):
    """A flat screw with a slot, facing +y or -y."""
    x, y, z = at
    ob = lathe([(side * d, k) for d, k in ((-r * .3, r), (r * .22, r), (r * .36, r * .86), (r * .36, .0001))], name, mat, group, seg=28, origin=at, axis='y')
    turned = Matrix.Rotation(turn, 3, 'Y')
    return cut(ob, block((x - r * 1.2, y + side * r * .16 - r * .0, z - r * .13), (x + r * 1.2, y + side * r * .9, z + r * .13), 'slot', mat, bevel=0, turn=turned) if side > 0 else
               block((x - r * 1.2, y - r * .9, z - r * .13), (x + r * 1.2, y - r * .16, z + r * .13), 'slot', mat, bevel=0, turn=turned))

def keyed(keys, x):
    """Smooth interpolation through rows of (x, value, value, ...)."""
    if x <= keys[0][0]: return keys[0][1:]
    if x >= keys[-1][0]: return keys[-1][1:]
    i = next(i for i in range(len(keys) - 1) if keys[i + 1][0] >= x)
    a, b = keys[i], keys[i + 1]; h = b[0] - a[0]; t = (x - a[0]) / h
    def slope(j, c):
        if j == 0 or j == len(keys) - 1: return 0
        l = (keys[j][c] - keys[j - 1][c]) / (keys[j][0] - keys[j - 1][0]); r = (keys[j + 1][c] - keys[j][c]) / (keys[j + 1][0] - keys[j][0])
        return 0 if l * r <= 0 else 2 * l * r / (l + r)     # monotone: no overshoot
    out = []
    for c in range(1, len(a)):
        p, q, m, n = a[c], b[c], slope(i, c) * h, slope(i + 1, c) * h
        out.append((2 * t ** 3 - 3 * t ** 2 + 1) * p + (t ** 3 - 2 * t ** 2 + t) * m + (3 * t ** 2 - 2 * t ** 3) * q + (t ** 3 - t ** 2) * n)
    return out

def section(x, top, low, half, power, seg=32):
    mid, tall, ring = (top + low) / 2, (top - low) / 2, []
    for i in range(seg):
        t = TAU * i / seg; c, s = math.cos(t), math.sin(t)
        ring.append(Vector((x, half * math.copysign(abs(c) ** (2 / power), c), mid + tall * math.copysign(abs(s) ** (2 / power), s))))
    return ring

def knurl(count, depth, lo, hi):
    return lambda d, t: 1 - (depth * (.5 + .5 * math.cos(count * t)) if lo < d < hi else 0)

def cartridge(tip, base, z, r, neck=1, lean=0):
    """The top round of a magazine, in its own node so an empty magazine can leave without it. neck: bullet radius relative to the case."""
    material('brass', (.52, .35, .13), .34, .75, wear=(.62, .48, .24), wear_amount=.3, dust=.2)
    material('copper', (.42, .19, .10), .36, .70, wear=(.55, .32, .2), wear_amount=.3, dust=.2)
    long = base - tip; b = r * neck; mouth = .36 if neck < 1 else .40
    case = [(long, .0001), (long, r * .93), (long * .985, r), (long * .965, r), (long * .955, r * .84), (long * .935, r * .84), (long * .92, r)]
    case += [(long * .50, r * .97), (long * .43, b * 1.08), (long * mouth, b * 1.08)] if neck < 1 else [(long * mouth, r)]
    ob = [lathe([(d, k) for d, k in reversed(case)], 'case', 'brass', 'round', seg=24, origin=(tip, 0, z))]
    ob.append(lathe([(0, b * .30), (long * .05, b * .55), (long * .14, b * .82), (long * .26, b * .98), (long * (mouth + .01), b)], 'bullet', 'copper', 'round', seg=24, origin=(tip, 0, z)))
    for o in ob: o.data.transform(Matrix.Translation((tip, 0, z)) @ Matrix.Rotation(lean, 4, 'Y') @ Matrix.Translation((-tip, 0, -z)))

def screw(at, normal, r, name, mat='steel'):
    """A socket-head screw whose head faces along the normal."""
    q = Vector((0, 0, 1)).rotation_difference(Vector(normal)); rings = []
    hexagon = lambda t: math.cos(math.pi / 6) / math.cos((t % (TAU / 6)) - math.pi / 6)
    for d, k, six in ((-.002, 1, 0), (.0006, 1, 0), (.0011, .86, 0), (.0011, .55, 1), (-.0004, .5, 1)):
        rings.append([Vector(at) + q @ Vector((math.cos(t) * r * k * (hexagon(t) if six else 1), math.sin(t) * r * k * (hexagon(t) if six else 1), d)) for t in (TAU * i / 12 for i in range(12))])
    return loft(rings, name, mat)


# ------------------------------------------------------------------ materials
def material(name, colour, rough, metal, *, wear=(.45, .43, .40), wear_amount=.5, grain=0, stipple=0, dust=.35, noise=.12, wood=0, checker=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    m['spec'] = dict(colour=colour, rough=rough, metal=metal, wear=wear, wear_amount=wear_amount, grain=grain, stipple=stipple, dust=dust, noise=noise, wood=wood, checker=checker)
    m.diffuse_color = (*colour, 1); m.metallic = metal; m.roughness = rough
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*colour, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    materials[name] = m


# ------------------------------------------------------------------ export
def export(length, shift=0, flip=False, zones=(), lod=0, weighted=True, apart=None):
    """Joins every group into one node, bakes and writes the file.

    length: real length in metres, which sets the scale of wear and grain.
    flip:   the file's muzzle points along +X instead of -X.
    apart:  apart(node name) moves a node that far up while baking, so parts that never meet do not shade each other.
    lod:    triangle budget of an extra node 'lod', a light copy for guns seen at a distance.
    """
    guns = []
    for name, obs in parts.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs: o.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active; ob.name = ob.data.name = name
        if apart: ob['apart'] = apart(name)
        ob.data.transform(Matrix.Translation((0, shift, 0))); ob.data.update()
        if weighted:                # large flat faces stay flat next to their bevels
            m = ob.modifiers.new('weighted', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 80; bpy.ops.object.modifier_apply(modifier='weighted')
        m = ob.modifiers.new('tri', 'TRIANGULATE'); m.keep_custom_normals = True; bpy.ops.object.modifier_apply(modifier='tri')
        guns.append(ob)
    co = [v.co for o in guns for v in o.data.vertices]
    print('BOUNDS', [round(min(c[i] for c in co), 4) for i in range(3)], [round(max(c[i] for c in co), 4) for i in range(3)], 'TRIS', {o.name: len(o.data.polygons) for o in guns})
    if not DRAFT:
        sys.path.insert(0, __file__.rsplit('/', 1)[0])
        from bake import bake
        bake(guns, SIZE, zones, 1.10 / length)
    if lod:
        bpy.ops.object.select_all(action='DESELECT'); copies = []
        for o in guns:
            c = o.copy(); c.data = o.data.copy(); scene.collection.objects.link(c); c.select_set(True); copies.append(c)
        bpy.context.view_layer.objects.active = copies[0]; bpy.ops.object.join()
        light = bpy.context.view_layer.objects.active; light.name = light.data.name = 'lod'
        m = light.modifiers.new('fewer', 'DECIMATE'); m.ratio = lod / len(light.data.polygons); bpy.ops.object.modifier_apply(modifier='fewer')
        print('LOD', len(light.data.polygons)); guns.append(light)
    bpy.ops.object.select_all(action='DESELECT')
    for o in guns:
        if flip: o.data.transform(Matrix.Rotation(math.pi, 4, 'Z'))
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_image_format='WEBP', export_image_quality=88, export_animations=False)
    print('EXPORTED', OUT)
