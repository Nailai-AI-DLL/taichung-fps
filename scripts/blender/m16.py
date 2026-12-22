"""Builds assets/models/M16.glb. See kit.py for usage and conventions."""
import sys; sys.path.insert(0, __file__.rsplit('/', 1)[0])
from kit import *

gun['bore'] = BORE = .1900
for name in ('body', 'bolt', 'magazine'): parts[name] = []

material('alloy', (.064, .067, .073), .74, .40, wear=(.40, .39, .37), wear_amount=.65, dust=.45)
material('steel', (.044, .046, .050), .50, .85, wear=(.46, .44, .41), wear_amount=1, grain=.4)
material('bolt', (.44, .435, .42), .32, .70, wear=(.55, .54, .52), wear_amount=.5, grain=1, dust=.25)
material('poly', (.036, .037, .038), .78, 0, wear=(.10, .10, .10), wear_amount=.6, dust=.55)
material('grip', (.036, .037, .038), .84, 0, wear=(.10, .10, .10), wear_amount=.6, stipple=1, dust=.55)
material('rubber', (.018, .018, .019), .88, 0, wear=(.05, .05, .05), wear_amount=.4, dust=.7)
material('magazine', (.075, .078, .082), .54, .65, wear=(.45, .44, .42), wear_amount=.9, dust=.4)
material('paint', (.70, .69, .64), .6, 0, wear_amount=0, dust=.2)
material('red', (.42, .030, .018), .5, 0, wear_amount=.2, dust=.3)

# ------------------------------------------------------------------ barrel, flash hider and front sight
slots = lambda d, t: 1 - (.22 * (abs(math.sin(3 * t)) > .86) * (math.sin(t) > -.8) if -.4915 < d < -.4755 else 0)
lathe([(-.4960, .0062), (-.4998, .0070), (-.4998, .0098), (-.4988, .0108), (-.4925, .0108), (-.4920, .0108), (-.4910, .0108), (-.4760, .0108), (-.4750, .0108), (-.4700, .0108), (-.4690, .0100), (-.4680, .0085)], 'flash hider', 'steel', seg=60, shape=slots, angle=40)
lathe([(-.4965, .0062), (-.4700, .0058), (-.4700, .0001)], 'flash hider bore', 'rubber', seg=20)
lathe([(-.4690, .0080), (-.4688, .0100), (-.4655, .0100), (-.4650, .0082), (-.4645, .0082), (-.4640, .0098), (-.4600, .0098), (-.4595, .0082)], 'crush washer', 'steel', seg=32)
lathe([(-.4600, .0080), (-.4595, .0084), (-.3440, .0084), (-.3430, .0088), (-.2700, .0088)], 'barrel', 'steel', seg=32)
for lo, hi in ((-.3420, -.3230), (-.3010, -.2850)):
    lathe([(lo, .0085), (lo, .0118), (lo + .0012, .0128), (hi - .0012, .0128), (hi, .0118), (hi, .0085)], 'sight band', 'steel', seg=32)
    block((lo + .0010, -.0070, .1735), (hi - .0010, .0070, .1830), 'band foot', 'steel', bevel=.0012)
tower = plate([(-.3405, .1960), (-.3400, .2420, .003), (-.3330, .2520, .004), (-.3180, .2520, .004), (-.2850, .2140, .003), (-.2850, .1960)], -.0058, .0058, 'sight tower', 'steel', bevel=.0013, steps=3)
cut(tower, plate([(-.3320, .2130, .002), (-.3320, .2370, .002), (-.3260, .2440, .003), (-.3210, .2440, .003), (-.2960, .2150, .002), (-.2970, .2130, .001)], -.02, .02, 'tower hole', 'steel', bevel=0))
cut(tower, plate([(-.3260, .1960), (-.3260, .2050, .002), (-.2990, .2050, .002), (-.2990, .1960)], -.02, .02, 'tower gap', 'steel', bevel=0))
for side in (-1, 1): plate([(-.3390, .2420), (-.3375, .2560, .003), (-.3330, .2593, .003), (-.3230, .2593, .003), (-.3180, .2550, .003), (-.3160, .2420)], side * .0062, side * .0088, 'sight ear', 'steel', bevel=.0008)
block((-.3395, -.0088, .2415), (-.3165, .0088, .2455), 'ear base', 'steel', bevel=.0010)
lathe([(.2450, .0034), (.2468, .0034), (.2470, .0014), (.2560, .0011), (.2562, .0001)], 'sight post', 'steel', seg=16, origin=(-.3280, 0, 0), axis='z')
plate([(-.3460, .1700), (-.3460, .1755, .001), (-.3300, .1755), (-.3270, .1700, .001)], -.0045, .0045, 'bayonet lug', 'steel', bevel=.0009)
torus((-.2900, 0, .1585), .0088, .0013, 'front swivel', 'steel', axis='x', seg=28, tube=8, squash=1.35)
lathe([(-.2700, .0060), (-.2700, .0050)], 'gas tube', 'steel', seg=12, origin=(0, 0, .2080))
sweep([(-.2950, 0, .2095), (-.2820, 0, .2095), (-.2700, 0, .2095)], .0030, 'gas tube', 'bolt', seg=10, smooth=2)

# ------------------------------------------------------------------ rail handguard
HB = [(.0100, .2170), (.0165, .2150), (.0245, .2060), (.0262, .2000), (.0262, .1790), (.0245, .1730), (.0165, .1655), (.0100, .1640)]
octagon = [(y, z) for y, z in HB] + [(-y, z) for y, z in reversed(HB)]
shell = loft([[Vector((x, y * k, .19 + (z - .19) * k)) for y, z in octagon] for x, k in ((-.2795, .90), (-.2785, .97), (-.2770, 1), (.0050, 1), (.0065, .97), (.0070, .90))], 'handguard', 'alloy', angle=20)
holes = []
for side in (-1, 1):
    for up in (-1, 1):
        for i in range(10):
            h = lathe([(-.0060, .0042), (.0060, .0042)], 'vent', 'alloy', seg=16, origin=(0, 0, 0), axis='z')
            h.data.transform(Matrix.Translation((-.2600 + i * .0270, side * .0212, .19 + up * .0207)) @ Vector((0, 0, 1)).rotation_difference(Vector((0, side * .72, up * .69))).to_matrix().to_4x4()); holes.append(h)
cut(shell, *holes)
def rail(lo, hi, at, axis, teeth=.0100, mat='alloy'):
    """A toothed accessory rail. axis: which way it faces."""
    turn = {'up': 0, 'right': -math.pi / 2, 'left': math.pi / 2, 'down': math.pi}[axis]
    m = Matrix.Translation(at) @ Matrix.Rotation(turn, 4, 'X')
    obs = [block((lo, -.0078, -.0040), (hi, .0078, .0012), 'rail base', mat, bevel=.0008)]
    for i in range(int((hi - lo) / teeth + .3)):
        x = lo + .0006 + i * teeth
        obs.append(block((x, -.0104, .0006), (x + .0054, .0104, .0046), 'rail tooth', mat, bevel=.0007, steps=1, taper=lambda c: setattr(c, 'y', c.y * (1 if c.z < 0 else .80))))
    for o in obs: o.data.transform(m)
rail(-.2790, .0060, (0, 0, .2170), 'up'); rail(-.2790, .0060, (0, 0, .1640), 'down')
for side, name in ((1, 'right'), (-1, 'left')):
    rail(-.2790, -.2480, (0, side * .0290, .1900), name)
    # Ladder covers over the side rails
    c = plate([(-.2470, .1735, .003), (-.2470, .2065, .003), (.0040, .2065, .003), (.0040, .1735, .003)], side * .0240, side * .0352, 'rail cover', 'poly', bevel=.0026, steps=3)
    for i in range(20): block((-.2400 + i * .0120, side * .0340, .1780), (-.2338 + i * .0120, side * .0364, .2020), 'cover rib', 'poly', bevel=.0010, steps=2)
lathe([(.0060, .0215), (.0066, .0236), (.0080, .0240), (.0180, .0240), (.0290, .0205), (.0300, .0185)], 'delta ring', 'steel', seg=56, shape=lambda d, t: 1 - (.02 * (.5 + .5 * math.cos(28 * t)) if .009 < d < .017 else 0), angle=45)

# Vertical foregrip
lathe([(.0440, .0001), (.0440, .0085), (.0452, .0108), (.0540, .0112), (.0548, .0102), (.0560, .0102), (.0568, .0124), (.0600, .0130)] + [v for i in range(8) for v in ((.0640 + i * .0095, .0131), (.0668 + i * .0095, .0121), (.0692 + i * .0095, .0121), (.0720 + i * .0095, .0131))] + [(.1440, .0120), (.1500, .0126), (.1540, .0140), (.1556, .0140)],
      'foregrip', 'poly', seg=36, origin=(-.1610, 0, 0), axis='z', angle=30)
plate([(-.1800, .1545, .002), (-.1800, .1620, .002), (-.1420, .1620, .002), (-.1420, .1545, .002)], -.0140, .0140, 'foregrip clamp', 'poly', bevel=.0016, steps=3)
lathe([(.0130, .0050), (.0172, .0050), (.0180, .0042), (.0180, .0001)], 'clamp nut', 'steel', seg=24, origin=(-.1610, 0, .1590), axis='y', shape=lambda d, t: 1 - .10 * (.5 + .5 * math.cos(12 * t)))

# ------------------------------------------------------------------ upper receiver
U = [(.0290, .2095, .1700, .0150, 3.0), (.0305, .2130, .1660, .0166, 3.4), (.2130, .2130, .1660, .0166, 3.4), (.2190, .2125, .1680, .0160, 3.2), (.2240, .2110, .1700, .0150, 3.0)]
upper = loft([section(x, t, l, h, p, 48) for x, t, l, h, p in U], 'upper receiver', 'alloy', angle=40)
cut(upper, plate([(.0520, .1820, .003), (.0520, .2030, .003), (.1200, .2030, .003), (.1200, .1820, .003)], .0040, .0300, 'port', 'alloy', bevel=0))
lathe([(.0525, .0001), (.0525, .0120), (.0790, .0120), (.0795, .0112), (.0850, .0112), (.0855, .0120), (.1195, .0120)], 'carrier', 'bolt', 'bolt', seg=40, origin=(0, 0, .1920))
for i in range(5): block((.0920 + i * .0045, .0100, .1885), (.0940 + i * .0045, .0128, .1965), 'carrier cut', 'steel', 'bolt', bevel=.0003, steps=1)
sweep([(.0500, .0170, .1790), (.0850, .0170, .1790), (.1220, .0170, .1790)], .0017, 'cover hinge', 'steel', seg=10, smooth=1)
cover = plate([(.0530, .1580, .002), (.0530, .1785, .001), (.1190, .1785, .001), (.1190, .1580, .002)], .0168, .0186, 'port cover', 'steel', bevel=.0005)
for x in (.0620, .1080): block((x - .0040, .0182, .1615), (x + .0040, .0196, .1660), 'cover dimple', 'steel', bevel=.0007)
plate([(.1250, .1840, .002), (.1290, .2040, .003), (.1420, .2000, .003), (.1480, .1840, .002)], .0140, .0250, 'deflector', 'alloy', bevel=.0030, steps=3)
for d in (('forward assist', 'alloy', [(-.0320, .0040), (-.0300, .0078), (.0300, .0078), (.0310, .0070)]), ('assist button', 'steel', [(.0290, .0048), (.0370, .0048), (.0372, .0066), (.0384, .0072), (.0420, .0072), (.0432, .0060), (.0434, .0001)])):
    o = lathe(d[2], d[0], d[1], seg=32, origin=(0, 0, 0)); o.data.transform(Matrix.Translation((.1780, .0192, .1925)) @ Matrix.Rotation(math.radians(9), 4, 'Z'))
rail(.0320, .2040, (0, 0, .2150), 'up')
plate([(.2030, .2055, .001), (.2030, .2125, .002), (.2300, .2125, .002), (.2300, .2055, .001)], -.0070, .0070, 'charging handle', 'alloy', bevel=.0010)
handle = [(.2215, -.0205), (.2215, .0205)]
block((.2205, -.0215, .2050), (.2290, .0215, .2125), 'charging latch bar', 'alloy', bevel=.0016, steps=3)
for i in range(6): block((.2200, -.0212 + i * .0021, .2060), (.2215, -.0201 + i * .0021, .2115), 'latch tooth', 'steel', bevel=.0002, steps=1)

# Folding rear sight
block((.1560, -.0125, .2185), (.2010, .0125, .2235), 'sight base', 'alloy', bevel=.0012)
for side in (-1, 1): plate([(.1640, .2225), (.1700, .2370, .003), (.1790, .2425, .003), (.1880, .2400, .003), (.1970, .2225)], side * .0085, side * .0118, 'sight wing', 'alloy', bevel=.0009)
torus((.1840, 0, .2335), .0042, .0012, 'aperture', 'steel', axis='x', seg=24, tube=8)
block((.1826, -.0024, .2230), (.1854, .0024, .2298), 'aperture stem', 'steel', bevel=.0005)
for side in (-1, 1): lathe([(side * .0112, .0058), (side * .0160, .0058), (side * .0168, .0050), (side * .0168, .0001)], 'windage knob', 'steel', seg=40, origin=(.1905, 0, .2310), axis='y', shape=lambda d, t: 1 - .07 * (.5 + .5 * math.cos(20 * t)))
lathe([(.0120, .0046), (.0150, .0046), (.0156, .0036), (.0156, .0001)], 'sight screw', 'steel', seg=6, origin=(.1640, 0, .2205), axis='y')

# ------------------------------------------------------------------ lower receiver
plate([(.0330, .1690, .002), (.0330, .1580, .004), (.0470, .1540, .004), (.0470, .1360), (.1180, .1360), (.1190, .1405, .004), (.1650, .1405, .004), (.1680, .1360, .002), (.2030, .1360, .003), (.2100, .1520, .008), (.2260, .1560, .006), (.2260, .1690, .002)], -.0128, .0128, 'lower receiver', 'alloy', bevel=.0020, steps=3)
plate([(.0420, .1700, .003), (.0420, .1250, .002), (.1120, .1080, .002), (.1190, .1080, .002), (.1190, .1700, .003)], -.0152, .0152, 'magazine well', 'alloy', bevel=.0024, steps=3)
plate([(.0405, .1300, .001), (.0405, .1240, .001), (.1130, .1062, .001), (.1185, .1062, .001), (.1185, .1115, .001)], -.0164, .0164, 'well lip', 'alloy', bevel=.0014, steps=3)
for side in (-1, 1):
    plate([(.0520, .1320, .003), (.0520, .1500, .003), (.0980, .1500, .003), (.1010, .1200, .003)], side * .0148, side * .0158, 'well panel', 'alloy', bevel=.0006)
    for x, z, r in ((.0420, .1630, .0044), (.2020, .1620, .0044)): lathe([(side * .0100, r), (side * .0172, r), (side * .0180, r - .0008), (side * .0180, r * .55), (side * .0172, r * .45), (side * .0172, .0001)], 'takedown pin', 'steel', seg=24, origin=(x, 0, z), axis='y')
    for x, z in ((.1360, .1500), (.1560, .1560)): lathe([(side * .0110, .0026), (side * .0133, .0026), (side * .0137, .0020), (side * .0137, .0001)], 'pin', 'steel', seg=16, origin=(x, 0, z), axis='y')
    lathe([(side * .0110, .0062), (side * .0148, .0062), (side * .0156, .0054), (side * .0156, .0001)], 'selector', 'steel', seg=28, origin=(.1750, 0, .1545), axis='y')
plate([(.1720, .1525, .001), (.1720, .1565, .001), (.1960, .1580, .002), (.1970, .1535, .002)], -.0190, -.0150, 'selector lever', 'steel', bevel=.0010)
for x, m in ((.1605, 'paint'), (.1665, 'red')): lathe([(-.0125, .0012), (-.01305, .0012), (-.01305, .0001)], 'mark', m, seg=10, origin=(x, 0, .1640), axis='y')
plate([(.1130, .1430, .003), (.1130, .1680, .003), (.1330, .1680, .003), (.1330, .1430, .003)], .0120, .0165, 'release fence', 'alloy', bevel=.0014)
plate([(.1175, .1490, .002), (.1175, .1600, .002), (.1275, .1600, .002), (.1275, .1490, .002)], .0150, .0188, 'magazine release', 'steel', bevel=.0010)
for i in range(4): block((.1185, .0183, .1503 + i * .0024), (.1265, .0193, .1515 + i * .0024), 'release rib', 'steel', bevel=.0003, steps=1)
plate([(.1120, .1440, .001), (.1110, .1560, .001), (.1070, .1590, .002), (.1070, .1700, .003), (.1210, .1700, .003), (.1210, .1590, .002), (.1170, .1560, .001), (.1170, .1440, .001)], -.0186, -.0140, 'bolt catch', 'steel', bevel=.0012)
lathe([(.2100, .0170), (.2110, .0190), (.2260, .0190), (.2270, .0182), (.2300, .0182), (.2310, .0170)], 'buffer tower', 'alloy', seg=48, origin=(0, 0, .1840))
guard = plate([(.1130, .1130, .003), (.1130, .1075, .002), (.1500, .1050, .006), (.1720, .1070, .002), (.1720, .1130, .002), (.1500, .1090, .006)], -.0062, .0062, 'trigger guard', 'alloy', bevel=.0012)
block((.1650, -.0062, .1065), (.1740, .0062, .1420), 'guard post', 'alloy', bevel=.0014)
sweep([(.1440, 0, .1450), (.1470, 0, .1350), (.1490, 0, .1260), (.1440, 0, .1140)], lambda t: .0052 - .0018 * t, 'trigger', 'steel', seg=14, flat=.9)

# ------------------------------------------------------------------ grip, magazine and stock
column([(.0440, .2110, .2465, .0125, 3.0), (.0455, .2090, .2485, .0142, 3.0), (.0520, .2060, .2475, .0148, 2.8), (.0720, .1965, .2350, .0142, 2.6), (.0860, .1900, .2270, .0138, 2.6), (.0895, .1840, .2250, .0136, 2.6), (.0925, .1800, .2230, .0136, 2.6), (.0965, .1840, .2210, .0136, 2.6), (.1080, .1790, .2140, .0134, 2.6), (.1240, .1730, .2075, .0130, 2.7), (.1330, .1690, .2090, .0128, 2.9), (.1400, .1690, .2150, .0126, 3.2)], 'pistol grip', 'grip', tilt=.16)
def box_ring(x, z, turn, long, half, inset=0):
    c, s = math.cos(turn), math.sin(turn); r = .0028
    pts = [(-long + r, -half), (long - r, -half), (long, -half + r), (long, half - r), (long - r, half), (-long + r, half), (-long, half - r), (-long, -half + r)]
    return [Vector((x + a * c, b, z + a * s)) for a, b in pts]
curve = lambda t: (.0745 + .0030 * t - .0245 * t ** 2.1, .1400 - .1295 * t, -math.radians(2 + 15 * t))    # centre and lean, top to bottom
loft([box_ring(*curve(i / 16), .0318, .0104) for i in range(17)], 'magazine', 'magazine', 'magazine', angle=25)
for side in (-1, 1):
    for off in (-.0190, 0, .0190):
        rings = []
        for i in range(11):
            x, z, a = curve(.24 + i * .066); c, s = math.cos(a), math.sin(a)
            rings.append([Vector((x + (off + u) * c, side * (.0100 + v), z + (off + u) * s)) for u, v in ((-.0042, 0), (-.0030, .0014), (.0030, .0014), (.0042, 0))])
        loft(rings, 'magazine rib', 'magazine', 'magazine', angle=40)
for side in (-1, 1): plate([(.0430, .1380), (.0430, .1435, .002), (.0720, .1470, .003), (.1055, .1470, .003), (.1055, .1360)], side * .0068, side * .0102, 'feed lip', 'magazine', 'magazine', bevel=.0008)
cartridge(.0455, .1030, .1448, .0048, neck=.60)
x, z, a = curve(1); loft([[p - Vector((0, 0, d)) for p in box_ring(x, z, a, .0318 + g, .0104 + g)] for d, g in ((-.0040, .0006), (-.0030, .0016), (.0000, .0016), (.0010, .0008))], 'floor plate', 'steel', 'magazine')

B = [(.2280, .2020, .1620, .0150, 2.6), (.2300, .2060, .1570, .0172, 2.8), (.2340, .2080, .1535, .0182, 3.0), (.2600, .2082, .1500, .0186, 3.0), (.2900, .2084, .1435, .0186, 3.0), (.3300, .2086, .1295, .0186, 3.0), (.4000, .2088, .1060, .0188, 3.2), (.4600, .2089, .0865, .0190, 3.3), (.4900, .2089, .0775, .0192, 3.4)]
rings = [section(x, *keyed(B, x), 40) for x in sorted({b[0] for b in B} | {.24 + .0125 * i for i in range(20)})]
lean = lambda ring, k: [Vector((v.x - k * .0130 * (.2089 - v.z) / .131, v.y, v.z)) for v in ring]
loft([lean(r, max(0, (r[0].x - .30) / .19)) for r in rings], 'stock', 'grip', angle=40)
pad = [section(x, .2092 - i, .0772 + i, .0194 - i, 3.4, 40) for x, i in ((.4895, .0014), (.4900, 0), (.4920, 0), (.4924, .0008), (.4938, .0008), (.4942, 0), (.4980, 0), (.4998, .0016))]
loft([lean(r, 1) for r in pad], 'butt plate', 'rubber', angle=40)
trap = plate([(.4960, .1250, .002), (.4960, .1750, .002), (.4990, .1750, .002), (.4990, .1250, .002)], -.0100, .0100, 'trap door', 'steel', bevel=.0008); trap.data.transform(Matrix.Translation((-.0052, 0, 0)))
torus((.4580, 0, .0765), .0105, .0014, 'rear swivel', 'steel', axis='x', seg=28, tube=8, squash=1.05)
block((.4520, -.0060, .0830), (.4640, .0060, .0900), 'swivel mount', 'steel', bevel=.0014)
lathe([(-.0193, .0001), (-.0193, .0030), (-.0180, .0034)], 'stock screw', 'steel', seg=16, origin=(.4700, 0, .1900), axis='y')

# Enemies carry this rifle too, so the file includes a light copy.
export(1.00, 0, flip=True, zones=((.17, .255, .040, .128), (.262, .480, .100, .200)), lod=5000)
