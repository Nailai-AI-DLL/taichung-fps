"""Unwraps finished parts into one atlas and bakes colour, normal and
occlusion/roughness/metalness maps from procedural wear.

Each material carries a 'spec' (see material() in kit.py). Wear sits on convex
edges, found by comparing a rounded normal with the real one. Dust sits in
crevices. The same rounded normal is baked, so hard edges catch light.
"""
import bpy, math
from mathutils import Matrix
import numpy as np


def _graph(mat, zones, k):
    """Rebuilds the node tree. Returns {channel: socket} ready to be emitted."""
    s, t = mat['spec'], mat.node_tree
    t.nodes.clear(); link = t.links.new
    def node(kind, **values):
        n = t.nodes.new(kind)
        for k, v in values.items():
            if k.startswith('_'): n.inputs[int(k[1:]) if k[1:].isdigit() else k[1:]].default_value = v
            else: setattr(n, k, v)
        return n
    def math_(op, a, b=0.0, clamp=False):
        n = node('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: link(v, n.inputs[i])
        return n.outputs[0]
    def ramp(v, lo, hi):
        n = node('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        link(v, n.inputs['Value']); n.inputs['From Min'].default_value = lo; n.inputs['From Max'].default_value = hi
        return n.outputs['Result']
    def mix(f, a, b):
        n = node('ShaderNodeMix', data_type='RGBA')
        link(f, n.inputs[0])
        for i, v in ((6, a), (7, b)):
            if isinstance(v, (tuple, list)): n.inputs[i].default_value = (*v[:3], 1)
            else: link(v, n.inputs[i])
        return n.outputs[2]
    place = node('ShaderNodeNewGeometry'); raw = place.outputs['Position']
    real = node('ShaderNodeVectorMath', operation='SCALE'); link(raw, real.inputs[0]); real.inputs['Scale'].default_value = 1 / k; pos = real.outputs[0]
    def noise(scale, detail=4, stretch=None):
        n = node('ShaderNodeTexNoise', _Scale=scale, _Detail=detail); v = pos
        if stretch:
            m = node('ShaderNodeVectorMath', operation='MULTIPLY'); link(pos, m.inputs[0]); m.inputs[1].default_value = stretch; v = m.outputs[0]
        link(v, n.inputs['Vector']); return n.outputs[0]

    # Convex edges
    bevel = node('ShaderNodeBevel', samples=6, _Radius=.0011 * k)
    dot = node('ShaderNodeVectorMath', operation='DOT_PRODUCT'); link(bevel.outputs[0], dot.inputs[0]); link(place.outputs['Normal'], dot.inputs[1])
    bend = math_('SUBTRACT', 1, dot.outputs['Value'])
    hollow = node('ShaderNodeAmbientOcclusion', samples=12, _Distance=.007 * k); hollow.only_local = False
    open_ = hollow.outputs['AO']
    edge = math_('MULTIPLY', ramp(bend, .006, .075), ramp(open_, .55, .85))
    chipped = ramp(noise(95, 6), .36, .56)
    fine = ramp(noise(520, 3), .42, .60)
    rub = math_('MULTIPLY', math_('MULTIPLY', edge, chipped), math_('ADD', .45, math_('MULTIPLY', fine, .55)))
    scratch = math_('MULTIPLY', ramp(noise(150, 2, (.10, 1.2, 1)), .645, .685), ramp(noise(14, 3), .50, .64))
    scratch = math_('MULTIPLY', scratch, .38)
    wear = math_('MULTIPLY', math_('MAXIMUM', rub, scratch), s['wear_amount'], True)
    dust = math_('MULTIPLY', math_('SUBTRACT', 1, ramp(open_, .30, .92)), math_('MULTIPLY', ramp(noise(40, 5), .30, .70), s['dust']))
    # Oil and handling: large soft patches
    patch = math_('SUBTRACT', noise(22, 5), .5); speck = math_('SUBTRACT', noise(900, 2), .5)

    c = s['colour']; tone = math_('ADD', 1, math_('ADD', math_('MULTIPLY', patch, .8), math_('MULTIPLY', speck, .22)))
    if s['wood']: tone = math_('MULTIPLY', tone, math_('ADD', .45, math_('MULTIPLY', ramp(noise(260, 5, (1, .6, .10)), .30, .72), 1.1)))
    rgb = node('ShaderNodeVectorMath', operation='SCALE'); rgb.inputs[0].default_value = tuple(c); link(tone, rgb.inputs['Scale'])
    colour = mix(wear, rgb.outputs[0], tuple(s['wear'])); colour = mix(dust, colour, (.115, .095, .070))
    rough = math_('ADD', s['rough'], math_('ADD', math_('MULTIPLY', patch, .34), math_('MULTIPLY', speck, s['noise'])))
    rough = math_('ADD', math_('SUBTRACT', rough, math_('MULTIPLY', wear, .12)), math_('MULTIPLY', dust, .35), True)
    metal = math_('MULTIPLY', math_('MAXIMUM', s['metal'], math_('MULTIPLY', wear, .9 if s['metal'] else 0)), math_('SUBTRACT', 1, dust), True)

    # Relief
    height = math_('MULTIPLY', speck, .10)
    if s['grain']: height = math_('ADD', height, math_('MULTIPLY', noise(420, 2, (.05, 1, 1)), .22 * s['grain']))
    if (s['stipple'] or s['checker']) and zones:
        xyz = node('ShaderNodeSeparateXYZ'); link(raw, xyz.inputs[0]); grip = None
        for x0, x1, z0, z1 in zones:
            box = math_('MULTIPLY', math_('MULTIPLY', ramp(xyz.outputs[0], x0, x0 + .004 * k), ramp(xyz.outputs[0], x1, x1 - .004 * k)), math_('MULTIPLY', ramp(xyz.outputs[2], z0, z0 + .004 * k), ramp(xyz.outputs[2], z1, z1 - .004 * k)))
            grip = box if grip is None else math_('MAXIMUM', grip, box)
        if s['checker']:            # diamonds, cut along two diagonals
            lines = [math_('ABSOLUTE', math_('SINE', math_('MULTIPLY', math_(op, xyz.outputs[0], math_('MULTIPLY', xyz.outputs[2], .62)), 2100 / k * s['checker']))) for op in ('ADD', 'SUBTRACT')]
            bump = math_('MULTIPLY', ramp(lines[0], .05, .75), ramp(lines[1], .05, .75))
            face = node('ShaderNodeSeparateXYZ'); link(place.outputs['Normal'], face.inputs[0])     # the pattern is drawn from the side
            grip = math_('MULTIPLY', grip, ramp(math_('ABSOLUTE', face.outputs[1]), .55, .85))
        else:
            cells = node('ShaderNodeTexVoronoi', _Scale=560); link(pos, cells.inputs['Vector'])
            bump = math_('SUBTRACT', 1, ramp(cells.outputs['Distance'], .15, .55))
        height = math_('ADD', height, math_('MULTIPLY', math_('MULTIPLY', bump, grip), 1.3))
        rough = math_('ADD', rough, math_('MULTIPLY', grip, .12), True)
        shade = math_('SUBTRACT', 1, math_('MULTIPLY', math_('MULTIPLY', math_('SUBTRACT', 1, bump), grip), .38))
        dark = node('ShaderNodeVectorMath', operation='SCALE'); link(colour, dark.inputs[0]); link(shade, dark.inputs['Scale']); colour = dark.outputs[0]
    relief = node('ShaderNodeBump', _Strength=.55, _Distance=.00045 * k); link(height, relief.inputs['Height']); link(bevel.outputs[0], relief.inputs['Normal'])
    orm = node('ShaderNodeCombineColor'); wide = node('ShaderNodeAmbientOcclusion', samples=24, _Distance=.035 * k)
    link(wide.outputs['AO'], orm.inputs[0]); link(rough, orm.inputs[1]); link(metal, orm.inputs[2])
    return dict(colour=colour, orm=orm.outputs[0], normal=relief.outputs[0])


def bake(objects, size, zones, k):
    """zones: (x0, x1, z0, z1) boxes that get grip texture. k: model units per metre, relative to the M24."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 16; scene.cycles.use_denoising = False; scene.cycles.use_light_tree = False
    scene.cycles.max_bounces = 0
    prefs = bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type = 'METAL'; prefs.get_devices()
        for d in prefs.devices: d.use = d.type == 'METAL'
        scene.cycles.device = 'GPU' if any(d.use for d in prefs.devices) else 'CPU'
    except Exception as error: print('CPU bake:', error)
    print('DEVICE', scene.cycles.device, [d.name for d in prefs.devices if d.use], flush=True)

    glass = [m for m in bpy.data.materials if m.name == 'glass']
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects: o.select_set(True); o.data.uv_layers.new(name='UVMap')
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0, area_weight=.3, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=3 / size, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')

    # Bake a joined copy: one pass per map instead of one per part
    bpy.ops.object.select_all(action='DESELECT'); copies = []
    for o in objects:
        c = o.copy(); c.data = o.data.copy(); scene.collection.objects.link(c); copies.append(c); c.select_set(True); o.hide_render = True
        # These leave the gun, so the inside of the gun must not shade them
        away = {'magazine': -1, 'round': -1, 'bolt': 1}.get(o.name) or o.get('apart')
        if away: c.data.transform(Matrix.Translation((0, 0, away)))
    bpy.context.view_layer.objects.active = copies[0]; bpy.ops.object.join(); whole = bpy.context.view_layer.objects.active
    print('UNWRAPPED', flush=True)

    used = {m for o in objects for m in o.data.materials} - set(glass)
    images, graphs = {}, {}
    for ch in ('colour', 'orm', 'normal'):
        images[ch] = bpy.data.images.new(ch, size, size, float_buffer=False)
        if ch != 'colour': images[ch].colorspace_settings.name = 'Non-Color'
    for m in list(used) + glass:
        t = m.node_tree
        if m in used: graphs[m] = _graph(m, zones, k)
        else: t.nodes.clear()
        m['target'] = t.nodes.new('ShaderNodeTexImage').name
        t.nodes.new('ShaderNodeOutputMaterial').name = 'out'
    scene.render.bake.margin = max(4, size // 256)
    for ch, image in images.items():
        for m in list(used) + glass:
            t = m.node_tree; target = t.nodes[m['target']]; target.image = image; t.nodes.active = target
            if ch == 'normal': shader = t.nodes.new('ShaderNodeBsdfDiffuse')
            else: shader = t.nodes.new('ShaderNodeEmission')
            if m in graphs: t.links.new(graphs[m][ch], shader.inputs['Normal' if ch == 'normal' else 'Color'])
            t.links.new(shader.outputs[0], t.nodes['out'].inputs['Surface'])
        for m in list(used) + glass: m.cycles.emission_sampling = 'NONE'
        bpy.ops.object.bake(type='NORMAL' if ch == 'normal' else 'EMIT', use_clear=True, margin=scene.render.bake.margin)
        image.pack()
        px = np.empty(size * size * 4, dtype=np.float32); image.pixels.foreach_get(px)
        print('BAKED', ch, [round(float(v), 3) for v in px.reshape(-1, 4)[:, :3].mean(0)], flush=True)
    bpy.data.objects.remove(whole)

    # One textured material for everything but the lenses
    final = bpy.data.materials.new('rifle'); final.use_nodes = True; t = final.node_tree; link = t.links.new
    shader = t.nodes['Principled BSDF']; tex = {}
    for ch, image in images.items(): tex[ch] = t.nodes.new('ShaderNodeTexImage'); tex[ch].image = image
    split = t.nodes.new('ShaderNodeSeparateColor'); link(tex['orm'].outputs[0], split.inputs[0])
    bend = t.nodes.new('ShaderNodeNormalMap'); link(tex['normal'].outputs[0], bend.inputs['Color'])
    link(tex['colour'].outputs[0], shader.inputs['Base Color']); link(split.outputs[1], shader.inputs['Roughness']); link(split.outputs[2], shader.inputs['Metallic']); link(bend.outputs[0], shader.inputs['Normal'])
    group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); group.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    gn = t.nodes.new('ShaderNodeGroup'); gn.node_tree = group; link(split.outputs[0], gn.inputs['Occlusion'])
    lens = bpy.data.materials.new('lens'); lens.use_nodes = True; b = lens.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (.035, .022, .070, 1); b.inputs['Roughness'].default_value = .06; b.inputs['Metallic'].default_value = .9
    for o in objects:
        index = [1 if m in glass else 0 for m in o.data.materials]; faces = [index[p.material_index] for p in o.data.polygons]
        o.data.materials.clear(); o.data.materials.append(final)
        if any(faces): o.data.materials.append(lens)
        o.data.polygons.foreach_set('material_index', faces)
