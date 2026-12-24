"""Write the phone copies of the large assets: python3 scripts/phone-assets.py

assets/phone/ mirrors assets/. Phones never show maps above 1024 pixels, so their files need not carry them.
Weapon normals and UVs are stored as KHR_mesh_quantization integers, which three.js reads without a decoder.
Skinned meshes keep float geometry: arms.js cuts and joins it on the CPU.
Run it again whenever a source file changes (tests/phone-assets.test.mjs notices a stale copy).
"""
import hashlib, io, json, struct
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'assets'
OUT = ROOT / 'phone'
MAPS = {'M16': 1024, 'M24': 1024, 'Beretta92': 1024, 'DesertEagle': 1024, 'soldier': 1024, 'soldier-gear': 512}
FLOAT, BYTE, USHORT = 5126, 5120, 5123


def webp(data, size, lossy):
    im = Image.open(io.BytesIO(data)).convert('RGB')
    if im.width > size:
        im = im.resize((size, size), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, 'WEBP', quality=lossy, method=6)
    return out.getvalue()


def model(name, size):
    raw = (ROOT / 'models' / f'{name}.glb').read_bytes()
    n = struct.unpack('<I', raw[12:16])[0]
    g = json.loads(raw[20:20 + n])
    blob = raw[28 + n:]
    views = [blob[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in g['bufferViews']]
    strides = {}
    for im in g.get('images', []):
        q = 82 if 'normal' in im['name'] else 78
        views[im['bufferView']] = webp(views[im['bufferView']], size, q)
    if not g.get('skins'):
        users = {}
        for a in g['accessors']:
            users[a['bufferView']] = users.get(a['bufferView'], 0) + 1
        for mesh in g['meshes']:
            for p in mesh['primitives']:
                for key in ('NORMAL', 'TEXCOORD_0'):
                    a = g['accessors'][p['attributes'][key]]
                    v = a['bufferView']
                    if a['componentType'] != FLOAT:
                        continue        # shared accessor, already done
                    assert users[v] == 1 and not a.get('byteOffset') and 'byteStride' not in g['bufferViews'][v]
                    d = np.frombuffer(views[v], '<f4').reshape(a['count'], -1)
                    if key == 'NORMAL':
                        q = np.zeros((len(d), 4), 'i1')
                        q[:, :3] = np.round(np.clip(d, -1, 1) * 127)
                        a.update(componentType=BYTE, normalized=True)
                    else:
                        if d.min() < 0 or d.max() > 1:
                            continue
                        q = np.round(d * 65535).astype('<u2')
                        a.update(componentType=USHORT, normalized=True)
                    a.pop('min', None), a.pop('max', None)
                    views[v], strides[v] = q.tobytes(), 4
        for key in ('extensionsUsed', 'extensionsRequired'):
            g[key] = sorted({*g.get(key, []), 'KHR_mesh_quantization'})
    body = b''
    for i, (v, d) in enumerate(zip(g['bufferViews'], views)):
        v.update(byteOffset=len(body), byteLength=len(d))
        if i in strides:
            v['byteStride'] = strides[i]
        body += d + b'\0' * (-len(d) % 4)
    g['buffers'] = [{'byteLength': len(body)}]
    head = json.dumps(g, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    return (struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(body)) + struct.pack('<I4s', len(head), b'JSON') + head
            + struct.pack('<I4s', len(body), b'BIN\0') + body)


def read_hdr(data):
    at = data.index(b'\n\n') + 2
    end = data.index(b'\n', at)
    _, h, _, w = data[at:end].split()
    h, w, p = int(h), int(w), end + 1
    out = np.zeros((h, 4, w), 'u1')
    for y in range(h):
        assert data[p:p + 2] == b'\2\2'
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                k = data[p]
                if k > 128:
                    out[y, c, x:x + k - 128] = data[p + 1]
                    x, p = x + k - 128, p + 2
                else:
                    out[y, c, x:x + k] = np.frombuffer(data, 'u1', k, p + 1)
                    x, p = x + k, p + 1 + k
    out = out.transpose(0, 2, 1).astype('f8')
    return out[..., :3] * np.exp2(out[..., 3:] - 136)


def write_hdr(im):
    h, w, _ = im.shape
    top = im.max(-1)
    m, e = np.frexp(np.maximum(top, 1e-32))
    k = np.where(top > 1e-32, m * 256 / np.maximum(top, 1e-32), 0)
    px = np.zeros((h, w, 4), 'u1')
    px[..., :3] = np.clip(im * k[..., None], 0, 255)
    px[..., 3] = np.where(top > 1e-32, e + 128, 0)
    out = [b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n' % (h, w)]
    for row in px:
        out.append(bytes([2, 2, w >> 8, w & 255]))
        for c in range(4):
            s, x = row[:, c], 0
            while x < w:
                run = 1
                while x + run < w and run < 127 and s[x + run] == s[x]:
                    run += 1
                if run > 2:
                    out.append(bytes([128 + run, s[x]]))
                    x += run
                    continue
                stop = x
                while stop < w and stop - x < 128 and not (stop + 2 < w and s[stop] == s[stop + 1] == s[stop + 2]):
                    stop += 1
                out.append(bytes([stop - x]) + s[x:stop].tobytes())
                x = stop
    return b''.join(out)


sources = {}
def write(path, data):
    dest = OUT / path
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    src = (ROOT / path).read_bytes()
    sources[path] = hashlib.sha256(src).hexdigest()[:16]
    print(f'{path}: {len(src) >> 10}K -> {len(data) >> 10}K')


for name, size in MAPS.items():
    write(f'models/{name}.glb', model(name, size))
sky = read_hdr((ROOT / 'terrain/sunset.hdr').read_bytes())
write('terrain/sunset.hdr', write_hdr(sky.reshape(sky.shape[0] // 2, 2, sky.shape[1] // 2, 2, 3).mean((1, 3))))
(OUT / 'sources.json').write_text(json.dumps(sources, indent=1) + '\n')
