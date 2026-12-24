// How open the streets are, from the map alone: how far a standing person sees, and how far the nearest cover is.
//   node scripts/openness.mjs [path/to/map.js] [plan.svg]
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import { raycastWorld, buildGrid, flowField, cellIx, GRID_N } from '../src/core.js';
const { buildMap } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '../src/map.js');
const MAP = buildMap(), grid = buildGrid(MAP.colliders), flow = flowField(grid, cellIx(0), cellIx(20), new Int16Array(GRID_N * GRID_N));
const cover = MAP.colliders.filter((c) => c.kind !== 'bound' && c.kind !== 'tree' && c.maxY >= .9);
const areas = { park: [-60, 60, -11, 40], plaza: [-60, 60, -58, -30], theatre: [-58, 58, 60, 88], roads: null };
const pct = (a, q) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * q)];
const onRoad = (x, z) => Math.abs(x) < 165 && Math.abs(z) < 165 && MAP.roads.some((r) => Math.abs((r.axis === 'x' ? z : x) - r.c) < r.w / 2);
for (const [name, a] of Object.entries(areas)) {
  const sight = [], near = [];
  for (let x = -164; x <= 164; x += 4) for (let z = -164; z <= 164; z += 4) {
    if (a ? x < a[0] || x > a[1] || z < a[2] || z > a[3] : !onRoad(x, z)) continue;
    if (flow[cellIx(x) + cellIx(z) * GRID_N] < 0) continue;
    let sum = 0; for (let i = 0; i < 48; i++) { const t = i / 48 * 2 * Math.PI; sum += 80 * raycastWorld(x, 1.4, z, Math.cos(t) * 80, 0, Math.sin(t) * 80, MAP.colliders); }
    sight.push(sum / 48);
    near.push(Math.min(...cover.map((c) => Math.hypot(Math.max(c.minX - x, 0, x - c.maxX), Math.max(c.minZ - z, 0, z - c.maxZ)))));
  }
  console.log(name.padEnd(8), `points ${sight.length}`, `mean sight ${pct(sight, .5).toFixed(1)} m`, `cover: median ${pct(near, .5).toFixed(1)} m, 90% within ${pct(near, .9).toFixed(1)} m`);
}
console.log('props', MAP.props.length, 'reachable cells', flow.filter((v) => v >= 0).length);
if (process.argv[3]) {
  const tint = (c) => c.kind === 'bldg' ? '#555' : c.kind === 'tree' ? '#3a7a3a' : c.maxY > 1.5 ? '#c33' : '#e90';
  writeFileSync(process.argv[3], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-170 -170 340 340" width="1700" height="1700"><rect x="-170" y="-170" width="340" height="340" fill="#ddd"/>`
    + MAP.blocks.map((b) => `<rect x="${b.x0}" y="${b.z0}" width="${b.x1 - b.x0}" height="${b.z1 - b.z0}" fill="${b.green ? '#cdeac0' : '#f6f6f6'}"/>`).join('')
    + MAP.trees.map((t) => `<circle cx="${t.x}" cy="${t.z}" r="1.6" fill="#3a7a3a55"/>`).join('')
    + MAP.colliders.filter((c) => c.kind !== 'bound').map((c) => `<rect x="${c.minX}" y="${c.minZ}" width="${c.maxX - c.minX}" height="${c.maxZ - c.minZ}" fill="${tint(c)}"/>`).join('')
    + `<circle cx="0" cy="20" r="1.5" fill="#00f"/></svg>`);
}
