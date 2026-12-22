// Pure logic (no three.js or DOM), testable with node --test.

export const HALF = 200;      // half the map side length (metres)
export const CELL = 2;        // pathfinding cell size (4 m seals off the sandbag post; see the decision record)
export const GRID_N = (HALF * 2) / CELL;
const N = GRID_N;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Segment o + d*t (t in [0,1]) against an AABB; returns the entry t, or -1 on a miss
export function segAABB(ox, oy, oz, dx, dy, dz, b) {
  let t0 = 0, t1 = 1, ta, tb, inv;
  if (Math.abs(dx) < 1e-9) { if (ox < b.minX || ox > b.maxX) return -1; }
  else { inv = 1 / dx; ta = (b.minX - ox) * inv; tb = (b.maxX - ox) * inv; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1; }
  if (Math.abs(dy) < 1e-9) { if (oy < b.minY || oy > b.maxY) return -1; }
  else { inv = 1 / dy; ta = (b.minY - oy) * inv; tb = (b.maxY - oy) * inv; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1; }
  if (Math.abs(dz) < 1e-9) { if (oz < b.minZ || oz > b.maxZ) return -1; }
  else { inv = 1 / dz; ta = (b.minZ - oz) * inv; tb = (b.maxZ - oz) * inv; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return -1; }
  return t0;
}

const SMIN = -208, SCELL = 16, SN = 26; // 26 * 16 = 416 m covers [-208, 208]
const scell = (v) => Math.max(0, Math.min(SN - 1, Math.floor((v - SMIN) / SCELL)));

// Builds a 2D spatial hash grid attached to `colliders` so raycastWorld, resolveCircle, and groundAt skip distant AABBs.
export function indexColliders(colliders) {
  const cells = Array.from({ length: SN * SN }, () => []);
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const x0 = scell(c.minX), x1 = scell(c.maxX), z0 = scell(c.minZ), z1 = scell(c.maxZ);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) cells[ix + iz * SN].push(i);
  }
  colliders._spatial = { cells, seen: new Int32Array(colliders.length), stamp: 0 };
  return colliders;
}

function nextStamp(sp) {
  if (++sp.stamp >= 0x7ffffff0) { sp.seen.fill(0); sp.stamp = 1; }
  return sp.stamp;
}

// What a ray stopped at: the collider kind and the axis-aligned face it entered. Call it with the
// hit point; the ground is a hit near y = 0 and open air returns null.
export function surfaceAt(x, y, z, colliders, slack = 0.09) {
  let best = null, gap = slack;
  for (const c of colliders) {
    if (x < c.minX - slack || x > c.maxX + slack || y < c.minY - slack || y > c.maxY + slack || z < c.minZ - slack || z > c.maxZ + slack) continue;
    const faces = [[Math.abs(x - c.minX), -1, 0, 0], [Math.abs(x - c.maxX), 1, 0, 0], [Math.abs(z - c.minZ), 0, 0, -1], [Math.abs(z - c.maxZ), 0, 0, 1], [Math.abs(y - c.maxY), 0, 1, 0]];
    for (const f of faces) if (f[0] < gap) { gap = f[0]; best = { kind: c.kind, x: f[1], y: f[2], z: f[3] }; }
  }
  if (!best && y < slack) best = { kind: 'ground', x: 0, y: 1, z: 0 };
  return best;
}

// Returns the first t at which the segment hits the world, or 1 if it hits nothing
export function raycastWorld(ox, oy, oz, dx, dy, dz, colliders) {
  const sp = colliders._spatial;
  if (!sp) {
    let best = 1;
    for (let i = 0; i < colliders.length; i++) {
      const t = segAABB(ox, oy, oz, dx, dy, dz, colliders[i]);
      if (t >= 0 && t < best) best = t;
    }
    return best;
  }
  const SMAX = SMIN + SN * SCELL;
  let t0 = 0, t1 = 1;
  if (Math.abs(dx) < 1e-9) { if (ox < SMIN || ox > SMAX) return 1; }
  else { let ta = (SMIN - ox) / dx, tb = (SMAX - ox) / dx; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return 1; }
  if (Math.abs(dz) < 1e-9) { if (oz < SMIN || oz > SMAX) return 1; }
  else { let ta = (SMIN - oz) / dz, tb = (SMAX - oz) / dz; if (ta > tb) { const s = ta; ta = tb; tb = s; } if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return 1; }

  const stamp = nextStamp(sp), seen = sp.seen, cells = sp.cells;
  let ix = scell(ox + dx * t0), iz = scell(oz + dz * t0), best = 1;
  const stepX = dx > 1e-9 ? 1 : dx < -1e-9 ? -1 : 0;
  const stepZ = dz > 1e-9 ? 1 : dz < -1e-9 ? -1 : 0;
  const tDeltaX = stepX ? Math.abs(SCELL / dx) : Infinity;
  const tDeltaZ = stepZ ? Math.abs(SCELL / dz) : Infinity;
  let tMaxX = stepX ? (SMIN + (ix + (stepX > 0 ? 1 : 0)) * SCELL - ox) / dx : Infinity;
  let tMaxZ = stepZ ? (SMIN + (iz + (stepZ > 0 ? 1 : 0)) * SCELL - oz) / dz : Infinity;

  while (ix >= 0 && ix < SN && iz >= 0 && iz < SN) {
    const bucket = cells[ix + iz * SN];
    for (let j = 0; j < bucket.length; j++) {
      const idx = bucket[j];
      if (seen[idx] === stamp) continue;
      seen[idx] = stamp;
      const t = segAABB(ox, oy, oz, dx, dy, dz, colliders[idx]);
      if (t >= 0 && t < best) best = t;
    }
    const tNext = tMaxX < tMaxZ ? tMaxX : tMaxZ;
    if (tNext > best || tNext > t1) break;
    if (tMaxX < tMaxZ) { ix += stepX; tMaxX += tDeltaX; }
    else { iz += stepZ; tMaxZ += tDeltaZ; }
  }
  return best;
}

// Pushes a cylinder (a circle in the XZ plane) out of AABBs; p needs x and z. Low objects you can step onto (top <= feet + 0.35) do not block.
export function resolveCircle(p, r, feetY, bodyH, colliders) {
  const sp = colliders._spatial;
  const push = (c) => {
    if (c.maxY <= feetY + 0.35 || c.minY >= feetY + bodyH) return;
    const cx = p.x < c.minX ? c.minX : p.x > c.maxX ? c.maxX : p.x;
    const cz = p.z < c.minZ ? c.minZ : p.z > c.maxZ ? c.maxZ : p.z;
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) return;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), k = (r - d) / d;
      p.x += dx * k; p.z += dz * k;
    } else {
      const l = p.x - c.minX, rr = c.maxX - p.x, n = p.z - c.minZ, f = c.maxZ - p.z;
      const m = Math.min(l, rr, n, f);
      if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r;
      else if (m === n) p.z = c.minZ - r; else p.z = c.maxZ + r;
    }
  };
  for (let pass = 0; pass < 2; pass++) {
    if (!sp) {
      for (let i = 0; i < colliders.length; i++) push(colliders[i]);
    } else {
      const stamp = nextStamp(sp), seen = sp.seen, cells = sp.cells;
      const x0 = scell(p.x - r), x1 = scell(p.x + r), z0 = scell(p.z - r), z1 = scell(p.z + r);
      for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
        const bucket = cells[ix + iz * SN];
        for (let j = 0; j < bucket.length; j++) {
          const idx = bucket[j];
          if (seen[idx] === stamp) continue;
          seen[idx] = stamp;
          push(colliders[idx]);
        }
      }
    }
  }
  return p;
}

// Standing height under the feet (ground 0 or the top of a low object)
export function groundAt(x, z, feetY, colliders, r = 0.25) {
  let g = 0;
  const sp = colliders._spatial;
  if (!sp) {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.maxY > feetY + 0.35 || c.maxY <= g) continue;
      if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) g = c.maxY;
    }
    return g;
  }
  const stamp = nextStamp(sp), seen = sp.seen, cells = sp.cells;
  const x0 = scell(x - r), x1 = scell(x + r), z0 = scell(z - r), z1 = scell(z + r);
  for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
    const bucket = cells[ix + iz * SN];
    for (let j = 0; j < bucket.length; j++) {
      const idx = bucket[j];
      if (seen[idx] === stamp) continue;
      seen[idx] = stamp;
      const c = colliders[idx];
      if (c.maxY > feetY + 0.35 || c.maxY <= g) continue;
      if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) g = c.maxY;
    }
  }
  return g;
}

export const cellIx = (v) => Math.max(0, Math.min(N - 1, Math.floor((v + HALF) / CELL)));
export const cellCenter = (i) => -HALF + (i + 0.5) * CELL;

// Every blocking obstacle (cars, barriers, sandbags included) goes into the grid
export function buildGrid(colliders) {
  const g = new Uint8Array(N * N);
  for (let i = 0; i < N; i++) { g[i] = g[i + (N - 1) * N] = g[i * N] = g[N - 1 + i * N] = 1; }
  for (const c of colliders) {
    if (c.maxY < 0.5) continue;
    // A cell is blocked if an obstacle (inflated by the unit radius) touches its square, so a path through cell centres never clips anything
    const m = 0.45 + CELL / 2;
    const x0 = cellIx(c.minX - m - CELL / 2), x1 = cellIx(c.maxX + m + CELL / 2);
    const z0 = cellIx(c.minZ - m - CELL / 2), z1 = cellIx(c.maxZ + m + CELL / 2);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const cx = cellCenter(ix), cz = cellCenter(iz);
      if (cx > c.minX - m && cx < c.maxX + m && cz > c.minZ - m && cz < c.maxZ + m) g[ix + iz * N] = 1;
    }
  }
  return g;
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const _q = new Int32Array(N * N);

export function nearestFree(grid, ix, iz) {
  for (let r = 1; r < N; r++) {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const x = ix + dx, z = iz + dz;
      if (x < 0 || z < 0 || x >= N || z >= N) continue;
      if (!grid[x + z * N]) return x + z * N;
    }
  }
  return -1;
}

// BFS from the target cell; out[i] = steps to the target (-1 if unreachable)
export function flowField(grid, ix, iz, out) {
  out.fill(-1);
  let s = ix + iz * N;
  if (grid[s]) { s = nearestFree(grid, ix, iz); if (s < 0) return out; }
  let h = 0, t = 0;
  out[s] = 0; _q[t++] = s;
  while (h < t) {
    const c = _q[h++], cx = c % N, cz = (c / N) | 0, d = out[c] + 1;
    for (let k = 0; k < 8; k++) {
      const nx = cx + DX[k], nz = cz + DZ[k];
      if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
      const n = nx + nz * N;
      if (grid[n] || out[n] >= 0) continue;
      if (k >= 4 && (grid[nx + cz * N] || grid[cx + nz * N])) continue; // no corner cutting
      out[n] = d; _q[t++] = n;
    }
  }
  return out;
}

// Returns the neighbour cell to move to, or -1 if none is better
export function nextCell(grid, flow, ix, iz) {
  const cur = ix + iz * N;
  const stuck = grid[cur] || flow[cur] < 0; // pushed into a blocked cell: take any reachable neighbour to get out
  let best = -1, bd = stuck ? Infinity : flow[cur];
  for (let k = 0; k < 8; k++) {
    const nx = ix + DX[k], nz = iz + DZ[k];
    if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
    const n = nx + nz * N;
    if (flow[n] < 0) continue;
    if (!stuck && k >= 4 && (grid[nx + iz * N] || grid[ix + nz * N])) continue;
    if (flow[n] < bd) { bd = flow[n]; best = n; }
  }
  return best;
}

// The point a unit at (x,z) should walk toward next; heads straight for (px,pz) when no cell is closer
export function flowTarget(grid, flow, x, z, px, pz, out) {
  const n = nextCell(grid, flow, cellIx(x), cellIx(z));
  if (n >= 0 && flow[n] > 0) { out.x = cellCenter(n % N); out.z = cellCenter((n / N) | 0); }
  else { out.x = px; out.z = pz; }
  return out;
}

export function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
