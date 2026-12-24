// Passenger car bodies. One grid runs around the car (stations) and up from the sill to the roof line (rows), so
// paint, glass, lamps and grille are cells of the same smooth surface and meet without gaps.
import * as THREE from '../vendor/three.module.min.js';

const { abs, max, min, sqrt, sin, cos, exp, PI } = Math;
const HALF = .94, SIDE = 1.73, POWER = 3.1;        // half width, where the ends begin, squareness of the plan
export const AXLES = [-1.335, 1.335], WHEEL = .331;
const ARCH = WHEEL + .052;

// Monotone cubic through [position, value] keys.
export function curve(keys) {
  const n = keys.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  for (let i = 0; i < n; i++) m[i] = i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, u = 1 - t;
    return u * u * (1 + 2 * t) * keys[i][1] + t * u * u * h * m[i] + t * t * (3 - 2 * t) * keys[i + 1][1] - t * t * u * h * m[i + 1];
  };
}

const front = [[.2, 1.455], [1.0, .955], [1.5, .925], [1.86, .858], [2.05, .79], [2.19, .725]];
const SHAPES = {
  hatch: {
    top: [[-2.19, .93], [-2.06, 1.0], [-1.95, 1.05], [-1.46, 1.372], [-1.3, 1.408], [-.45, 1.45], [-.05, 1.432], [.15, 1.385], ...front.slice(1)],
    windows: [[-1.5, -1.08], [-1.0, -.17], [-.09, .84]], screen: [.17, .96], rear: [-1.9, -1.5],
  },
  sedan: {
    top: [[-2.19, .93], [-2.07, .995], [-1.95, 1.015], [-1.52, 1.03], [-.86, 1.352], [-.68, 1.402], [-.25, 1.45], [.0, 1.428], [.18, 1.375], ...front.slice(1)],
    windows: [[-1.16, -.84], [-.77, -.12], [-.04, .84]], screen: [.2, .96], rear: [-1.47, -.9],
  },
};
const belt = curve([[-2.19, .90], [-1.9, .95], [-1.0, .938], [.9, .908], [1.5, .855], [2.0, .765], [2.19, .705]]);
// Share of the height between sill and belt, against the width there and the reach of each end.
const flank = curve([[0, .945], [.1, .978], [.22, .984], [.5, 1], [.68, .999], [.76, .985], [.95, .972], [1, .952]]);
const nose = curve([[0, 2.06], [.13, 2.15], [.3, 2.186], [.52, 2.19], [.74, 2.165], [.96, 2.11], [1, 2.07]]);
const tail = curve([[0, 2.05], [.13, 2.15], [.3, 2.19], [.52, 2.186], [.62, 2.15], [.96, 2.105], [1, 2.06]]);
export const LOWER = [0, .1, .13, .22, .31, .40, .52, .62, .68, .74, .85, .96, 1];
const PLAN = [1, .998, .99, .965, .91, .82, .68, .5, .25, 0];

// A point on the side panels, for shut lines and handles that follow the body.
export function onFlank(x, f, out = .0025) {
  const z = .2 + f * (belt(x) - .2);
  return [x, z, HALF * flank(f) * bow(x) + out];
}
const bow = (x) => 1 - .012 * (x / SIDE) ** 2;

export function carGrid(style, detail) {
  const shape = SHAPES[style], top = curve(shape.top);
  const plan = detail > 1 ? PLAN : detail ? [1, .99, .91, .68, .5, 0] : [1, .97, .68, .5, 0];
  const lower = detail > 1 ? LOWER : [0, .1, .13, .40, .52, .74, .96, 1];
  // Stations along the side: every edge of a window or wheel arch, then an even subdivision.
  const marks = new Set([-SIDE, SIDE, shape.top.reduce((a, b) => b[1] > a[1] ? b : a)[0]]);
  for (const list of [...shape.windows, shape.screen, shape.rear]) for (const x of list) if (abs(x) < SIDE) marks.add(x);
  for (const a of AXLES) { const n = detail > 1 ? 12 : detail ? 8 : 5; for (let i = 0; i <= n; i++) marks.add(+(a - ARCH * cos(i * PI / n)).toFixed(4)); }
  const step = detail > 1 ? .11 : detail ? .2 : .5, xs = [];
  const sorted = [...marks].sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > .012);
  for (let i = 0; i < sorted.length; i++) {
    xs.push(sorted[i]);
    if (i + 1 < sorted.length) { const gap = sorted[i + 1] - sorted[i], n = Math.ceil(gap / step); for (let k = 1; k < n; k++) xs.push(sorted[i] + gap * k / n); }
  }
  const stations = [
    ...plan.slice(1).reverse().map((y) => ({ end: -1, y })),
    ...xs.map((x) => ({ end: 0, x })),
    ...plan.slice(1).map((y) => ({ end: 1, y })),
  ];
  const rows = lower.length + 9, points = [];
  for (const s of stations) {
    const col = [];
    for (const f of lower) {
      if (!s.end) {
        let low = .2;
        for (const a of AXLES) if (abs(s.x - a) < ARCH) low = max(low, WHEEL + sqrt(ARCH * ARCH - (s.x - a) ** 2));
        const high = belt(s.x), z = low + f * (high - low), real = (z - .2) / (high - .2);
        // A flare around each wheel opening
        let flare = 0;
        for (const a of AXLES) flare += .011 * exp(-(((sqrt((s.x - a) ** 2 + (z - WHEEL) ** 2) - ARCH) / .05) ** 2));
        col.push([s.x, z, min(.945, HALF * flank(real) * bow(s.x) + flare)]);
      } else {
        const reach = (s.end > 0 ? nose : tail)(f) - SIDE, out = (1 - s.y ** POWER) ** (1 / POWER);
        const x = s.end * (SIDE + reach * out);
        col.push([x, .2 + f * (belt(x) - .2), HALF * flank(f) * bow(SIDE) * s.y]);
      }
    }
    const [x, z, y] = col[col.length - 1], roof = max(z + .004, top(x)), rise = roof - z, wall = max(0, rise - .075);
    const lean = .39 * wall, inner = y - lean, k = min(1, y / .3), r = min(.062, rise * .9) * k;
    for (const h of [.06, .5, .93, 1]) col.push([x, z + h * wall + .004 * h, y - h * lean - .006 * k * min(1, h * 9)]);
    const crown = (v) => roof - .024 * (wall ? 1 : .8) * min(1, rise / .06) * v * v;
    col.push([x, crown(1) - min(.017, rise * .2), inner - .3 * r]);
    for (const v of [1, .68, .34, 0]) col.push([x, crown(v), (inner - r) * v]);
    points.push(col);
  }
  return { stations, rows, points, lower, shape };
}

// Horizontal texture range of a cell on the front, for a panel reaching from the middle to y.
function share(a, b, reach) {
  const p = a.end ? a.y : 1, q = b.end ? b.y : 1;
  return [(max(p, q) + reach) / (2 * reach), (min(p, q) + reach) / (2 * reach)];
}

// What a cell of the grid is made of: [part, tag, u0, u1, v0, v1].
function cellKind(grid, i, j) {
  const { stations: st, lower, points, shape } = grid, a = st[i], b = st[i + 1], n = lower.length - 1;
  const x = (points[i][n][0] + points[i + 1][n][0]) / 2, end = a.end || b.end;
  if (j < n) {
    const f = (lower[j] + lower[j + 1]) / 2;
    if (f < (end ? .22 : .1)) return end > 0 && f > .13 && min(a.end ? a.y : 1, b.end ? b.y : 1) < .6 ? ['vent', ...share(a, b, .68), (lower[j] - .13) / .27, (lower[j + 1] - .13) / .27] : ['trim'];
    if (!end) return ['paint'];
    const inside = min(a.end ? a.y : 1, b.end ? b.y : 1), outside = max(a.end ? a.y : 1, b.end ? b.y : 1);
    const span = (lo, hi) => [(outside - lo) / (hi - lo), (inside - lo) / (hi - lo)];
    const tall = (lo, hi) => [(lower[j] - lo) / (hi - lo), (lower[j + 1] - lo) / (hi - lo)];
    if (inside >= .5 && outside <= .9901 && f > .74 && f < .96) {
      const order = end > 0 ? (a.end > 0 ? a : b) : b, u = (v) => (1 - v) / .5;
      return [end > 0 ? 'front' : 'rear', u(a.end ? a.y : 1), u(b.end ? b.y : 1), ...tall(.74, .96), order];
    }
    if (end > 0) {
      if (outside <= .501 && f > .52 && f < .74) return ['grille', ...span(-.5, .5).map((v) => v), ...tall(.52, .74)];
      if (outside <= .681 && f > .13 && f < .40) return ['vent', ...span(-.68, .68), ...tall(.13, .40)];
    } else if (outside <= .681 && f > .13 && f < .31) return ['trim'];
    return ['paint'];
  }
  const row = j - n;               // 0 sill of the window, 1-2 window, 3 rail above it, 4-5 corner, 6-8 roof
  if (row >= 1 && row <= 2) {
    const w = shape.windows;
    if (w.some(([p, q]) => x > p && x < q)) return ['glass'];
    if (x > w[0][0] && x < w.at(-1)[1]) return ['trim'];
  }
  if (row >= 6 && [shape.screen, shape.rear].some(([p, q]) => x > p && x < q)) return ['glass'];
  if (row === 0 && x > shape.windows[0][0] && x < shape.windows.at(-1)[1]) return ['trim'];
  return ['paint'];
}

// Writes both halves into the three models. open leaves out the windows, as after a fire.
export function shell(models, style, detail, tints, tags, open = false) {
  const grid = carGrid(style, detail), { points, rows } = grid, n = points.length;
  const at = (i, j) => points[max(0, min(n - 1, i))][max(0, min(rows - 1, j))];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), normals = points.map((col, i) => col.map((_, j) => {
    const p = at(i + 1, j), q = at(i - 1, j), r = at(i, j + 1), s = at(i, j - 1);
    A.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); B.set(r[0] - s[0], r[1] - s[1], r[2] - s[2]);
    // The columns collapse to one line at both tips.
    if (A.lengthSq() < 1e-9 || B.lengthSq() < 1e-9) return [i < n / 2 ? -1 : 1, 0, 0];
    const v = A.cross(B).normalize(); if (v.lengthSq() < .5) return [0, 1, 0];
    return [v.x, v.y, v.z];
  }));
  const shaded = new Map();        // model -> [vertex, normal]
  for (const side of [1, -1]) {
    const cache = new Map();
    const vertex = (model, i, j, tint, u, v, own) => {
      const key = own ? null : models.indexOf(model) + ',' + i + ',' + j;
      if (key && cache.has(key)) return cache.get(key);
      const [x, y, z] = points[i][j], k = model.point(x, y, z * side, tint, u, v), m = normals[i][j];
      if (!shaded.has(model)) shaded.set(model, []);
      shaded.get(model).push([k, m[0], m[1], j === rows - 1 ? 0 : m[2] * side]);
      if (key) cache.set(key, k);
      return k;
    };
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < rows - 1; j++) {
      const [kind, u0 = 0, u1 = 0, v0 = 0, v1 = 0] = cellKind(grid, i, j);
      const [body, trim, glass] = models;
      const model = kind === 'paint' ? body : kind === 'glass' ? glass : trim;
      if (kind === 'glass' && open) continue;
      const tint = tints[kind], tag = tags[kind], own = tag !== undefined;
      const uv = (ii, jj) => own ? [tag + (side > 0 || kind === 'front' || kind === 'rear' ? (ii ? u1 : u0) : 1 - (ii ? u1 : u0)), jj ? v1 : v0]
        : [points[i + ii][j + jj][0] + 3, points[i + ii][j + jj][1]];
      const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([ii, jj]) => vertex(model, i + ii, j + jj, tint, ...uv(ii, jj), own));
      if (side < 0) q.reverse();
      model.face(...q);
    }
  }
  return shaded;
}

// Fire softens the roof, lifts the bonnet and burns the tyres down to the rims.
export function wreck(geometry, seed = 1) {
  const p = geometry.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const { x, y, z } = v;
    const dent = sin(5.1 * x + 3 * seed) * cos(4.3 * z - 2 * seed + 2 * y) * .5 + sin(11 * x + 7 * z + seed) * .3;
    const high = THREE.MathUtils.smoothstep(y, .95, 1.4), bonnet = THREE.MathUtils.smoothstep(x, 1.0, 1.5) * THREE.MathUtils.smoothstep(y, .7, .82);
    v.y -= high * (.13 * exp(-((x + .35) ** 2) * 1.4 - z * z * 1.1) + .035 * (1 + dent));
    v.y += bonnet * (.07 * sin(max(0, min(1, (2.05 - x) / 1.05)) * PI) + .02 * dent);
    const skin = THREE.MathUtils.smoothstep(abs(z), .55, .9) * THREE.MathUtils.smoothstep(y, .3, .5);
    v.z -= Math.sign(z) * skin * (.022 + .03 * dent);
    v.y = max(0, v.y - .075 + .02 * z * sin(seed * 9) + .014 * x * cos(seed * 5));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}
