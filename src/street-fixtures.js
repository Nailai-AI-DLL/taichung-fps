// Blast walls, planters, building supplies, kiosks, bus stops and army trucks. Like fixtures.js: metres first, then
// scaled to a unit box standing on y = 0, so the map alone decides the size.
import * as THREE from '../vendor/three.module.min.js';
import { mulberry32 } from './core.js';
import { Fixture, stencil } from './fixtures.js';

const { cos, sin, PI, max, min, abs } = Math;
const rgb = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain);
const sides = [-1, 1];
const rubber = rgb(0x1e2021), dark = rgb(0x101314), zinc = rgb(0x9a968b), iron = rgb(0x55554f);

// A convex outline in the XY plane, given anticlockwise, pulled along z.
function prism(m, outline, z0, z1, tint, caps = tint) {
  outline.forEach(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    m.quad([x, y, z1], [x, y, z0], [u, v, z0], [u, v, z1], tint, z1 - z0, Math.hypot(u - x, v - y));
  });
  for (const [z, flip] of [[z1, false], [z0, true]]) {
    const ids = outline.map(([x, y]) => m.point(x, y, z, caps, x, y)); if (flip) ids.reverse();
    for (let i = 1; i < ids.length - 1; i++) m.ix.push(ids[0], ids[i], ids[i + 1]);
  }
}
function wheel(m, x, y, z, r, w, n) {
  const ring = (k) => Array.from({ length: n }, (_, i) => [x + cos(i / n * 2 * PI) * k, y + sin(i / n * 2 * PI) * k]);
  prism(m, ring(r), z - w / 2, z + w / 2, rubber);
  const out = Math.sign(z);
  prism(m, ring(r * .56), out > 0 ? z + w / 2 - .01 : z - w / 2 - .02, out > 0 ? z + w / 2 + .02 : z - w / 2 + .01, iron);
  prism(m, ring(r * .2), out > 0 ? z + w / 2 : z - w / 2 - .06, out > 0 ? z + w / 2 + .06 : z - w / 2, zinc);
}

function twall(m, detail) {
  const body = rgb(0x8f8c82), edge = rgb(0x76736a), rng = mulberry32(77);
  const half = .745;
  // Pulled along x: turn the outline so its z becomes the depth of the wall
  const profile = [[-.25, 0], [.25, 0], [.25, .16], [.19, .34], [.17, 2.92], [.13, 3], [-.13, 3], [-.17, 2.92], [-.19, .34], [-.25, .16]];
  m.turn = 1; prism(m, profile.map(([a, b]) => [a, b]), -half, half, body, edge); m.turn = 0;
  for (const turn of [0, 2]) {
    m.turn = turn;
    m.patch(0, .1, .252, .5, .13, dark);
    // Shutter lines, form ties and streaks left by the casting
    for (const y of [1.05, 1.98]) m.patch(0, y, .1865 - (y - .34) * .0078, 1.49, .014, edge);
    if (detail) {
      for (const x of [-.46, .46]) for (const y of [.62, 1.5, 2.45]) m.disc(x, y, .1885 - (y - .34) * .0078, .022, iron, 6);
      for (let i = 0; i < 9; i++) m.patch((rng() - .5) * 1.3, .5 + rng() * 2.2, .1868, .05 + rng() * .16, .02 + rng() * .06, rgb(i % 3 ? 0x7f7c72 : 0xb5b2a8));
      if (turn === 0) stencil(m, '7-2', -.17, 2.62, .184, .028, rgb(0x4a4a44));
    }
  }
  m.turn = 0;
  for (const x of [-.42, .42]) { m.box(x, 3, 0, .02, .001, .06, iron); }
  return m.finish().scale(1 / 1.5, 1 / 3, 1 / .5);
}

function planter(m, detail) {
  const stone = rgb(0x9b978b), lip = rgb(0xb0ab9e), soil = rgb(0x3a2d20), rng = mulberry32(153);
  m.loft([[0, 3.0, 1.1, .03], [.05, 3.06, 1.16, .03], [.46, 3.12, 1.22, .03]], stone);
  m.loft([[.46, 3.2, 1.3, .03], [.56, 3.2, 1.3, .03]], lip);
  m.patch(0, .26, .598, 2.7, .02, rgb(0x77736a));
  // The dark core keeps the hedge closed between its leaves
  const core = rgb(0x37462a), top = 1.08;
  m.loft([[.54, 2.86, .96, .16], [.72, 2.94, 1.04, .2], [.98, 2.86, .98, .2], [top, 2.6, .74, .2]], core);
  const leaf = (x, y, z, nx, ny, nz, s) => {
    const a = rng() * 2 * PI, n = new THREE.Vector3(nx, ny, nz).normalize(), t = new THREE.Vector3(cos(a), .3, sin(a)).cross(n).normalize(), b = n.clone().cross(t);
    n.addScaledVector(t, .5 * (rng() - .5)); t.multiplyScalar(s); b.multiplyScalar(s * .55);
    const shade = (.7 + .85 * (y - .5) / .62) * (.7 + .6 * rng()), tint = rgb(rng() < .12 ? 0x7d7a35 : 0x4a5f33, shade);
    const lift = s * .35, p = (u, v, w) => [min(1.6, max(-1.6, x + t.x * u + b.x * v + n.x * w)), min(1.15, y + t.y * u + b.y * v + n.y * w), min(.65, max(-.65, z + t.z * u + b.z * v + n.z * w))];
    m.quad(p(-1, 0, 0), p(0, -1, lift), p(1, 0, lift * .4), p(0, 1, lift), tint);
  };
  const count = detail ? 760 : 130, size = detail ? .088 : .16;
  for (let i = 0; i < count; i++) {
    const u = rng() - .5, v = rng();
    if (i % 5 < 2) leaf(u * 2.9, top + .01 - .12 * (2 * u) ** 8, (rng() - .5) * .95, 0, 1, 0, size);
    else if (i % 5 < 4) { const s = i % 2 ? 1 : -1; leaf(u * 2.8, .6 + v * .45, s * (.51 - .1 * v * v), 0, .3, s, size); }
    else { const s = i % 2 ? 1 : -1; leaf(s * (1.46 - .1 * v * v), .6 + v * .45, u * .9, s, .3, 0, size); }
  }
  m.patch(0, .561, 0, .001, .001, soil);
  // One twig reaches the height the map gives the hedge
  m.quad([.3, 1.06, .02], [.34, 1.06, .02], [.36, 1.15, .03], [.33, 1.15, .03], rgb(0x56702f));
  return m.finish().scale(1 / 3.2, 1 / 1.15, 1 / 1.3);
}

function pallet(m, detail) {
  const wood = rgb(0x8a7350), rng = mulberry32(61);
  for (const z of [-.55, 0, .55]) m.box(0, .05, z, 1.28, .1, .1, rgb(0x6d5a3e));
  for (let i = 0; i < 6; i++) m.box(-.55 + i * .22, .115, 0, .15, .03, 1.28, wood);
  const layers = 6, rise = (1.25 - .13) / layers;
  for (let l = 0; l < layers; l++) for (let i = 0; i < 6; i++) {
    const across = l % 2, a = (i % 3 - 1) * .41, b = (i < 3 ? -1 : 1) * .305, x = across ? b : a, z = across ? a : b;
    const w = across ? .6 : .4, d = across ? .4 : .6, y = .13 + l * rise, tint = rgb([0xb9b1a0, 0xaaa391, 0xc4bcaa][(i + l) % 3], .85 + .25 * rng());
    const dx = (rng() - .5) * .025, k = m.p.length;
    m.loft(detail ? [[y, w - .07, d - .07, .05], [y + rise * .3, w, d, .07], [y + rise * .72, w, d, .07], [y + rise, w - .08, d - .08, .06]] : [[y, w, d, .05], [y + rise, w - .04, d - .04, .05]], tint);
    for (let j = k; j < m.p.length; j += 3) { m.p[j] += x + dx; m.p[j + 2] += z; }
    if (detail && !across) for (const s of sides) if (Math.sign(b) === s) m.box(x, y + rise * .5, z + s * .302, .2, rise * .42, .004, rgb(0x3f5f7a));
  }
  return m.finish().scale(1 / 1.3, 1 / 1.25, 1 / 1.3);
}

function kiosk(m, detail) {
  const wall = rgb(0x7f8a80), trim = rgb(0x3f4a44), shutter = rgb(0xa7a698), sign = rgb(0x8c2f22), cream = rgb(0xe4d8b4);
  m.loft([[0, 3.2, 2.4, .03], [.14, 3.2, 2.4, .03]], rgb(0x77746b));
  m.loft([[.14, 3.06, 2.26, .02], [2.4, 3.06, 2.26, .02]], wall);
  for (const x of sides) for (const z of sides) m.box(1.5 * x, 1.27, 1.1 * z, .12, 2.3, .12, trim);
  m.loft([[2.4, 3.2, 2.4, .04], [2.72, 3.2, 2.4, .04], [2.8, 3.06, 2.26, .04]], trim);
  // Front: the roller shutter hangs half closed over the counter
  m.patch(0, 1.55, 1.132, 2.5, 1.2, dark);
  const slats = detail ? 9 : 5, drop = .72;
  for (let i = 0; i < slats; i++) { const y = 2.15 - (i + .5) * drop / slats; m.box(0, y, 1.15, 2.5, drop / slats * .82, .03, i % 2 ? shutter : rgb(0x98978a)); }
  m.box(0, .93, 1.15, 2.66, .06, .1, zinc); m.box(0, 1.41, 1.16, 2.5, .05, .05, iron);
  m.patch(0, .52, 1.134, 2.6, .62, rgb(0x5d6b66)); m.patch(0, .3, 1.136, 2.6, .05, cream);
  m.patch(0, 2.56, 1.203, 2.9, .24, sign); m.patch(0, 2.665, 1.205, 2.9, .02, cream); m.patch(0, 2.455, 1.205, 2.9, .02, cream);
  if (detail) {
    stencil(m, '04-22-7717', -.62, 2.605, 1.207, .027, cream);
    for (const [x, y, w, h, c] of [[-1.38, 1.7, .16, .5, 0xb9a45a], [1.38, 1.5, .16, .6, 0x6f8f9a], [-.7, .55, .34, .42, 0xc9bfa4], [.55, .6, .5, .3, 0x9f5a35]]) m.patch(x, y, 1.139, w, h, rgb(c));
  }
  for (const turn of [1, 3]) {
    m.turn = turn;
    m.patch(0, 1.62, 1.532, 1.5, .85, trim); m.patch(0, 1.62, 1.534, 1.38, .73, dark); m.patch(0, 1.62, 1.536, .03, .73, trim);
    m.grille(0, .55, 1.533, 1.1, detail ? 8 : 4, detail ? .06 : .12, wall);
  }
  m.turn = 2;
  m.patch(-.7, 1.18, 1.132, .84, 1.98, trim); m.patch(-.7, 1.18, 1.134, .76, 1.9, rgb(0x68746b)); m.box(-.4, 1.15, 1.15, .03, .18, .05, zinc);
  m.box(.75, 1.75, 1.16, .8, .55, .08, rgb(0xb5b2a6)); m.grille(.75, 1.75, 1.201, .66, detail ? 8 : 4, detail ? .055 : .11, iron);
  return m.finish().scale(1 / 3.2, 1 / 2.8, 1 / 2.4);
}

// The panel is solid. The roof hangs out over the pavement above head height.
function shelter(m, detail) {
  const frame = rgb(0x4b5356), glass = rgb(0x26343a), poster = [0x9b5a3a, 0x3f6d7c];
  for (const x of [-2.33, 0, 2.33]) m.box(x, 1.2, 0, .12, 2.4, .3, frame);
  for (const y of [.2, 2.28]) m.box(0, y, 0, 4.7, .12, .16, frame);
  m.box(0, 1.24, 0, 4.6, 1.98, .06, glass);
  for (const [i, x] of [[0, -1.17], [1, 1.17]]) for (const turn of [0, 2]) {
    m.turn = turn;
    m.box(x, 1.24, .05, 2.05, 1.8, .06, frame);
    m.patch(x, 1.24, .082, 1.92, 1.68, rgb(poster[(i + (turn ? 1 : 0)) % 2]));
    m.patch(x - .3, 1.62, .084, 1.0, .5, rgb(0xd9cba6)); m.patch(x, .72, .084, 1.6, .16, rgb(0xe8e0cc)); m.patch(x + .5, 1.2, .084, .6, .3, rgb(0x2c3033));
    if (detail) { stencil(m, '7-60', x - .7, 1.72, .086, .05, rgb(0x33383a)); for (let k = 0; k < 4; k++) m.patch(x - .25 + .1 * (k % 2), .98 - k * .05, .084, .9 - .15 * (k % 3), .018, rgb(0xe8e0cc)); }
  }
  m.turn = 0;
  const roof = [[-.35, 2.36], [1.5, 2.4], [1.5, 2.46], [-.35, 2.5]]; // depth, height
  m.turn = 3; prism(m, roof.map(([z, y]) => [z, y]), -2.4, 2.4, rgb(0x6a7274)); m.turn = 0;
  return m.finish().scale(1 / 4.8, 1 / 2.5, 1 / .34);
}

function truck(m, detail) {
  const green = rgb(0x59643f), light = rgb(0x6c784c), shade = rgb(0x3f482d), cloth = rgb(0x6b6847), n = detail ? 14 : 8;
  m.box(-.05, .82, 0, 6.9, .22, .95, rgb(0x2b2e28));
  for (const x of [2.45, -1.35, -2.6]) for (const s of sides) wheel(m, x, .54, s * 1.03, .54, .36, n);
  for (const x of [2.45]) for (const s of sides) prism(m, [[x - .75, .95], [x - .6, .95], [x + .6, .95], [x + .75, .95], [x + .55, 1.2], [x - .55, 1.2]], s * 1.05 - .2, s * 1.05 + .2, shade);
  // Cab over the front axle, nose at +x
  prism(m, [[1.45, .9], [3.42, .9], [3.5, 1.62], [3.18, 2.56], [3.0, 2.64], [1.45, 2.64]], -1.15, 1.15, green);
  const glassLine = (a, b, z0, z1) => { // on the sloping windscreen
    const at = (t) => [3.5 - .32 * t + .012, 1.62 + .94 * t]; const [x0, y0] = at(a), [x1, y1] = at(b);
    m.quad([x0, y0, z1], [x0, y0, z0], [x1, y1, z0], [x1, y1, z1], dark);
  };
  glassLine(.08, .9, -1.03, -.03); glassLine(.08, .9, .03, 1.03);
  m.turn = 1;
  m.patch(0, 1.25, 3.47, 1.3, .42, shade); for (let i = 0; i < 6; i++) m.box(-.5 + i * .2, 1.25, 3.475, .05, .4, .03, light);
  for (const s of sides) { m.box(s * .9, 1.22, 3.47, .3, .3, .06, iron); m.disc(s * .9, 1.22, 3.505, .11, rgb(0xd8d2b8), 10); }
  m.box(0, .82, 3.52, 2.3, .24, .12, shade); m.turn = 0;
  for (const turn of [0, 2]) {
    m.turn = turn; const f = turn ? -1 : 1; // the nose is on the other hand seen from behind
    m.patch(f * 2.35, 2.12, 1.153, .95, .58, dark); m.patch(f * 2.35, 1.4, 1.153, 1.05, .74, light); m.box(f * 1.95, 1.62, 1.16, .14, .03, .03, iron);
    m.box(f * 3.2, 2.05, 1.2, .05, .4, .1, dark);
    if (detail) stencil(m, '72-108', f * 2.35 - .33, 1.42, 1.156, .032, rgb(0xd0c9a4));
    // Drop sides of the load bed
    m.box(f * -1.15, 1.32, 1.17, 4.8, .1, .05, shade);
    for (let i = 0; i < 3; i++) m.box(f * -1.15, 1.18 + i * .17, 1.19, 4.8, .14, .04, i % 2 ? light : green);
    for (let i = 0; i < 5; i++) m.box(f * (1.2 - i * 1.18), 1.34, 1.22, .07, .56, .03, iron);
    m.box(f * .55, .78, .98, 1.0, .5, .34, shade);
  }
  m.turn = 0;
  m.box(-1.15, 1.06, 0, 4.85, .1, 2.3, shade);
  // Canvas over hoops: it sags between them and is laced to the sides
  const bows = 5, per = detail ? 4 : 1, arc = detail ? 10 : 6; let last;
  for (let i = 0; i <= (bows - 1) * per; i++) {
    const t = i / ((bows - 1) * per), x = 1.24 - 4.78 * t, sag = per > 1 ? .05 * sin(PI * (i % per) / per) : 0, ring = [];
    for (let k = 0; k <= arc; k++) {
      const a = PI * k / arc, c = cos(a), s = sin(a), z = Math.sign(c) * abs(c) ** .42 * (1.21 - sag), y = 1.62 + s ** .5 * (1.28 - sag);
      ring.push(m.point(x, k === 0 || k === arc ? 1.6 : y, z, cloth.clone().multiplyScalar(.72 + .4 * s - 3 * sag), t * 4, k / arc * 4));
    }
    if (last) for (let k = 0; k < arc; k++) m.face(last[k], last[k + 1], ring[k + 1], ring[k]);
    if (i === 0 || i === (bows - 1) * per) {
      const c = m.point(x, 1.6, 0, i ? dark : shade), rim = ring.map((id) => m.point(m.p[id * 3], m.p[id * 3 + 1], m.p[id * 3 + 2], i ? dark : shade));
      for (let k = 0; k < arc; k++) i ? m.ix.push(c, rim[k], rim[k + 1]) : m.ix.push(c, rim[k + 1], rim[k]);
    }
    last = ring;
  }
  m.turn = 3; m.box(0, 1.35, 3.56, 2.3, .55, .05, green); for (const s of sides) m.box(s * .95, .92, 3.56, .3, .13, .05, rgb(0x7a1c14)); m.turn = 0;
  return m.finish().scale(1 / 7.2, 1 / 2.9, 1 / 2.5);
}

const makers = { twall, planter, pallet, kiosk, shelter, truck };
export const STREET_FIXTURES = Object.keys(makers);
// The finish each one shares with the older fixtures
export const FINISH = { twall: 'stone', planter: 'stone', pallet: 'stone', kiosk: 'steel', shelter: 'steel', truck: 'steel' };
export const streetFixture = (key, quality) => makers[key](new Fixture(), quality !== 'low');
