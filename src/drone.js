// The kamikaze drone: a carbon frame, four motors with spinning blades, battery, camera and a shaped charge underneath.
// Drawn in code. It fits the hit box in enemies.js (1 x .5 x 1 m) and looks along +Z.
import * as THREE from '../vendor/three.module.min.js';
import { Model } from './prop-model.js';

const { sin, cos, PI } = Math;
const tone = (hex) => new THREE.Color(hex);
const CARBON = tone(0x17191c), EDGE = tone(0x2b2e33), METAL = tone(0x6d7075), PACK = tone(0x3a4031), TAPE = tone(0xa8792c), CASE = tone(0x4a5238), COPPER = tone(0x8a4f2c), LENS = tone(0x06080c);
export const MOTORS = [[.33, .33], [-.33, .33], [.33, -.33], [-.33, -.33]];

// A turned part along Y ('y') or Z ('z'): rows of [distance, radius].
function turned(m, x, y, z, rows, steps, tint, axis = 'y') {
  let last;
  for (const [d, r] of rows) {
    const first = m.p.length / 3;
    for (let i = 0; i <= steps; i++) {
      const a = i / steps * 2 * PI, u = cos(a) * r, v = sin(a) * r;
      axis === 'y' ? m.point(x + u, y + d, z - v, tint, i / steps, d) : m.point(x + u, y + v, z + d, tint, i / steps, d);
    }
    if (last !== undefined) for (let i = 0; i < steps; i++) m.face(last + i, last + i + 1, first + i + 1, first + i);
    last = first;
  }
}

function frame(detail) {
  const m = new Model(), steps = detail ? 14 : 8;
  // Two carbon plates on spacers, electronics between them
  for (const y of [-.035, .035]) m.loft([[y - .005, .17, .36, .045], [y + .005, .17, .36, .045]], CARBON);
  for (const x of [-.065, .065]) for (const z of [-.15, 0, .15]) turned(m, x, -.03, z, [[0, .008], [.06, .008]], 6, METAL);
  m.box(0, 0, -.02, .10, .045, .16, EDGE);
  for (const [x, z] of MOTORS) {
    const a = Math.atan2(z, x), l = Math.hypot(x, z), c = cos(a), s = sin(a);
    // Tapered arm from the frame to the motor
    const across = (d, w, y) => [[c * d - s * w, y, s * d + c * w], [c * d + s * w, y, s * d - c * w]];
    const rows = [[.09, .032], [.26, .021], [l + .03, .026]];
    for (let i = 0; i < 2; i++) {
      const [d0, w0] = rows[i], [d1, w1] = rows[i + 1], [a0, b0] = across(d0, w0, .012), [a1, b1] = across(d1, w1, .012), low = ([px, , pz]) => [px, -.012, pz];
      m.quad(a0, a1, b1, b0, CARBON); m.quad(low(b0), low(b1), low(a1), low(a0), CARBON);
      m.quad(low(a0), low(a1), a1, a0, EDGE); m.quad(b0, b1, low(b1), low(b0), EDGE);
    }
    turned(m, x, .012, z, [[0, .030], [.008, .037], [.040, .037], [.048, .031], [.050, .010], [.066, .009], [.066, 0]], steps, METAL);
    turned(m, x, .012, z, [[.012, .0385], [.030, .0385]], steps, COPPER);
    // Landing leg
    m.box(x, -.075, z, .014, .13, .014, EDGE); m.box(x, -.142, z, .03, .012, .03, CARBON);
  }
  // Battery held down by a strap, antennas at the back
  m.loft([[.042, .085, .22, .012], [.10, .085, .22, .016], [.106, .075, .21, .016]], PACK);
  m.box(0, .075, .03, .093, .072, .028, TAPE); m.box(.02, .11, -.09, .018, .014, .05, COPPER);
  for (const s of [-1, 1]) m.box(s * .06, .10, -.19, .008, .17, .008, CARBON, s * .35);
  // The charge: a cone-nosed tube, taped on
  turned(m, 0, -.105, 0, [[-.19, 0], [-.19, .035], [-.17, .052], [.05, .055], [.13, .040], [.21, .012], [.215, 0]], steps + 4, CASE, 'z');
  for (const z of [-.12, .02]) turned(m, 0, -.105, z, [[-.016, .0575], [.016, .0575]], steps + 4, TAPE, 'z');
  // Camera in its cage
  m.box(0, .005, .205, .055, .05, .045, EDGE);
  for (const s of [-1, 1]) m.box(s * .042, .005, .20, .006, .085, .075, CARBON);
  turned(m, 0, .005, .225, [[0, .021], [.022, .021], [.024, .017]], steps, METAL, 'z');
  turned(m, 0, .005, .247, [[0, .017], [.004, .009], [.005, 0]], steps, LENS, 'z');
  const g = m.finish();
  return g;
}

function blades() {
  const m = new Model();
  for (const s of [0, PI]) for (let i = 0; i < 5; i++) {
    // Pitch falls off towards the tip
    const edge = (k) => { const r = .012 + .135 * k, w = .017 * (1 - .55 * k * k), t = .55 - .35 * k; return [[r, w * sin(t), w * cos(t)], [r, -w * sin(t), -w * cos(t)]].map(([x, y, z]) => [x * cos(s) + z * sin(s), y, -x * sin(s) + z * cos(s)]); };
    const [a, b] = edge(i / 5), [c, d] = edge((i + 1) / 5);
    m.quad(b, d, c, a, i === 4 ? TAPE : EDGE);
  }
  return m.finish();
}

let shared;
function parts() {
  if (shared) return shared;
  const streaks = new Uint8Array(128 * 4);
  // Blurred blades: uneven rings, brighter towards the tip
  for (let i = 0; i < 128; i++) { const r = i / 127, v = r > .96 ? 0 : 60 + 60 * r + 26 * sin(r * 47) + (r > .86 ? 70 : 0); streaks.set([255, 255, 255, Math.max(0, Math.min(255, v))], i * 4); }
  const ring = new THREE.DataTexture(streaks, 128, 1); ring.magFilter = ring.minFilter = THREE.LinearFilter; ring.needsUpdate = true;
  const disc = new THREE.CircleGeometry(.152, 32).rotateX(-PI / 2), p = disc.attributes.position, uv = disc.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, Math.hypot(p.getX(i), p.getZ(i)) / .152, .5);
  return shared = {
    frame: frame(true), blades: blades(), disc,
    skin: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .52, metalness: .25, side: THREE.DoubleSide, emissive: 0x0b0c0e }),
    blur: new THREE.MeshBasicMaterial({ map: ring, color: 0x4a4038, transparent: true, opacity: .38, depthWrite: false, side: THREE.DoubleSide }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(5.5, .35, .12) }),
    bulb: new THREE.SphereGeometry(.017, 8, 6),
  };
}

// All drones share geometry and materials, so nothing needs disposing with one of them.
export function buildDrone() {
  const s = parts(), body = new THREE.Group(), mesh = new THREE.Mesh(s.frame, s.skin);
  mesh.castShadow = true; body.add(mesh);
  const rotors = MOTORS.map(([x, z]) => {
    const hub = new THREE.Group(); hub.position.set(x, .072, z);
    hub.add(new THREE.Mesh(s.blades, s.skin), new THREE.Mesh(s.disc, s.blur)); body.add(hub); return hub;
  });
  // The red lamps are how players find it in the sky.
  for (const [x, y, z] of [[0, .045, .21], [.33, -.02, .33], [-.33, -.02, .33], [0, -.04, -.2]]) { const l = new THREE.Mesh(s.bulb, s.lamp); l.position.set(x, y, z); body.add(l); }
  return { body, rotors };
}
