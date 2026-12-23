"""Gives the soldier real surface maps without touching its mesh, skeleton or clips.

    blender -b --factory-startup -P scripts/blender/soldier.py -- <original.glb> <out.glb> [--size 2048]

The original is the single-texture model: git show 5a7ba09:assets/models/soldier.glb > original.glb
Occlusion and object-space positions are baked in the rest pose. Surfaces are told apart by the
painted colour, then get their own relief, roughness and dirt. Only images and materials are replaced
in the file, so animation data stays byte for byte the same.
"""
import bpy, json, os, struct, sys, tempfile
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[:2]
SIZE = int(args[args.index('--size') + 1]) if '--size' in args else 2048
rng = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scene = bpy.context.scene
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE'); rig.data.pose_position = 'REST'
body = next(o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups)
for o in list(bpy.data.objects):
    if o not in (rig, body): bpy.data.objects.remove(o)

# ---------------------------------------------------------------- baking
scene.render.engine = 'CYCLES'; scene.cycles.samples = 48; scene.cycles.use_denoising = False
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = d.type == 'METAL'
    scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
except Exception as error: print('CPU bake:', error)
mat = body.data.materials[0]; tree = mat.node_tree
source = next(n.image for n in tree.nodes if n.type == 'TEX_IMAGE' and n.image)
tree.nodes.clear()
target = tree.nodes.new('ShaderNodeTexImage'); out = tree.nodes.new('ShaderNodeOutputMaterial')
shade = tree.nodes.new('ShaderNodeEmission'); tree.links.new(shade.outputs[0], out.inputs['Surface'])
geo = tree.nodes.new('ShaderNodeNewGeometry')
near = tree.nodes.new('ShaderNodeAmbientOcclusion'); near.samples = 32; near.inputs['Distance'].default_value = .05
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = body; body.select_set(True)

def baked(name, socket):
    image = bpy.data.images.new(name, SIZE // 2, SIZE // 2, float_buffer=True); image.colorspace_settings.name = 'Non-Color'
    target.image = image; tree.nodes.active = target; tree.links.new(socket, shade.inputs['Color'])
    bpy.ops.object.bake(type='EMIT', use_clear=True, margin=12)
    return pixels(image).repeat(2, 0).repeat(2, 1)

def pixels(image):
    px = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32); image.pixels.foreach_get(px)
    return px.reshape(image.size[1], image.size[0], 4)[:, :, :3]

def blur(a, r):
    """Three box passes, wrapping at the borders."""
    r = max(1, int(round(r * SIZE / 2048)))
    for _ in range(3):
        for axis in (0, 1):
            pad = [(0, 0)] * a.ndim; pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(a, pad, mode='wrap'), axis=axis, dtype=np.float64)
            hi = np.take(c, range(2 * r + 1, c.shape[axis]), axis=axis); lo = np.take(c, range(0, c.shape[axis] - 2 * r - 1), axis=axis)
            a = ((hi - lo) / (2 * r + 1)).astype(np.float32)
    return a

def smooth(x, lo, hi):
    t = np.clip((x - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)

def noise(r):
    n = blur(rng.standard_normal((SIZE, SIZE)).astype(np.float32), r); return (n - n.mean()) / n.std()

occlusion = blur(baked('occlusion', near.outputs['AO']), 1)[:, :, 0]
place = baked('place', geo.outputs['Position'])
source.scale(SIZE, SIZE); base = blur(pixels(source), 1) * .5 + pixels(source) * .5

# ---------------------------------------------------------------- surfaces
r, g, b = np.moveaxis(blur(base, 3), 2, 0)
value = np.maximum(np.maximum(r, g), b); low = np.minimum(np.minimum(r, g), b); sat = (value - low) / np.maximum(value, 1e-4)
height_z = place[:, :, 2]
skin = smooth(r - b, .22, .34) * smooth(value, .55, .72)
tan = smooth(r - b, .035, .085) * smooth(value, .12, .22) * (1 - skin)
helmet = smooth(height_z, .826, .836) * smooth(value, .16, .26) * (1 - skin)
black = 1 - smooth(value, .13, .20)
tan = tan * (1 - helmet); black = black * (1 - helmet)
cloth = np.clip(1 - skin - tan - helmet - black, 0, 1)

# ---------------------------------------------------------------- relief
light = base @ np.array([.3, .59, .11], dtype=np.float32)
painted = np.clip((light - blur(light, 10)) / (blur(light, 24) + .05), -.6, .6)      # seams, straps and laces already drawn
v, u = np.mgrid[0:SIZE, 0:SIZE].astype(np.float32) * (2048 / SIZE)
twill = np.sin((u + v) * 2 * np.pi / 5) * .5 + np.sin((u - v) * 2 * np.pi / 10) * .2
basket = np.sign(np.sin(u * np.pi / 6) * np.sin(v * np.pi / 6)) * np.abs(np.sin(u * 2 * np.pi / 4)) * .5
folds = noise(26) * .5 + noise(12) * .25
leather = np.abs(noise(3)) * -.5
grit = noise(1)
relief = painted * 2.2 + cloth * (twill * .13 + folds * .55) + tan * (basket * .20 + folds * .12) + black * leather * .12 + helmet * grit * .05
dx = (np.roll(relief, -1, 1) - np.roll(relief, 1, 1)); dy = (np.roll(relief, -1, 0) - np.roll(relief, 1, 0))
normal = np.dstack([-dx * .85, -dy * .85, np.ones_like(dx)]); normal /= np.linalg.norm(normal, axis=2, keepdims=True)

# ---------------------------------------------------------------- colour
flat = np.clip(blur(light, 60) / (light + .04), .6, 1.6)[:, :, None]                 # some of the painted shading goes: the scene lights it now
colour = base * (1 + (flat - 1) * .25 * (1 - skin[:, :, None]))
patch = noise(40); fine = noise(2)
colour = colour * (1 + .07 * patch + .035 * fine)[:, :, None]
gain = 1.0 + .30 * cloth + .12 * tan + .45 * black + .10 * helmet
colour = colour * gain[:, :, None] + (black * .030)[:, :, None]
worn = smooth(painted, .10, .32) * smooth(noise(5), -.2, 1.0)                         # raised threads and edges fade
colour += (worn * (.10 * tan + .07 * cloth + .06 * black + .05 * helmet))[:, :, None]
mud = np.clip(smooth(.20 - height_z, 0, .20) * .50 + smooth(noise(18), .7, 1.9) * .22 * (height_z < .75), 0, 1) * smooth(noise(24) * .7 + noise(6) * .5 + patch * .4, -1.2, 1.6) * (1 - skin)
knees = np.exp(-((height_z - .30) / .035) ** 2) * smooth(noise(8), -.4, 1.2) * .45 * (np.abs(place[:, :, 0]) < .13)
mud = np.clip(mud + knees * (1 - skin), 0, .85)
colour = colour * (1 - mud[:, :, None] * .8) + np.array([.33, .27, .20], dtype=np.float32) * (mud[:, :, None] * .8)
crease = 1 - .35 * smooth(.62 - occlusion, 0, .5); colour = colour * crease[:, :, None]

rough = cloth * .90 + tan * .84 + helmet * .66 + skin * .52 + black * .56 + .05 * patch * (1 - skin) + .03 * fine - .08 * worn
rough = np.clip(rough * (1 - mud) + mud * .95, .3, 1)
orm = np.dstack([np.clip(.25 + .85 * occlusion, 0, 1), rough, np.zeros_like(rough)])
print('SHARES', {k: round(float(m.mean()), 3) for k, m in dict(skin=skin, tan=tan, helmet=helmet, black=black, cloth=cloth, mud=mud).items()})

# ---------------------------------------------------------------- file
def encoded(name, rgb, quality):
    image = bpy.data.images.new(name, SIZE, SIZE, float_buffer=False); image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(np.dstack([np.clip(rgb, 0, 1), np.ones((SIZE, SIZE))]).astype(np.float32).ravel())
    path = os.path.join(tempfile.mkdtemp(), name + '.webp'); image.filepath_raw = path; image.file_format = 'WEBP'
    image.save(quality=quality)
    with open(path, 'rb') as f: return f.read()
images = [('colour', encoded('colour', colour, 84)), ('normal', encoded('normal', normal * .5 + .5, 80)), ('orm', encoded('orm', orm, 78))]

raw = open(SRC, 'rb').read(); n = struct.unpack('<I', raw[12:16])[0]
doc = json.loads(raw[20:20 + n]); blob = raw[28 + n:]
old = doc['images'][0]['bufferView']; views, data = [], bytearray()
def add(chunk, **extra):
    while len(data) % 4: data.append(0)
    views.append(dict(buffer=0, byteOffset=len(data), byteLength=len(chunk), **extra)); data.extend(chunk)
moved = {}
for i, view in enumerate(doc['bufferViews']):
    if i == old: continue
    moved[i] = len(views); start = view.get('byteOffset', 0)
    add(blob[start:start + view['byteLength']], **{k: view[k] for k in ('byteStride', 'target') if k in view})
for a in doc['accessors']:
    if 'bufferView' in a: a['bufferView'] = moved[a['bufferView']]
doc['images'] = []; doc['textures'] = []
for name, chunk in images:
    doc['images'].append(dict(bufferView=len(views), mimeType='image/webp', name=name)); add(chunk)
    doc['textures'].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(doc['images']) - 1))))
for key in ('extensionsUsed', 'extensionsRequired'): doc[key] = sorted({*doc.get(key, []), 'EXT_texture_webp'})
doc['materials'] = [dict(name='soldier', doubleSided=True, normalTexture=dict(index=1), occlusionTexture=dict(index=2),
    pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2), metallicFactor=1, roughnessFactor=1))]
for clip, name in zip(doc['animations'], ('die', 'run', 'walk', 'aim')): clip['name'] = name
doc['bufferViews'] = views; doc['buffers'] = [dict(byteLength=len(data))]
text = json.dumps(doc, separators=(',', ':'), ensure_ascii=False).encode(); text += b' ' * (-len(text) % 4); data += b'\0' * (-len(data) % 4)
with open(OUT, 'wb') as f:
    f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(data))); f.write(struct.pack('<I4s', len(text), b'JSON') + text); f.write(struct.pack('<I4s', len(data), b'BIN\0') + data)
print('EXPORTED', OUT, os.path.getsize(OUT), [(k, len(v)) for k, v in images])
