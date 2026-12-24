import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap } from '../src/map.js';
import { blastSites, craterSites, fireSites, scatter } from '../src/wreckage.js';
import { vehicleState } from '../src/props.js';

const MAP = buildMap();

test('the same map always gets the same damage, and building it leaves the map alone', () => {
  const before = JSON.stringify([MAP.props, MAP.buildings, MAP.colliders.length]);
  for (const build of [blastSites, craterSites, fireSites, scatter]) assert.equal(JSON.stringify(build(MAP)), JSON.stringify(build(buildMap())));
  assert.equal(JSON.stringify([MAP.props, MAP.buildings, MAP.colliders.length]), before);
});

test('nothing on the ground is tall enough to look like cover or to hide feet', () => {
  for (const { x, y, z, s, sy } of scatter(MAP).chunks) {
    assert.ok(y + sy < .62, `${x} ${z} reaches ${y + sy}`);
    assert.ok(s < .55 && [x, y, z, s, sy].every(Number.isFinite));
  }
});

test('craters keep clear of cover, buildings and arriving enemies', () => {
  const craters = craterSites(MAP);
  assert.ok(craters.length > 30 && craters.length < 90);
  for (const c of craters) {
    for (const p of MAP.props) assert.ok(Math.abs(p.x - c.x) > p.w / 2 + c.r || Math.abs(p.z - c.z) > p.d / 2 + c.r);
    for (const b of MAP.buildings) assert.ok(Math.abs(b.x - c.x) > b.w / 2 + c.r || Math.abs(b.z - c.z) > b.d / 2 + c.r);
    for (const [x, z] of Object.values(MAP.spawns).flat()) assert.ok(Math.hypot(x - c.x, z - c.z) > 5);
  }
});

test('shell hits lie on the face of their building', () => {
  const sites = blastSites(MAP);
  assert.ok(sites.length >= 20);
  for (const { building: b, x, y, z, nx, nz } of sites) {
    assert.equal(Math.abs(nx) + Math.abs(nz), 1);
    assert.ok(y > 3 && y < b.h);
    assert.ok(Math.abs(nx ? x - b.x - nx * b.w / 2 : z - b.z - nz * b.d / 2) < 1e-6);
    assert.ok(Math.abs(nx ? z - b.z : x - b.x) < (nx ? b.d : b.w) / 2);
  }
});

test('fires burn on wrecks, apart from each other and away from the command post', () => {
  const cars = fireSites(MAP).filter((f) => f.car);
  assert.ok(cars.length >= 6 && cars.length <= 9);
  cars.forEach((f, i) => {
    const p = MAP.props.find((p) => p.x === f.x && p.z === f.z);
    assert.ok(vehicleState(p).burnt);
    assert.ok(Math.hypot(f.x - MAP.playerStart.x, f.z - MAP.playerStart.z) > 30);
    for (const g of cars.slice(i + 1)) assert.ok(Math.hypot(f.x - g.x, f.z - g.z) >= 34);
  });
});
