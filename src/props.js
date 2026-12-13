// Static, procedural meshes for the detailed world. Dimensions come from the
// gameplay map, never the other way around. Prototypes share a draw per finish.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';

const { sin, cos, PI, abs, max, min } = Math;
const sides = [-1, 1];
const color = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain);

function texture(size, sample, srgb = false) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0, k = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g = r, b = r, a = 255] = sample(x / size, y / size, x, y);
      data[k++] = r; data[k++] = g; data[k++] = b; data[k++] = a;
    }
  }
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), size, size);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// A seamless, multi-scale dirt field shared by cloth, stone and painted metal.
// Keep broad rain stains visible even after the weave has mipmapped away.
function weathering(n) {
  const rand = mulberry32(2718), values = new Float32Array(n * n);
  for (let count = 4, weight = 1; count <= n; count *= 2, weight *= 0.76) {
    const grid = Float32Array.from({ length: count * count }, () => rand() - 0.5);
    const size = n / count;
    for (let y = 0; y < n; y++) {
      const v = y / size, iy = Math.floor(v), dv = v - iy;
      const a = iy * count, b = ((iy + 1) % count) * count;
      for (let x = 0; x < n; x++) {
        const u = x / size, i = Math.floor(u), j = (i + 1) % count, du = u - i;
        const top = grid[a + i] * (1 - du) + grid[a + j] * du;
        const bottom = grid[b + i] * (1 - du) + grid[b + j] * du;
        values[y * n + x] += (top * (1 - dv) + bottom * dv) * weight;
      }
    }
  }
  const stain = texture(n, (u, v, x, y) => {
    const dirt = values[y * n + x];
    const pore = rand() < 0.018 ? 58 : 0;
    const fibre = ((x % 4 === 0 || y % 4 === 0) ? -12 : 3) + 32 * (rand() - 0.5);
    return [226 + 43 * dirt + fibre - pore - max(0, -dirt - 0.45) * 95];
  }, true);
  const bump = texture(n, (u, v, x, y) => {
    const warp = cos(2 * PI * (u * 68 + 5 * v + 0.5 * sin(v * 25)));
    const weft = cos(2 * PI * (v * 89 + 0.3 * sin(u * 31)));
    return [128 + values[y * n + x] * 68 + 13 * (warp + weft) + (rand() - 0.5) * 17];
  });
  // Edge tension forms narrow valleys with raised lips. Each pleat tapers
  // and turns as it runs inwards. Height here is in metres per UV panel.
  const folds = new Float32Array(n*n);
  for (let edge = 0; edge < 4; edge++) {
    for (let j = 0; j < 31; j++) {
      const start = (j + rand())/31, drift = .91*(rand()-.5) + (.5-start)*.85;
      const reach = .075 + .26*rand(), radius = .0038 + rand()*.013;
      const arc = (rand()-.5)*.063, depth = .002 + .010*rand();
      for (let r = 0; r < reach*n; r++) {
        const v = r/(reach*n), a = (start + drift*r/n + arc*sin(PI*v))*n;
        const width = n*radius*(.58+.87*v), strength = depth*(1-v*v);
        for (let x = max(0,Math.floor(a-3*width)); x <= min(n-1,a+3*width); x++) {
          const t = ((x-a)/width)**2;
          const i = edge===0 ? r*n+x : edge===1 ? (n-1-r)*n+x : edge===2 ? x*n+r : x*n+n-1-r;
          folds[i] += (1.78*t-.88)*Math.exp(-t)*strength;
        }
      }
    }
  }
  const height = new Float32Array(n*n);
  const cloth = texture(n, (u,v,x,y) => {
    const i = y*n+x, border = min(u,v,1-u,1-v);
    const gap = (min(u,1-u)<min(v,1-v) ? v : u)*48 % 1;
    const stitch = abs(border-.022)<.0035 && gap<.72;
    const seam = max(0, 1-abs(border-.021)*97);
    const thread = sin(PI*x*.5)*cos(PI*y*.5);
    const grain = rand()-.5, dirt = values[i];
    const mud = THREE.MathUtils.smoothstep(-dirt+.24*grain + max(0,.21-border),.34,.74);
    const threadHeight = .00029*thread + .00063*grain + .00085*dirt;
    height[i] = folds[i] + threadHeight - seam*.003 + (stitch ? .002 : 0);
    const c = 215 + 48*dirt + 21*thread + 46*grain - 66*mud - 41*seam +
      (stitch ? 83 : 0) + max(-58,folds[i]*(n===128 ? 6100 : 3400)) - (rand()<.015 ? 78 : 0);
    return [c,c-2-10*mud,c-6-17*mud];
  },true);
  // Preserve directional folds after mipmapping, including on the vertical
  // faces where a screen-space bump map would flatten out in the distance.
  const clothNormal = n===128 ? null : texture(n,(u,v,x,y) => {
    const dx = (height[y*n+max(0,x-1)]-height[y*n+min(n-1,x+1)])*n*.56;
    const dy = (height[max(0,y-1)*n+x]-height[min(n-1,y+1)*n+x])*n*.56;
    const s = 127/Math.sqrt(dx*dx + dy*dy + 1);
    return [128+s*dx,128+s*dy,128+s];
  });
  return { stain, bump, cloth, clothNormal };
}

// Pack a prototype into one indexed mesh without material groups. Face colours
// give local contrast while instancing can still tint a whole object.
class Model {
  p = [];
  uv = [];
  rgb = [];
  ix = [];

  point(x, y, z, c, u = 0, v = 0) {
    this.p.push(x, y, z); this.uv.push(u, v);
    this.rgb.push(c.r, c.g, c.b);
    return this.p.length / 3 - 1;
  }

  face(a, b, c, d) { this.ix.push(a, b, c, c, d, a); }

  quad(a, b, c, d, tint, w = 1, h = 1) {
    const i = this.point(...a, tint, 0, 0);
    this.point(...b, tint, w, 0);
    this.point(...c, tint, w, h);
    this.point(...d, tint, 0, h);
    this.face(i, i + 1, i + 2, i + 3);
  }

  box(x, y, z, w, h, d, tint, angle = 0) {
    const corners = [];
    for (const dy of sides) for (const [dx, dz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      corners.push([x + (dx * w * cos(angle) - dy * h * sin(angle)) / 2,
        y + (dy * h * cos(angle) + dx * w * sin(angle)) / 2, z + dz * d / 2]);
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(corners[i], corners[j], corners[j + 4], corners[i + 4], tint, i % 2 ? d : w, h);
    }
    this.quad(corners[4], corners[5], corners[6], corners[7], tint, w, d);
    this.quad(corners[0], corners[3], corners[2], corners[1], tint, w, d);
  }

  // Each horizontal ring has [elevation, length, depth, cut corner, X offset].
  loft(rings, tint) {
    let last;
    for (const [y, w, d, r, x = 0] of rings) {
      const l = x - w / 2, h = x + w / 2, z = d / 2;
      const ring = [[l+r,y,z], [h-r,y,z], [h,y,z-r], [h,y,-z+r],
        [h-r,y,-z], [l+r,y,-z], [l,y,-z+r], [l,y,z-r]];
      if (last) {
        for (let i = 0; i < 8; i++) {
          const j = (i + 1) % 8;
          this.quad(last[i], last[j], ring[j], ring[i], tint,
            Math.hypot(ring[i][0] - ring[j][0], ring[i][2] - ring[j][2]), y - last[i][1]);
        }
      }
      if (!last || y === rings[rings.length - 1][0]) {
        const ids = ring.map(p => this.point(...p, tint, p[0], p[2]));
        if (!last) ids.reverse();
        for (let i = 1; i < 7; i++) this.ix.push(ids[0], ids[i], ids[i + 1]);
      }
      last = ring;
    }
  }

  // Cord or folded piping following a seam in the XZ plane.
  seam(points, radius, tint) {
    let prev;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], a = points[max(0, i - 1)], b = points[min(i + 1, points.length - 1)];
      const angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
      const k = radius * sin(angle), m = radius * cos(angle);
      const u = .4 + .02*(i%8);
      const next = this.point(p[0] - k, p[1], p[2] + m, tint,u,.46);
      this.point(p[0], p[1] + radius, p[2], tint,u,.47);
      this.point(p[0] + k, p[1], p[2] - m, tint,u,.48);
      this.point(p[0], p[1] - radius, p[2], tint,u,.49);
      if (i > 0) for (let n = 0; n < 4; n++) {
        const j = (n + 1) % 4;
        this.face(prev + n, next + n, next + j, prev + j);
      }
      prev = next;
    }
  }

  finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setIndex(this.ix); g.computeVertexNormals();
    return g;
  }
}

// Two canvas panels share a sagging hem. Pressure rounds the exposed crown
// while the loaded courses spread out and flatten against their neighbours.
function sack(seed, divisions, top) {
  const bag = new Model(), phase = seed*2.39, edges = [];
  const foldSide = sin(phase+1) > 0 ? -1 : 1;
  const cols = divisions, rows = divisions>7 ? divisions-1 : divisions;
  for (const sign of sides) {
    const start = bag.p.length/3;
    for (let j = 0; j <= rows; j++) {
      const v = -cos(j*PI/rows);
      for (let i = 0; i <= cols; i++) {
        const u = -cos(i*PI/cols);
        const side = v*v, end = u*u, corner = side*end;
        const shoulder = (1-abs(u)**3.65)*(1-abs(v)**(top && sign>0 ? 3.1 : 3.65));
        const panel = shoulder**(sign>0 && top ? .45 : .34);
        const rim = 1-panel;
        const broad = sin(5*u+2*v+phase)*.64 + .36*cos(8*v-3*u+phase);
        const pinch = .54*sin(14*u+5*v+phase) + .46*cos(9*u-12*v+2*phase);
        const tension = sin(19*u-9*v+phase)*.48 + .52*cos(11*u+8*v-phase);
        // Round the hem back into the fill. Only the tied tips flare out.
        const ear = corner**4 * (.5+.5*u*v);
        const x = u*(.517-.076*side+.022*ear) + .014*broad + .009*pinch;
        const z = v*(.508-.089*end+.021*ear) + .021*broad + .012*pinch;
        const hem = -.012 + .019*broad + .008*pinch + .024*u*foldSide
          - corner*(.031+.019*v*foldSide);
        const loft = sign<0 ? .184 : top ? .214 : .209;
        const bulk = loft + .009*broad + (.006+.029*rim)*tension;
        const y = hem + sign*panel*bulk - panel*(.013*broad+.008*pinch);
        // Ambient shadow under the overhanging lip, at compressed ends and
        // between courses. Keep a light, exposed shoulder on each lower bag.
        const occlusion = sign<0 ? .63-.56*panel : top ? 1.17 : 1.12-.99*panel**2.6;
        const gain = occlusion*(1 + .17*pinch + .18*tension - .30*corner - .28*end*end);
        const s = i/cols + .045*(1-end)*sin(phase+v), t = j/rows + .025*(1-side)*cos(phase+u);
        const k = bag.point(x,y,z,color(0xffffff,gain),
          seed%2 ? 1-s : s, seed===2 ? t : 1-t);
        if (i && j) {
          const n = k-cols-1;
          if (sign>0) bag.face(n-1,k-1,k,n);
          else bag.face(n-1,n,k,k-1);
        }
      }
    }
    if (sign<0 || divisions<=5) continue;
    const edge = (u,v) => {
      const i = 3*(start+v*(cols+1)+u);
      edges.push(bag.p.slice(i,i+3));
    };
    for (let i=0;i<cols;i++) edge(i,0);
    for (let j=0;j<rows;j++) edge(cols,j);
    for (let i=cols;i>0;i--) edge(i,rows);
    for (let j=rows;j>0;j--) edge(0,j);
  }
  if (!edges.length) return bag.finish();
  bag.seam([...edges,edges[0]],.007,color(0xfff6dc,1.12));
  // Gather and bind two corners with a twisted loop and unequal loose ends.
  for (const i of [0,cols+rows]) {
    const [x,y,z] = edges[i], dir = Math.sign(x);
    const knot = (a,b,c) => [x+dir*a,y+b,z+dir*c];
    const yarn = color(0xffedc7,1.18);
    if (divisions>7) {
      bag.seam([knot(-.02,.003,-.004),knot(-.013,.018,.01),knot(.008,.013,.013),
        knot(.012,-.005,.005),knot(-.006,-.014,.008),knot(-.016,-.003,.016),
        knot(.008,.007,.025)],.0085,yarn);
    }
    for (const s of sides) {
      bag.seam([knot(0,0,.01),knot(.021*s,-.024,.024),knot(.025*s,-.054,.03),
        knot(.042*s+.019*sin(phase),-.085-.021*s,.047)],.0052,yarn);
    }
  }
  return bag.finish();
}

function wheel(model, x, r, offset, sign) {
  const z = sign * offset;
  const rubber = color(0x19191b), rim = color(0xa7a7a4), axle = color(0x34353a);
  // Tyre shoulder, sidewall, rolled rim and wheel hub.
  let last;
  for (const [radius, width, tint] of [[1, -0.17, rubber], [1, 0, rubber], [0.92, 0.032, rubber],
    [0.62, 0.038, rubber], [0.58, 0.041, rim], [0.45, 0.034, rim], [0.24, 0.05, axle]]) {
    const ring = [];
    for (let i = 0; i < 14; i++) {
      const angle = i * PI / 7 * sign;
      ring.push(model.point(x + r * radius * cos(angle), r + r * radius * sin(angle),
        z + width * sign, radius === 0.45 && i % 2 ? rubber : tint));
    }
    if (last) for (let i = 0; i < 14; i++) {
      const j = (i + 1) % 14;
      model.face(last[i], last[j], ring[j], ring[i]);
    }
    last = ring;
  }
  const center = model.point(x, r, z + 0.051*sign, rim);
  for (let i = 0; i < 14; i++) model.ix.push(center, last[i], last[(i+1)%14]);
}

// Axis +X is the nose. Paint is its own instanced surface so the other parts
// keep their chrome, tinted glass, tyre, reflector and trim colours.
function vehicle(bus) {
  const body = new Model(), trim = new Model(), glass = new Model();
  const rubber = color(0x17181a), chrome = color(0xababaa), windowTint = color(0x283542);
  const white = color(0xf1eee5), red = color(0xb4271b);
  if (bus) {
    body.loft([[0.28, 10.92, 2.4, 0.18], [0.5, 11, 2.6, 0.17], [1.31, 11, 2.6, 0.17]], white);
    glass.loft([[1.3, 10.99, 2.55, 0.17], [2.8, 10.86, 2.55, 0.17]], windowTint);
    trim.loft([[2.78, 10.89, 2.6, 0.17], [3, 10.77, 2.5, 0.21]], white);
    trim.box(0, 3.025, 0, 4, 0.14, 1.82, chrome);
    for (const s of sides) {
      trim.box(0, 1.19, 1.302*s, 10.6, 0.22, 0.018, white);
      trim.box(0, 1.01, 1.302*s, 10.6, 0.046, 0.018, color(0xf5bd53));
      for (let x = -4.7; x < 5.2; x += 1.3) trim.box(x, 2.045, 1.28*s, 0.07, 1.48, 0.03, rubber);
      for (const x of [0.5, 4.6]) {
        glass.box(x, 1.53, 1.307*s, 1.11, 2.33, 0.022, windowTint);
        trim.box(x, 1.53, 1.32*s, 0.065, 2.33, 0.025, rubber);
      }
      for (const x of [-3.18, 3.25]) wheel(trim, x, 0.52, 1.302, s);
      trim.box(5.5, 0.84, 0.9*s, 0.03, 0.23, 0.5, white);
      trim.box(-5.5, 0.92, 1*s, 0.03, 0.41, 0.18, red);
    }
  } else {
    // Shoulders shaped around both wheel arches. End panels double as bumpers.
    const arches = [[-2.2,0.3],[-1.77,0.18],[-1.77,0.39],[-1.67,0.58],[-1.51,0.69],[-1.3,0.7],
      [-1.09,0.59],[-1.01,0.39],[-1.01,0.18]];
    const profile = [...arches, ...arches.slice().reverse().map(([x,y]) => [-x,y])];
    for (const s of sides) {
      for (let i = 1; i < profile.length; i++) {
        const [a, b] = profile[i-1], [x, y] = profile[i];
        if (a === x) continue;
        const wall = [[a,b,s*0.91],[x,y,s*0.91],[x,0.78,s*0.948],[a,0.78,s*0.948]];
        if (s < 0) wall.reverse();
        body.quad(...wall, color(0xf7f7f8));
      }
      for (const x of [-1.39, 1.39]) wheel(trim, x, 0.336, 0.88, s);
      trim.box(0, 0.25, 0.918*s, 2, 0.06, 0.029, rubber);
      trim.box(-0.14, 0.86, 0.904*s, 2.94, 0.023, 0.024, chrome);
      trim.box(-0.18, 1.13, 0.824*s, 0.12, 0.52, 0.085, rubber);
      for (const x of [-1.11, 0.044]) trim.box(x, 0.745, 0.949*s, 0.182, 0.035, 0.04, chrome);
      trim.box(0.898, 0.97, 0.937*s, 0.22, 0.102, 0.222, rubber);
      body.box(0.928, 1.001, 0.937*s, 0.165, 0.06, 0.2, color(0xffffff));
      for (const x of [-0.173, 0.95]) {
        const seam = [[x-0.006,0.25,0.916*s],[x+0.006,0.25,0.916*s],
          [x+0.006,0.779,0.952*s],[x-0.006,0.779,0.952*s]];
        if (s < 0) seam.reverse();
        trim.quad(...seam, color(0x474849));
      }
      trim.box(2.179, 0.702, 0.662*s, 0.05, 0.117, 0.458, white);
      trim.box(-2.19, 0.725, 0.687*s, 0.04, 0.162, 0.464, red);
      body.box(s*2.14, 0.55, 0, 0.12, 0.5, 1.811, color(0xeeeeee));
      trim.box(s*2.21, 0.55, 0, 0.016, 0.119, 0.487, white);
    }
    trim.box(0, 0.418, 0, 4.23, 0.526, 1.66, rubber);
    trim.box(2.2, 0.403, 0, 0.012, 0.121, 1.245, rubber);
    trim.box(2.2, 0.702, 0, 0.02, 0.138, 0.86, rubber);
    body.loft([[0.776,4.4,1.9,0.064], [0.86,4.19,1.8,0.107,-0.05],
      [0.89,3.4,1.74,0.088,-0.182]], color(0xffffff));
    glass.loft([[0.872,3.18,1.74,0.143,-0.184], [1.307,2.01,1.562,0.187,-0.2],
      [1.375,1.72,1.49,0.16,-0.206]], windowTint);
    body.loft([[1.347,1.868,1.534,0.14,-0.2], [1.421,1.613,1.452,0.14,-0.19],
      [1.45,1.043,1.18,0.17,-0.178]], color(0xffffff));
    for (const s of sides) {
      // Narrow windshield and rear pillars on both sides of the cabin.
      for (const t of sides) {
        const x = -0.19 + 1.43*t;
        const path = [[x,0.875,0.864*s],[x + 0.109*t,0.875,0.835*s],
          [x - 0.621*t,1.364,0.755*s],[x - 0.75*t,1.364,0.781*s]];
        if (s*t < 0) path.reverse();
        body.quad(...path, color(0xffffff));
      }
    }
  }
  return [body.finish(), trim.finish(), glass.finish()];
}

function scenery(type) {
  const m = new Model(), light = color(0xffffff), dark = color(0x848484);
  if (type === 'barrier') {
    m.loft([[0,2.4,0.6,0.038], [0.17,2.4,0.6,0.038], [0.49,2.36,0.27,0.029],
      [0.93,2.35,0.225,0.023], [0.95,2.31,0.19,0.018]], light);
    for (const s of sides) {
      for (const x of [-1, 1]) m.box(x, 0.761, 0.121*s, 0.16, 0.193, 0.021, color(0xffb637));
      for (const x of [-0.681,0.681]) m.box(x,0.061,0.3*s,0.234,0.111,0.015,color(0x353536));
    }
  } else if (type === 'block') {
    m.loft([[0,0.97,0.97,0.02], [0.035,1,1,0.013], [0.977,1,1,0.013], [1,0.955,0.955,0.01]], light);
    for (const s of sides) for (const x of [-0.28,0.28]) {
      m.box(x, 0.69, s*0.501, 0.032, 0.038, 0.004, dark);
      m.box(s*0.501, 0.69, x, 0.004, 0.038, 0.032, dark);
    }
  } else if (type === 'crate') {
    m.box(0, 0.49, 0, 0.94, 0.94, 0.94, color(0xc3c3c3));
    m.box(0,0.931,0,0.964,0.108,0.897,light);
    for (const s of sides) {
      for (let i = 0; i < 4; i++) {
        const y = 0.169 + 0.217 * i, tint = color(0xf6f6f6, 0.86 + 0.04*i);
        m.box(0,y,0.47*s,0.93,0.207,0.027,tint);
        m.box(0.47*s,y,0,0.027,0.207,0.93,tint);
      }
      m.box(0,0.057,0.468*s,0.998,0.078,0.06,dark);
      m.box(0,0.931,0.461*s,0.998,0.108,0.078,light);
      m.box(0.497*s,0.59,0,0.024,0.077,0.295,dark);
      for (const t of sides) {
        m.box(0.447*t,0.486,0.45*s,0.104,0.94,0.092,light);
        m.box(0.285*t,0.86,0.496*s,0.074,0.136,0.034,color(0xcfcbb9));
      }
      m.box(0.285*s,0.5,0,0.043,1,0.986,dark);
    }
  } else if (type === 'hesco') {
    m.loft([[0,0.965,0.965,0.014], [0.1,1,1,0.032], [0.89,0.993,0.993,0.031],
      [0.97,0.971,0.971,0.025]], light);
    for (const s of sides) {
      m.box(0,0.972,0.478*s,0.984,0.044,0.028,color(0xa3a3a3));
      m.box(0.478*s,0.972,0,0.028,0.044,0.984,color(0xa3a3a3));
      for (const t of sides) m.box(0.482*s,0.5,0.482*t,0.025,1,0.025,dark);
    }
  } else if (type === 'container') {
    m.box(0,1.3,0,5.925,2.55,2.312,color(0xd1d1d1));
    for (const s of sides) {
      for (let i = 0; i < 25; i++) m.box(i*0.23-2.76,1.3,1.157*s,0.124,2.412,0.074,light);
      for (const y of [0.09,2.526]) m.box(0,y,1.161*s,5.997,0.15,0.078,light);
      for (const t of sides) {
        m.box(2.927*t,1.3,1.145*s,0.146,2.6,0.11,light);
        m.box(2.961*t,1.3,0.568*s,0.027,2.41,1.094,light);
        for (const z of [0.156,0.881]) {
          m.box(2.986*t,1.3,z*s,0.031,2.53,0.038,dark);
          m.box(2.996*t,0.801,z*s,0.016,0.064,0.217,dark);
        }
      }
    }
  }
  return m.finish();
}

function submit(parent, batches, shade, trim) {
  for (const [key, {geo, mat, transforms, colors}] of batches) {
    const batch = new THREE.InstancedMesh(geo, mat, transforms.length);
    batch.name = 'props/' + key;
    transforms.forEach((matrix, i) => {
      batch.setMatrixAt(i, matrix);
      if (colors[i]) batch.setColorAt(i, colors[i]);
    });
    batch.castShadow = mat !== shade && mat !== trim;
    batch.receiveShadow = mat !== shade;
    parent.add(batch);
  }
}

export function buildProps(scene, MAP, { quality = 'medium' } = {}) {
  const low = quality === 'low', high = quality === 'high';
  const { stain, bump, cloth, clothNormal } = weathering(low ? 128 : high ? 512 : 256);
  const worn = { map: stain, bumpMap: low ? null : bump, bumpScale: 0.012 };
  const pbr = (roughness, extra) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, ...extra });
  const stone = pbr(0.85, worn);
  const canvas = pbr(0.84, { map: cloth, normalMap: clothNormal, envMapIntensity: 0.40 });
  const paint = pbr(0.33, { metalness: 0.26 }), trim = pbr(0.58, { metalness: 0.19 });
  const glass = pbr(0.17, { metalness: 0.28, envMapIntensity: 1.55 });
  const steel = pbr(0.64, { ...worn, metalness: 0.17 });
  const mesh = texture(256, (u, v, x, y) => {
    const grain = stain.image.data[4 * ((y * stain.image.height >> 8) * stain.image.width + (x * stain.image.width >> 8))];
    return [x % 16 === 0 || y % 16 === 0 ? 100 : grain];
  }, true);
  const basket = pbr(0.82, { ...worn, map: mesh });
  const shade = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x160f14,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    map: texture(128, (u, v) => {
      const d = Math.hypot(max(0, abs(u - 0.5) - 0.29), max(0, abs(v - 0.5) - 0.245));
      return [255, 255, 255, 156 * max(0, 1 - d * 4.8) ** 1.5];
    }) });
  const ground = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  const rand = mulberry32(41377), batches = new Map(), shapes = new Map();
  function shape(key, create) {
    if (!shapes.has(key)) shapes.set(key, create());
    return shapes.get(key);
  }
  const rot = new THREE.Quaternion(), pos = new THREE.Vector3(), size = new THREE.Vector3();
  const euler = new THREE.Euler();
  function put(key, geo, mat, tint, x, y, z, yaw = 0, w = 1, h = 1, d = 1, tilt = 0, target = batches) {
    if (!target.has(key)) target.set(key, { geo, mat, transforms: [], colors: [] });
    const b = target.get(key);
    rot.setFromEuler(euler.set(0, yaw, tilt, 'YXZ'));
    b.transforms.push(new THREE.Matrix4().compose(pos.set(x, y, z), rot, size.set(w, h, d)));
    b.colors.push(tint);
  }
  const fabrics = [0xb79a71, 0xad926b, 0xc1a481, 0xb09b77, 0xaa9474];
  for (const p of MAP.props) {
    const { x, z, type, w, h, d } = p;
    const alongX = w >= d, length = max(w,d), width = min(w,d);
    const yaw = alongX ? 0 : PI/2;
    const isStreet = !MAP.blocks.some(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
    const base = abs(z + 125) < 1.5 ? 0.12 : isStreet ? 0 : 0.06;
    const tint = color(p.color, 0.92 + rand() * 0.29);
    put('contact', ground, shade, null, x, base + 0.003, z, yaw, length*1.37, 1, width*1.68);
    if (type === 'sandbag') {
      // Both detail levels share the same per-bag placement and tint. Keep the
      // culling bounds local so looking across the park skips walls behind us.
      const wall = new THREE.LOD(), near = new Map(), far = new Map();
      wall.position.set(x, base, z);
      wall.rotation.y = yaw;
      wall.name = 'props/sandbags';
      const rowHeight = (h - base) / 3;
      const divisions = low ? 7 : high ? 16 : 12;
      const simple = shape('sack-far', () => sack(1, low ? 4 : 5, false));
      for (let row = 0; row < 3; row++) {
        const count = Math.round(length) + (row === 1 ? 1 : 0);
        const seed = Math.floor(rand()*2);
        let left = -length / 2;
        for (let i = 0; i < count; i++) {
          const variant = (seed + i) % 2 + (row === 2 ? 2 : 0);
          const key = 'sack-' + variant;
          const geo = shape(key, () => sack(variant+1, divisions, row===2));
          const right = i === count - 1 ? length / 2 : (i + (row === 1 ? 0.49 : 1)) - length/2 + (rand()-0.5)*0.21;
          const tint = color(fabrics[Math.floor(rand() * fabrics.length)], .75 + .22 * row);
          const placement = [(left + right) / 2, (row+0.5)*rowHeight + (rand()-0.5)*.022 + .025*cos(1.29*(left+right)+x),
            (rand() - 0.5) * .114, (rand()-0.5)*.166 + (rand() < 0.5 ? 0 : PI),
            (right-left)*1.023, rowHeight / .308, width * (1.047-.043*row), (rand()-.5)*.121];
          put(key, geo, canvas, tint, ...placement, near);
          put('sack-far', simple, canvas, row===2 ? tint.clone().multiplyScalar(1.42) : tint, ...placement, far);
          left = right;
        }
      }
      const close = new THREE.Group(), distant = new THREE.Group();
      submit(close, near, shade, trim);
      submit(distant, far, shade, trim);
      wall.addLevel(close, 0);
      wall.addLevel(distant, low ? 16 : high ? 40 : 29, 0.1);
      scene.add(wall);
    } else if (type === 'car' || type === 'bus') {
      const [body, detailing, windows] = shape(type, () => vehicle(type === 'bus'));
      const dir = yaw + (rand() < 0.5 ? PI : 0);
      put(type, body, paint, tint, x, base, z, dir);
      // Group wheel and trim geometry by street sector to avoid drawing the
      // entire city's high-detail parts for a single visible car.
      const sector = Math.floor(x / 100) + ',' + Math.floor(z / 100);
      put(type + '-detail-' + sector, detailing, trim, null, x, base, z, dir);
      put(type + '-glass', windows, glass, null, x, base, z, dir);
    } else {
      const geo = shape(type, () => scenery(type));
      if (type === 'barrier' || type === 'container') {
        put(type, geo, type === 'barrier' ? stone : steel, tint, x, 0, z, yaw);
      } else if (type === 'hesco') {
        for (let i = 0; i < length / 1.5; i++) {
          const offset = (i + 0.5) * 1.5 - length / 2;
          put(type, geo, basket, tint, x + offset, 0, z, 0, 1.5, h, width);
        }
      } else if (type === 'crate') {
        const stacks = h > 1.5 ? 2 : 1;
        for (let i = 0; i < stacks; i++) put(type, geo, steel, tint, x, h * i/stacks, z, i*PI/2, w, h/stacks, d);
      } else put(type, geo, stone, tint, x, 0, z, yaw, length, h, width);
    }
  }
  submit(scene, batches, shade, trim);
}
