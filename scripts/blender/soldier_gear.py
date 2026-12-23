"""Kit worn by each soldier type. One node per type and bone, for example heavy_Head.

    blender -b --factory-startup -P scripts/blender/soldier_gear.py -- <out.glb> [--size 1024] [--draft]

Modelled around the soldier in its rest pose: 1 unit is 1.9 m, -Y is the front, +Z is up, the left hand is +X.
src/soldier-gear.js binds every node to the skeleton of assets/models/soldier.glb.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

material('nylon', (.20, .165, .095), .84, 0, wear=(.34, .29, .19), wear_amount=.5, stipple=0, dust=.6, noise=.10)
material('strap', (.085, .080, .060), .80, 0, wear=(.22, .20, .15), wear_amount=.4, dust=.5)
material('plate', (.075, .080, .060), .52, 0, wear=(.30, .29, .25), wear_amount=.9, dust=.55)
material('hard', (.028, .029, .032), .46, 0, wear=(.17, .17, .17), wear_amount=.8, dust=.4)
material('rubber', (.022, .022, .024), .74, 0, wear=(.10, .10, .10), wear_amount=.4, dust=.5)
material('visor', (.012, .014, .018), .16, 0, wear=(.10, .10, .11), wear_amount=.35, dust=.25, noise=.05)
material('scarf', (.21, .045, .032), .92, 0, wear=(.33, .12, .09), wear_amount=.4, dust=.5)
material('mark', (.52, .49, .41), .80, 0, wear=(.12, .11, .09), wear_amount=.8, dust=.5)
material('steel', (.30, .29, .27), .38, .8, wear_amount=.6, dust=.4)


def shell(centre, radius, a0, a1, z0, z1, thick, name, mat, group, *, squash=1, steps=14, rows=4, bulge=0, taper=0, axis='z'):
    """A curved sheet of even thickness. Angle 0 faces the front, positive angles go to +X.
    axis 'z' stands upright; 'x' wraps around an arm, with z0..z1 along X and angle 0 facing up."""
    bm = bmesh.new(); grid = []
    for layer in (0, 1):
        for i in range(rows + 1):
            f = i / rows; r = radius + bulge * math.sin(math.pi * f) - taper * f + (thick if layer else 0); line = []
            for j in range(steps + 1):
                t = math.radians(a0 + (a1 - a0) * j / steps); along = z0 + (z1 - z0) * f
                if axis == 'z': p = (centre[0] + r * math.sin(t), centre[1] - r * squash * math.cos(t), along)
                else: p = (along, centre[1] - r * math.sin(t), centre[2] + r * squash * math.cos(t))
                line.append(bm.verts.new(p))
            grid.append(line)
    n = rows + 1
    for layer in (0, 1):
        for i in range(rows):
            for j in range(steps):
                a, b = grid[layer * n + i], grid[layer * n + i + 1]; bm.faces.new((a[j], a[j + 1], b[j + 1], b[j]))
    for i in range(rows):
        for j in (0, steps): bm.faces.new((grid[i][j], grid[i + 1][j], grid[n + i + 1][j], grid[n + i][j]))
    for i in (0, rows):
        for j in range(steps): bm.faces.new((grid[i][j], grid[i][j + 1], grid[n + i][j + 1], grid[n + i][j]))
    return finish(bm, name, mat, group, 40)

def rook(x, y, z, size, group):
    """The gang's emblem, a chess rook, on a surface that faces the back."""
    s = size; k = [(-.34, -.5), (.34, -.5), (.34, -.36), (.22, -.30), (.20, .10), (.34, .18), (.34, .5), (.18, .5), (.18, .36), (.08, .36), (.08, .5), (-.08, .5), (-.08, .36), (-.18, .36), (-.18, .5), (-.34, .5), (-.34, .18), (-.20, .10), (-.22, -.30), (-.34, -.36)]
    plate([(x + a * s, z + b * s) for a, b in k], y - .001, y + .0016, 'rook', 'mark', group, bevel=.0003, steps=1)

def pouch(lo, hi, group, mat='nylon'):
    """A soft box with a lid and a buckle on its back."""
    block(lo, hi, 'pouch', mat, group, bevel=.006, steps=3)
    x0, y0, z0 = lo; x1, y1, z1 = hi; h = z1 - z0
    block((x0 - .001, y0 + .003, z1 - h * .34), (x1 + .001, y1 + .003, z1 + .002), 'lid', mat, group, bevel=.004, steps=2)
    m = (x0 + x1) / 2; block((m - .004, y1 + .001, z0 + h * .30), (m + .004, y1 + .005, z1 - h * .1), 'strap', 'strap', group, bevel=.001)
    block((m - .006, y1 + .003, z0 + h * .46), (m + .006, y1 + .0065, z0 + h * .60), 'buckle', 'hard', group, bevel=.001)

def harness(group, low=.64):
    """Shoulder straps over the vest."""
    for s in (-1, 1):
        x = .002 + s * .052
        sweep([(x, .094, .740), (x, .082, .778), (x, .050, .796), (x, .004, .789), (x, -.034, .764), (x + s * .006, -.059, .72), (x + s * .010, -.068, low)], .0085, 'strap', 'strap', group, seg=8, flat=.45, smooth=3)


# ---------------------------------------------------------------- rifleman: field pack, night vision, bed roll
g = 'rifle_Spine2'
block((-.060, .088, .612), (.064, .142, .772), 'pack', 'nylon', g, bevel=.014, steps=4)
block((-.062, .092, .735), (.066, .150, .782), 'lid', 'nylon', g, bevel=.012, steps=3)
pouch((-.036, .138, .628), (.040, .160, .712), g)
for s in (-1, 1):
    x = .002 + s * .069; block((x - .012, .096, .622), (x + .012, .134, .700), 'side', 'nylon', g, bevel=.007, steps=3)
    x = .002 + s * .042; block((x - .004, .142, .600), (x + .004, .156, .784), 'strap', 'strap', g, bevel=.001)
lathe([(-.072, .001), (-.072, .021), (-.069, .024), (.069, .024), (.072, .021), (.072, .001)], 'roll', 'plate', g, seg=18, origin=(.002, .124, .588))
for s in (-1, 1): lathe([(-.004, .0252), (.004, .0252), (.004, .020), (-.004, .020), (-.004, .0252)], 'tie', 'strap', g, seg=18, origin=(.002 + s * .042, .124, .588))
harness(g)
rook(.002, .1635, .660, .034, g)
g = 'rifle_Head'
block((-.011, -.090, .884), (.015, -.072, .922), 'arm', 'hard', g, bevel=.002)
block((-.024, -.096, .914), (.028, -.076, .926), 'bridge', 'hard', g, bevel=.003)
for s in (-1, 1):
    tube = lathe([(-.022, .001), (-.022, .0085), (-.018, .0105), (.006, .0105), (.008, .0125), (.020, .0125), (.022, .0110), (.020, .0095), (.020, .001)], 'tube', 'hard', g, seg=16, origin=(0, 0, 0))
    tube.data.transform(Matrix.Translation((.002 + s * .0165, -.091, .936)) @ Matrix.Rotation(math.radians(108), 4, 'Y') @ Matrix.Rotation(math.radians(20), 4, 'Z'))

# ---------------------------------------------------------------- assault: goggles, scarf, radio, holster
g = 'assault_Head'
shell((.002, .006), .0600, -66, 66, .836, .866, .012, 'frame', 'rubber', g, squash=1.02, steps=18, rows=3, bulge=.004)
shell((.002, .006), .0725, -56, 56, .840, .862, .0022, 'lens', 'visor', g, squash=1.02, steps=18, rows=3, bulge=.004)
for s in (-1, 1): shell((.002, .008), .0735, s * 64, s * 178, .848, .860, .003, 'band', 'strap', g, squash=1.04, steps=14, rows=1)
g = 'assault_Spine2'
lumps = lambda d, t: 1 + .07 * math.sin(3 * t + d * 90) + .05 * math.sin(7 * t + 1 + d * 160) + (.16 * max(0, -math.sin(t)) ** 3 if d < .02 else 0)
lathe([(-.016, .050), (-.014, .066), (-.004, .076), (.008, .074), (.018, .066), (.030, .060), (.036, .053), (.034, .046), (.010, .044), (-.016, .050)], 'scarf', 'scarf', g, seg=30, origin=(.002, .012, .778), axis='z', shape=lumps, angle=70)
plate([(-.040, .780), (.044, .780), (.030, .744), (.006, .712), (-.020, .740)], -.076, -.064, 'knot', 'scarf', g, bevel=.004, steps=2, angle=60)
block((.044, .094, .690), (.078, .120, .770), 'radio', 'hard', g, bevel=.004, steps=2)
sweep([(.070, .108, .768), (.071, .111, .84), (.076, .120, .93), (.084, .134, 1.0)], .0017, 'aerial', 'rubber', g, seg=5, smooth=3)
lathe([(.766, .0045), (.782, .0045), (.784, .003)], 'stub', 'rubber', g, seg=8, origin=(.070, .108, 0), axis='z')
block((-.044, .092, .650), (.034, .112, .772), 'panel', 'nylon', g, bevel=.008, steps=3)
for z in (.672, .700, .728): block((-.046, .108, z), (.036, .1145, z + .010), 'web', 'strap', g, bevel=.001)
rook(-.005, .1155, .752, .026, g)
g = 'assault_RightUpLeg'
block((-.126, -.030, .370), (-.111, .020, .462), 'holster', 'hard', g, bevel=.005, steps=2)
block((-.127, -.004, .450), (-.112, .030, .496), 'grip', 'rubber', g, bevel=.004, steps=2)
for z in (.392, .436): shell((-.058, -.002), .0590, 0, 360, z, z + .010, .0025, 'strap', 'strap', g, steps=24, rows=1)

# ---------------------------------------------------------------- heavy: face shield, collar, shoulders, ammunition pack, legs
g = 'heavy_Head'
shell((.002, .010), .0850, -72, 72, .782, .870, .0035, 'shield', 'visor', g, squash=1.02, steps=22, rows=6, bulge=.006)
shell((.002, .010), .0840, -76, 76, .866, .880, .007, 'brow', 'plate', g, squash=1.02, steps=22, rows=2)
shell((.002, .010), .0835, -74, 74, .776, .785, .006, 'chin', 'plate', g, squash=1.02, steps=22, rows=1)
for s in (-1, 1):
    shell((.002, .010), .0840, s * 68, s * 78, .778, .876, .006, 'edge', 'plate', g, squash=1.02, steps=3, rows=5, bulge=.006)
    lathe([(0, .013), (.007, .013), (.009, .010), (.009, .001)] if s > 0 else [(-.009, .001), (-.009, .010), (-.007, .013), (0, .013)], 'pivot', 'steel', g, seg=16, origin=(.002 + s * .076, .012, .866))
g = 'heavy_Spine2'
shell((.002, .014), .0720, 36, 324, .766, .822, .011, 'collar', 'nylon', g, squash=1.06, steps=26, rows=4, bulge=.004, taper=-.006)
shell((.002, .014), .0835, 40, 320, .772, .780, .003, 'trim', 'strap', g, squash=1.06, steps=26, rows=1)
block((-.050, -.092, .640), (.054, -.066, .752), 'breast', 'plate', g, bevel=.010, steps=3)
block((-.034, -.0955, .664), (.038, -.090, .690), 'web', 'strap', g, bevel=.0015)
block((-.074, .090, .600), (.078, .162, .772), 'box', 'plate', g, bevel=.006, steps=2)
block((-.078, .086, .752), (.082, .167, .784), 'lid', 'plate', g, bevel=.006, steps=2)
for z in (.630, .690): block((-.076, .088, z), (.080, .1645, z + .010), 'rib', 'strap', g, bevel=.0015)
for s in (-1, 1): block((.002 + s * .052 - .007, .163, .735), (.002 + s * .052 + .007, .170, .764), 'latch', 'steel', g, bevel=.0015)
sweep([(-.072, .130, .668), (-.104, .112, .674), (-.119, .055, .672), (-.114, -.015, .668), (-.092, -.052, .676), (-.070, -.066, .690)], .0125, 'feed', 'rubber', g, seg=10, flat=.55, smooth=5)
harness(g, .70)
rook(.002, .1655, .716, .046, g)
for side, s in (('Left', 1), ('Right', -1)):
    g = f'heavy_{side}Arm'; a, b = (.112, .176) if s > 0 else (-.172, -.108)
    outer = dict(axis='x', squash=1.0, steps=14)
    shell((0, .027, .735), .0520, -98, 98, a, b, .006, 'pad', 'plate', g, rows=4, bulge=.007, **outer)
    c, d = (.168, .212) if s > 0 else (-.208, -.164)
    shell((0, .027, .735), .0470, -88, 88, c, d, .005, 'pad', 'plate', g, rows=3, bulge=.003, **outer)
    g = f'heavy_{side}UpLeg'; x = .002 + s * .060
    shell((x, -.002), .0590, -72 + s * 22, 72 + s * 22, .356, .470, .007, 'thigh', 'plate', g, steps=14, rows=5, bulge=.003, taper=.001)
    shell((x, -.002), .0590, 0, 360, .400, .411, .003, 'strap', 'strap', g, steps=24, rows=1)
g = 'heavy_Hips'
shell((.002, .010), .0800, -34, 34, .424, .528, .010, 'apron', 'nylon', g, squash=1.02, steps=10, rows=4, bulge=.003)
block((-.024, -.086, .500), (.028, -.078, .512), 'web', 'strap', g, bevel=.0012)

export(1.9, apart=lambda name: {'rifle': 0, 'assault': 3, 'heavy': 6}[name.split('_')[0]])
