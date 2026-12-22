"""Builds assets/models/M24.glb. See kit.py for usage and conventions."""
import sys; sys.path.insert(0, __file__.rsplit('/', 1)[0])
from kit import *

BORE, SCOPE = .1313, .1837          # heights of the barrel and scope axes
SHIFT = -.0131                      # the box is centred, the barrel is not: the bolt knob sticks out
gun['bore'] = BORE
for name in ('body', 'bolt', 'magazine'): parts[name] = []

material('stock', (.082, .102, .047), .64, 0, wear=(.21, .22, .14), wear_amount=.7, stipple=1, dust=.55)
material('riser', (.030, .032, .031), .62, 0, wear=(.12, .12, .11), wear_amount=.5, dust=.5)
material('rubber', (.018, .018, .019), .88, 0, wear=(.05, .05, .05), wear_amount=.4, dust=.7)
material('steel', (.040, .042, .046), .42, .85, wear=(.46, .44, .41), wear_amount=1, grain=.4)
material('bolt', (.44, .435, .42), .32, .70, wear=(.55, .54, .52), wear_amount=.5, grain=1, dust=.25)
material('scope', (.024, .025, .027), .50, .55, wear=(.42, .41, .39), wear_amount=.9, dust=.4)
material('paint', (.70, .69, .64), .6, 0, wear_amount=0, dust=.2)
material('red', (.42, .030, .018), .5, 0, wear_amount=.2, dust=.3)
material('glass', (.035, .022, .070), .06, .9)


# ------------------------------------------------------------------ barrel and suppressor
S = .0177
lathe([(-.4985, .0048), (-.4990, .0056), (-.4990, .0128), (-.4978, .0150), (-.4950, S - .0012), (-.4935, S), (-.4800, S), (-.4793, S - .0008), (-.4775, S - .0008), (-.4768, S),
       (-.4130, S), (-.4123, S - .0008), (-.4105, S - .0008), (-.4098, S), (-.3950, S), (-.3925, S - .0016), (-.3870, .0136), (-.3862, .0128), (-.3862, .008)],
      'suppressor', 'steel', seg=36, shape=lambda d, t: 1 - (.05 * (abs(math.cos(3 * t)) > .93) if -.4075 < d < -.3955 else 0))
lathe([(-.4985, .0048), (-.470, .0046)], 'bore', 'rubber', seg=16)
lathe([(-.388, .0100), (-.384, .0108), (-.376, .0108), (-.3745, .0102)], 'collar', 'steel', seg=36, shape=knurl(18, .07, -.385, -.3755))
flutes = lambda d, t: 1 - .17 * max(0, math.cos(6 * t)) ** 2.2 * max(0, min(1, (d + .352) / .012, (-.100 - d) / .016))
steps = [-.376, -.356] + [-.352 + .004 * i for i in range(4)] + [-.33, -.24, -.15] + [-.118 + .0045 * i for i in range(5)]
lathe([(x, .0094 + .0012 * (x + .376) / .28) for x in steps] + [(-.060, .0112), (-.030, .0132), (-.012, .0148), (.004, .0150)], 'barrel', 'steel', seg=48, shape=flutes, angle=50)

# ------------------------------------------------------------------ receiver
R = .0163
receiver = lathe([(-.0040, .0140), (-.0040, .0156), (-.0030, .0170), (.0020, .0170), (.0030, R), (.1690, R), (.1735, R - .0012), (.1760, R - .0034), (.1760, .0098), (.1700, .0096), (.0100, .0096), (.0060, .0060)], 'receiver', 'steel', seg=48)
cut(receiver, block((.0230, .0030, BORE - .0035), (.0860, .0300, BORE + .0125), 'port', 'steel', bevel=.0022, steps=3))
cut(receiver, block((.1440, .0040, BORE - .0052), (.1800, .0300, BORE + .0048), 'handle slot', 'steel', bevel=.001))
block((.1755, -.0078, .1130), (.2050, .0078, .1235), 'tang', 'steel', bevel=.002)
block((.1580, .0142, BORE + .0045), (.1770, .0178, BORE + .0085), 'safety', 'steel', bevel=.0012)
lathe([(-.0005, .0022), (.0014, .0030), (.0032, .0022)], 'safety tip', 'red', seg=12, origin=(.1745, .0176, BORE + .0068), axis='y')
for x in (-.0010, .1060): screw((x + .012, -.0159, BORE - .002), (0, -1, 0), .0019, 'side screw')

# ------------------------------------------------------------------ bolt (its own node, so it can be cycled)
spiral = lambda d, t: 1 - .13 * max(0, math.cos(4 * (t + d * 42))) ** 4 * (.030 < d < .134)
lathe([(.0120, .0060), (.0125, .0086)] + [(.028 + .0060 * i, .0088) for i in range(19)] + [(.1450, .0088), (.1750, .0088)], 'bolt body', 'bolt', 'bolt', seg=32, shape=spiral, angle=50)
lathe([(.1745, .0085), (.1750, .0130), (.1762, .0142), (.1850, .0142), (.1880, .0136), (.1945, .0104), (.1962, .0086), (.1962, .0050), (.1945, .0046), (.1945, .0030), (.1975, .0026), (.1980, .0001)], 'shroud', 'steel', 'bolt', seg=36,
      shape=lambda d, t: 1 - (.045 * (abs(math.sin(4 * t)) > .9) if .177 < d < .187 else 0))
lathe([(.1470, .0086), (.1475, .0112), (.1570, .0112), (.1575, .0086)], 'handle collar', 'bolt', 'bolt', seg=32)
sweep([(.1525, .0070, BORE), (.1530, .0200, BORE - .0010), (.1560, .0320, BORE - .0075), (.1600, .0440, BORE - .0170)], lambda t: .0050 - .0016 * math.sin(t * math.pi * .9), 'handle', 'bolt', 'bolt', seg=16)
knob = [(-.0125, .0030), (-.0112, .0056), (-.0085, .0082), (-.0060, .0094), (.0040, .0100), (.0070, .0088), (.0088, .0060), (.0093, .0001)]
k = lathe(knob, 'knob', 'steel', 'bolt', seg=48, origin=(0, 0, 0), axis='z', shape=lambda d, t: 1 - (.055 * (.5 + .5 * math.cos(16 * t)) if -.0065 < d < .0045 else 0))
k.data.transform(Matrix.Translation((.1622, .0502, BORE - .0225)) @ Vector((0, 0, 1)).rotation_difference(Vector((.18, .80, -.55))).to_matrix().to_4x4())

# ------------------------------------------------------------------ scope base, rings and scope
block((-.0010, -.0098, BORE + .0118), (.1650, .0098, .1530), 'rail base', 'steel', bevel=.0012)
for i in range(17): block((.0003 + i * .0098, -.0106, .1518), (.0057 + i * .0098, .0106, .1572), 'rail tooth', 'steel', bevel=.0007, steps=1, taper=lambda c: setattr(c, 'y', c.y * (1 if c.z > -.001 else .86)))
T = .0121
for x in (.0475, .1320):
    lathe([(-.0075, T - .0004), (-.0075, .0150), (-.0066, .0158), (.0066, .0158), (.0075, .0150), (.0075, T - .0004)], 'ring', 'scope', seg=40, origin=(x, 0, SCOPE), angle=40)
    block((x - .0075, -.0088, .1575), (x + .0075, .0088, .1735), 'ring foot', 'scope', bevel=.0012)
    block((x - .0085, -.0128, .1535), (x + .0085, .0128, .1605), 'ring clamp', 'scope', bevel=.0014)
    lathe([(.0120, .0044), (.0165, .0044), (.0172, .0036), (.0172, .0001)], 'clamp nut', 'steel', seg=6, origin=(x, 0, .1568), axis='y')
    for side in (-1, 1):
        block((x - .0070, side * .0168 - .0032, SCOPE - .0050), (x + .0070, side * .0168 + .0032, SCOPE + .0050), 'ring ear', 'scope', bevel=.0009)
        for dx in (-.0036, .0036): screw((x + dx, side * .0170, SCOPE + .0050), (0, 0, 1), .0021, 'ring screw')

lathe([(-.0890, .0215), (-.0955, .0222), (-.0955, .0248), (-.0945, .0260), (-.0830, .0260), (-.0822, .0254), (-.0800, .0254), (-.0792, .0260), (-.0370, .0252), (-.0300, .0240), (.0180, .0150), (.0280, .0128), (.0340, T), (.0760, T),
       (.0770, .0140), (.0800, .0158), (.1080, .0158), (.1110, .0140), (.1120, T), (.1500, T), (.1560, .0130), (.1600, .0160), (.1610, .0178), (.1720, .0178), (.1730, .0170), (.1760, .0176), (.1880, .0196), (.1960, .0206),
       (.2060, .0210), (.2068, .0203), (.2090, .0203), (.2098, .0210), (.2270, .0210), (.2290, .0200), (.2290, .0182), (.2230, .0176)],
      'scope tube', 'scope', seg=56, origin=(0, 0, SCOPE), angle=30)
lathe([(.1615, .0170), (.1618, .0190), (.1626, .0195), (.1704, .0195), (.1712, .0190), (.1715, .0170)], 'zoom ring', 'rubber', seg=80, origin=(0, 0, SCOPE), shape=knurl(20, .06, .162, .171), angle=50)
lathe([(.2100, .0208), (.2106, .0219), (.2250, .0219), (.2258, .0208)], 'eyepiece grip', 'rubber', seg=80, origin=(0, 0, SCOPE), shape=knurl(20, .04, .2101, .2257), angle=50)
for d, r, sign in ((-.0885, .0216, -1), (.2238, .0178, 1)):
    lathe([(d + sign * .0030 * (k / 5 - 1) ** 2 * -1 + sign * .0012, r * k / 5 + .00005) for k in range(5, -1, -1)], 'lens', 'glass', seg=40, origin=(0, 0, SCOPE), angle=80)
def turret(axis, sign, base, reach, r, name):
    o, a, b = (.0940, 0, SCOPE), base, reach
    lathe([(sign * d, k) for d, k in ((a, r + .0016), (a + .0022, r + .0016), (a + .0030, r + .0004), (a + .0036, r), (b - .0016, r), (b - .0004, r - .0008), (b, r - .0022), (b, r * .45), (b - .0008, r * .42), (b - .0008, .0001))],
          name, 'scope', seg=64, origin=o, axis=axis, shape=lambda d, t: 1 - (.06 * (.5 + .5 * math.cos(16 * t)) if a + .0085 < abs(d) < b - .001 else 0), angle=45)
    for i in range(20):
        t = TAU * i / 20; tall = .0026 if i % 5 == 0 else .0015
        m = block((-.00022, -.00022, 0), (.00022, .00022, tall), 'index', 'paint', bevel=0)
        spin = {'z': Matrix.Rotation(t, 4, 'Z') @ Matrix.Translation((r, 0, a + .0046)), 'y': Matrix.Rotation(-math.pi / 2 * sign, 4, 'X') @ Matrix.Rotation(t, 4, 'Z') @ Matrix.Translation((r, 0, a + .0046))}[axis]
        m.data.transform(Matrix.Translation(o) @ spin)
turret('z', 1, .0140, .22461 - SCOPE, .0112, 'elevation')
turret('y', 1, .0140, .0300, .0100, 'windage')
turret('y', -1, .0140, .0479 + SHIFT, .0108, 'parallax')

# ------------------------------------------------------------------ stock
STOCK = [  # x, top, bottom, half width, squareness
    (-.1990, .1180, .0950, .0165, 3.0), (-.1955, .1235, .0885, .0208, 3.4), (-.1880, .1258, .0856, .0226, 3.8), (-.1500, .1262, .0848, .0232, 3.8), (-.0200, .1262, .0848, .0236, 3.8), (.0330, .1262, .0872, .0236, 3.6),
    (.0700, .1262, .0890, .0236, 3.4), (.1350, .1260, .0890, .0232, 3.2), (.1700, .1222, .0888, .0222, 2.9), (.1950, .1142, .0860, .0198, 2.6), (.2120, .1070, .0760, .0178, 2.5), (.2260, .1015, .0470, .0170, 2.6), (.2400, .0970, .0170, .0168, 2.8),
    (.2520, .0945, .0095, .0168, 3.0), (.2660, .0935, .0088, .0166, 3.0), (.2800, .0955, .0150, .0165, 2.8), (.2930, .1010, .0245, .0168, 2.7), (.3080, .1110, .0268, .0176, 2.8), (.3250, .1165, .0270, .0186, 3.0), (.3650, .1180, .0265, .0198, 3.2),
    (.3740, .1180, .0200, .0200, 3.3), (.3800, .1182, .0065, .0202, 3.4), (.3900, .1184, .0025, .0204, 3.6), (.4520, .1186, .0015, .0206, 3.8)]
xs = sorted({-.199, -.1975, -.1955, -.192, -.188, .452} | {-.18 + i * .02 for i in range(18)} | {.17 + i * .0062 for i in range(45)} - {x for x in ()})
stock = loft([section(x, *keyed(STOCK, x)) for x in xs if x <= .452], 'stock', 'stock', angle=40)
channel = lathe([(-.25, .0136), (.0000, .0168), (.1800, .0168)], 'channel', 'stock', seg=32); cut(stock, channel)
for side in (-1, 1):
    for i in range(3): cut(stock, block((-.1550 + i * .036, side * .0240 - .0048, .1015), (-.1290 + i * .036, side * .0240 + .0048, .1095), 'slot', 'stock', bevel=.0034, steps=3))
block((-.176, -.0085, .0815), (-.110, .0085, .0860), 'front rail', 'steel', bevel=.0008)
for i in range(7): block((-.1750 + i * .0094, -.0105, .0790), (-.1698 + i * .0094, .0105, .0824), 'front rail tooth', 'steel', bevel=.0006, steps=1)
for side in (-1, 1):
    lathe([(side * .0215, .0052), (side * .0245, .0052), (side * .0252, .0044), (side * .0252, .0024), (side * .0236, .0022), (side * .0236, .0001)], 'sling cup', 'steel', seg=20, origin=(-.1800, 0, .1055), axis='y')
    lathe([(side * .0185, .0062), (side * .0216, .0062), (side * .0224, .0052), (side * .0224, .0026), (side * .0206, .0024), (side * .0206, .0001)], 'rear sling cup', 'steel', seg=20, origin=(.4150, 0, .0300), axis='y')

# Cheek rest: a saddle over the comb, held by a thumb wheel
RISER = [(.2985, .1235, .1150, .0110, 2.4), (.3010, .1290, .1100, .0165, 2.6), (.3060, .1322, .1045, .0204, 2.8), (.3160, .1340, .0960, .0222, 3.0), (.3400, .1348, .0790, .0230, 3.2), (.3680, .1350, .0610, .0232, 3.4), (.3760, .1350, .0585, .0232, 3.4), (.4350, .1350, .0565, .0232, 3.4), (.4410, .1342, .0575, .0226, 3.2), (.4438, .1318, .0600, .0210, 3.0)]
loft([section(x, *keyed(RISER, x)) for x in sorted({r[0] for r in RISER} | {.31 + i * .0085 for i in range(15)})], 'cheek rest', 'riser', angle=40)
for side in (-1, 1):
    lathe([(side * .0215, .0092), (side * .0262, .0092), (side * .0272, .0082), (side * .0272, .0040), (side * .0262, .0036), (side * .0262, .0001)], 'cheek wheel', 'steel', seg=42, origin=(.3950, 0, .0800), axis='y', shape=lambda d, t: 1 - (.08 * (.5 + .5 * math.cos(14 * t)) if abs(d) < .0263 else 0), angle=45)

# Spacer and recoil pad
loft([section(x, .1186 - i, .0016 + i, .0206 - i, 3.8) for x, i in ((.4515, .0015), (.4555, .0015))], 'spacer gap', 'rubber')
loft([section(x, .1188 - i, .0012 + i, .0208 - i, 3.8) for x, i in ((.4550, .0006), (.4556, 0), (.4622, 0), (.4628, .0006))], 'spacer', 'steel')
pad = [section(x, .1190 - i, .0003 + i, .0212 - i, 3.6) for x, i in ((.4625, .0008), (.4635, 0), (.4690, 0), (.4696, .0012), (.4716, .0012), (.4722, 0), (.4766, 0), (.4772, .0012), (.4792, .0012), (.4798, 0), (.4900, 0), (.4955, .0010), (.4990, .0045))]
for ring in pad[-3:]:                                       # hollow for the shoulder
    for v in ring: v.x -= .0085 * max(0, 1 - ((v.z - .058) / .050) ** 2)
loft(pad, 'recoil pad', 'rubber', angle=40)

# ------------------------------------------------------------------ trigger group and magazine
block((.0600, -.0118, .0868), (.2030, .0118, .0902), 'bottom metal', 'steel', bevel=.0014)
sweep([(.1335, 0, .0880), (.1350, 0, .0730), (.1440, 0, .0585), (.1620, 0, .0545), (.1800, 0, .0580), (.1910, 0, .0700), (.1970, 0, .0880)], .0052, 'trigger guard', 'steel', seg=14, flat=.34, smooth=7)
sweep([(.1640, 0, .0890), (.1660, 0, .0800), (.1668, 0, .0715), (.1640, 0, .0625)], lambda t: .0040 - .0012 * t, 'trigger', 'bolt', seg=12, flat=.6)
for x in (.0600, .2000): screw((x + .004 * (x < .1) - .003 * (x > .1), 0, .0868), (0, 0, -1), .0034, 'action screw')
lean = lambda c: setattr(c, 'x', c.x - c.z * .07)
block((.0705, -.0104, .0500), (.1275, .0104, .0920), 'magazine', 'steel', 'magazine', bevel=.0022, steps=3, taper=lean)
block((.0695, -.0118, .0462), (.1310, .0118, .0520), 'floor plate', 'riser', 'magazine', bevel=.0018, steps=3)
for side in (-1, 1):
    for i in range(3): block((.0800 + i * .0145, side * .0104 - .0008, .0560), (.0875 + i * .0145, side * .0104 + .0008, .0850), 'rib', 'steel', 'magazine', bevel=.0007, taper=lean)
cartridge(.0745, .1270, .0935, .0054, neck=.66)
block((.1290, -.0052, .0790), (.1345, .0052, .0880), 'magazine catch', 'steel', bevel=.0012)

export(1.10, SHIFT, zones=((.205, .285, .0, .094), (-.0400, .0480, .080, .1160)), weighted=False)
