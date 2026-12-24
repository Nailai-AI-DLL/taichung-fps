// Where a soldier can take cover: beside every solid thing on the map, worked out once. No three.js or DOM.
import { raycastWorld, flowField, cellIx, cellCenter, GRID_N, HALF } from './core.js';

const REACH = .62;            // from the face of the obstacle to the middle of the soldier
export const LOW = 1.42;      // a standing soldier fires over anything up to this height
const CELL = 12, SIDE = Math.ceil(HALF * 2 / CELL);
const bucket = (v) => Math.max(0, Math.min(SIDE - 1, Math.floor((v + HALF) / CELL)));

// Can a body walk straight from a to b?
export function lineFree(ax, az, bx, bz, colliders, r = .38) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, nx = -dz / l * r, nz = dx / l * r;
  for (const s of [0, 1, -1]) if (raycastWorld(ax + nx * s, .5, az + nz * s, dx, 0, dz, colliders) < 1) return false;
  return true;
}

// A node: x, z where to stand; nx, nz pointing away from the obstacle; h its height; low when it is fired over;
// peeks, places a step past the corner; ex, ez the nearest open cell of the path grid.
export function buildCover(colliders, grid, from = { x: 0, z: 20 }) {
  const nodes = [], cells = Array.from({ length: SIDE * SIDE }, () => []);
  const reach = flowField(grid, cellIx(from.x), cellIx(from.z), new Int16Array(GRID_N * GRID_N));
  const room = (x, z) => Math.abs(x) < HALF - 4 && Math.abs(z) < HALF - 4 &&
    !colliders.some((c) => c.maxY > .35 && x > c.minX - .42 && x < c.maxX + .42 && z > c.minZ - .42 && z < c.maxZ + .42);
  function entry(x, z) {
    const ix = cellIx(x), iz = cellIx(z); let best = null, far = 4.5;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const cx = ix + i, cz = iz + j, k = cx + cz * GRID_N;
      if (cx < 0 || cz < 0 || cx >= GRID_N || cz >= GRID_N || grid[k] || reach[k] < 0) continue;
      const ex = cellCenter(cx), ez = cellCenter(cz), d = Math.hypot(ex - x, ez - z);
      if (d < far && lineFree(x, z, ex, ez, colliders)) { far = d; best = { ex, ez }; }
    }
    return best;
  }
  for (const c of colliders) {
    if (c.kind === 'bound' || c.kind === 'tree' || c.maxY < .9) continue;
    const low = c.maxY <= LOW;
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const length = nx ? c.maxZ - c.minZ : c.maxX - c.minX, mid = nx ? (c.minZ + c.maxZ) / 2 : (c.minX + c.maxX) / 2;
      if (length < .8) continue;
      const face = nx > 0 ? c.maxX : nx < 0 ? c.minX : nz > 0 ? c.maxZ : c.minZ, out = face + (nx + nz) * REACH;
      const at = (t) => nx ? { x: out, z: mid + t } : { x: mid + t, z: out };
      const end = length / 2, spots = new Set();
      if (length < 1.7) spots.add(0);
      else if (low) { const n = Math.max(2, Math.round(length / 1.8)); for (let i = 0; i < n; i++) spots.add(-end + (i + .5) * length / n); }
      else { spots.add(-end + .42); spots.add(end - .42); }
      for (const t of spots) {
        const p = at(t); if (!room(p.x, p.z)) continue;
        const way = entry(p.x, p.z); if (!way) continue;
        const peeks = [-1, 1].filter((s) => end - s * t < 1.1).map((s) => at(s * (end + .55))).filter((q) => room(q.x, q.z));
        if (!low && !peeks.length) continue;
        const node = { ...p, nx, nz, h: c.maxY, low, peeks, ...way, owner: null };
        nodes.push(node); cells[bucket(p.x) + bucket(p.z) * SIDE].push(node);
      }
    }
  }
  function near(x, z, r, out = []) {
    out.length = 0;
    for (let j = bucket(z - r); j <= bucket(z + r); j++) for (let i = bucket(x - r); i <= bucket(x + r); i++)
      for (const n of cells[i + j * SIDE]) if (Math.hypot(n.x - x, n.z - z) <= r) out.push(n);
    return out;
  }
  return { nodes, near };
}

// Does the obstacle stand between a kneeling (or, behind a tall one, standing) soldier and somebody at (x, z)?
export function shelters(node, x, z, colliders, eye = 1.5) {
  const dx = x - node.x, dz = z - node.z, d = Math.hypot(dx, dz) || 1;
  if (-(dx * node.nx + dz * node.nz) / d < .34) return false;
  const y = node.low ? .8 : 1.45;
  return raycastWorld(node.x, y, node.z, dx, eye - y, dz, colliders) < 1;
}
