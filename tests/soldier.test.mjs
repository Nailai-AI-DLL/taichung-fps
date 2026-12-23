import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three.module.min.js';
import { KNEEL, bend, boneSpot, createFall, createSoldierMotion, legsFor } from '../src/soldier-motion.js';
import { buildGear } from '../src/soldier-gear.js';

const glb = name => {
  const b = readFileSync(new URL(`../assets/models/${name}.glb`, import.meta.url)), n = b.readUInt32LE(12);
  return { size: b.length, json: JSON.parse(b.subarray(20, 20 + n)) };
};
const soldier = glb('soldier'), gear = glb('soldier-gear');

// The skeleton of the shipped file in its rest pose, standing in a group like an enemy
function stand(scale = 1) {
  const nodes = soldier.json.nodes.map(n => {
    const o = new THREE.Object3D(); o.name = (n.name || '').replace(/[\s:.]/g, '');
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.scale) o.scale.fromArray(n.scale);
    return o;
  });
  soldier.json.nodes.forEach((n, i) => n.children?.forEach(c => nodes[i].add(nodes[c])));
  const body = new THREE.Group(), group = new THREE.Group();
  for (const i of soldier.json.scenes[0].nodes) body.add(nodes[i]);
  body.scale.setScalar(1.9); group.add(body); group.scale.setScalar(scale); group.updateMatrixWorld(true);
  return { group, body, at: n => { group.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(body.getObjectByName('mixamorig' + n).matrixWorld); } };
}
const calm = { kneel: false, travel: null, aiming: true };
const run = (m, seconds, o) => { for (let t = 0; t < seconds; t += 1 / 60) { m.restore(); m.update(1 / 60, o); } };

test('the soldier keeps its skeleton, its four clips and a full set of maps', () => {
  const j = soldier.json;
  assert.deepEqual(j.animations.map(a => a.name), ['die', 'run', 'walk', 'aim']);
  assert.equal(j.materials.length, 1);
  assert.ok(j.materials[0].normalTexture && j.materials[0].pbrMetallicRoughness.metallicRoughnessTexture);
  assert.ok(soldier.size < 1.8e6 && gear.size < 1.1e6, `${soldier.size} ${gear.size}`);
});

test('every piece of kit belongs to a soldier type and to a bone', () => {
  const bones = new Set(soldier.json.nodes.map(n => (n.name || '').replace(/^mixamorig:?/, '')));
  const types = new Set();
  for (const n of gear.json.nodes.filter(n => n.mesh !== undefined)) {
    const [type, bone] = n.name.split('_'); types.add(type); assert.ok(bones.has(bone), n.name);
  }
  assert.deepEqual([...types].sort(), ['assault', 'heavy', 'rifle']);
});

test('kit parts merge into one mesh per type, each bound to its bone', () => {
  const root = new THREE.Group(), bone = n => Object.assign(new THREE.Bone(), { name: 'mixamorig' + n });
  for (const name of ['rifle_Head', 'rifle_Hips', 'heavy_Head']) { const m = new THREE.Mesh(new THREE.BoxGeometry()); m.name = name; m.position.x = 3; root.add(m); }
  const kits = buildGear(root, new THREE.Skeleton([bone('Hips'), bone('Head')]));
  assert.deepEqual(Object.keys(kits).sort(), ['heavy', 'rifle']);
  const g = kits.rifle.geometry;
  assert.equal(g.attributes.position.count, 48); assert.equal(Math.max(...g.index.array), 47);
  assert.deepEqual([g.attributes.skinIndex.getX(0), g.attributes.skinIndex.getX(24)], [1, 0]);
  assert.ok(g.attributes.position.getX(0) > 2);
  root.children[0].name = 'rifle_Tail';
  assert.throws(() => buildGear(root, new THREE.Skeleton([bone('Hips')])), /unknown bone/);
});

test('additions do not pile up while a clip stands still', () => {
  const { group, body, at } = stand(), m = createSoldierMotion(group, body), before = at('Head');
  run(m, 10, calm);
  assert.ok(at('Head').distanceTo(before) < .06, `${at('Head').distanceTo(before)}`);
  body.traverse(o => assert.ok(Math.abs(o.quaternion.length() - 1) < 1e-3, o.name));
  assert.throws(() => m.update(1 / 60, calm), /restore/);
});

test('a hit bends the soldier away from the shot and wears off', () => {
  for (const turn of [0, 1.2, 3]) {
    const { group, body, at } = stand(); group.rotation.y = turn;
    const m = createSoldierMotion(group, body); run(m, .2, calm); const before = at('Head');
    m.hit(1, 0, .4); run(m, .08, calm);
    assert.ok(at('Head').x - before.x > .05, `${turn}: ${at('Head').x - before.x}`);
    run(m, 1.2, calm); assert.ok(at('Head').distanceTo(before) < .03);
  }
});

test('kneeling lowers the head, keeps the feet on the ground and is reversible', () => {
  for (const scale of [.95, 1, 1.25]) {
    const { group, body, at } = stand(scale), m = createSoldierMotion(group, body); run(m, .1, calm);
    const head = at('Head').y;
    run(m, 1, { ...calm, kneel: true });
    assert.equal(m.kneeling(), 1);
    assert.ok(head - at('Head').y > KNEEL * scale * .9);
    for (const f of ['LeftFoot', 'RightFoot']) assert.ok(at(f).y > .05 && at(f).y < .25 * scale, `${f} ${at(f).y}`);
    run(m, 1, calm); assert.equal(m.kneeling(), 0); assert.ok(Math.abs(at('Head').y - head) < .04);
  }
});

test('loading moves the left hand and ends on time', () => {
  const { group, body, at } = stand(), m = createSoldierMotion(group, body), gun = new THREE.Object3D();
  gun.position.set(-.1, 1.35, .3); group.add(gun); const o = { ...calm, gun };
  run(m, .1, o); const before = at('LeftHand');
  m.reload(1.5); run(m, .5, o); assert.ok(at('LeftHand').distanceTo(before) > .15); assert.ok(m.reloading());
  run(m, 1.5, o); assert.ok(!m.reloading() && at('LeftHand').distanceTo(before) < .03);
});

test('legs step backwards when the soldier retreats and never twist past 60 degrees', () => {
  assert.deepEqual(legsFor(0), { back: false, yaw: 0 });
  assert.equal(legsFor(Math.PI).back, true); assert.ok(Math.abs(legsFor(Math.PI).yaw) < 1e-9);
  for (let a = -Math.PI; a <= Math.PI; a += .05) assert.ok(Math.abs(legsFor(a).yaw) <= 1.05);
});

test('two bones keep their lengths when they reach', () => {
  const a = new THREE.Vector3(0, 1, 0), out = new THREE.Vector3(), target = new THREE.Vector3(.2, .4, .1);
  bend(a, target, .4, .45, new THREE.Vector3(0, 0, 1), out);
  assert.ok(Math.abs(out.distanceTo(a) - .4) < 1e-6 && Math.abs(out.distanceTo(target) - .45) < 1e-6 && out.z > 0);
});

function fall(options, scale = 1) {
  const s = stand(scale), f = createFall(s.group, s.body, { push: { x: 0, y: .25, z: -1.4 }, ...options });
  const lengths = [[0, 9], [9, 10], [1, 11], [2, 5], [5, 6]], first = lengths.map(([a, b]) => f.points[a].distanceTo(f.points[b]));
  for (let t = 0; t < 6; t += 1 / 60) f.update(1 / 60);
  lengths.forEach(([a, b], i) => assert.ok(Math.abs(f.points[a].distanceTo(f.points[b]) - first[i]) < .06 * scale, `length ${a}-${b}`));
  for (const p of f.points) assert.ok(Number.isFinite(p.x + p.y + p.z));
  s.body.traverse(o => assert.ok(Math.abs(o.quaternion.length() - 1) < 1e-3, o.name));
  return { ...s, f };
}

test('every fall ends on the ground, whatever the direction, cause and size', () => {
  for (const scale of [.95, 1, 1.25]) for (const headshot of [false, true]) for (const blast of [false, true]) for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, k = blast ? 4.5 : 1.4;
    const { at, f } = fall({ push: { x: Math.sin(a) * k, y: blast ? 2.6 : .25, z: Math.cos(a) * k }, headshot, blast }, scale), label = `${scale} ${headshot} ${blast} ${i}`;
    assert.ok(f.done(), label);
    assert.ok(at('Hips').y < .45 * scale, `${label} hips ${at('Hips').y}`);
    assert.ok(at('Head').y < .5 * scale, `${label} head ${at('Head').y}`);
    for (const p of f.points) assert.ok(p.y > .02, `${label} below ground`);
  }
});

test('a shot from the front and one from behind end in different poses', () => {
  const back = fall({ push: { x: 0, y: .25, z: -1.6 } }), front = fall({ push: { x: 0, y: .25, z: 1.6 } });
  assert.ok(front.at('Head').z - back.at('Head').z > .8);
});

test('a dropped rifle lands flat', () => {
  const s = stand(), gun = new THREE.Object3D(); gun.position.set(-.1, 1.35, .3); s.group.add(gun);
  const f = createFall(s.group, s.body, { push: { x: 0, y: .2, z: -1.2 } }); f.drop(gun);
  for (let t = 0; t < 4; t += 1 / 60) f.update(1 / 60);
  s.group.updateMatrixWorld(true); const p = new THREE.Vector3().setFromMatrixPosition(gun.matrixWorld);
  assert.ok(p.y > 0 && p.y < .12, `${p.y}`);
  assert.ok(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(gun.getWorldQuaternion(new THREE.Quaternion())).y) < .1);
});

test('a rifle dropped beside a block stays out of it', () => {
  const s = stand(), gun = new THREE.Object3D(); gun.position.set(-.1, 1.35, .3); s.group.add(gun);
  const wall = .45, keepOut = (p, r) => { if (p.z > wall - r) p.z = wall - r; };
  const f = createFall(s.group, s.body, { push: { x: 0, y: .2, z: 1.2 }, keepOut }); f.drop(gun);
  for (let t = 0; t < 4; t += 1 / 60) f.update(1 / 60);
  s.group.updateMatrixWorld(true); const along = new THREE.Vector3(.65, 0, 0).applyMatrix4(gun.matrixWorld);
  assert.ok(along.z < wall + .05 && new THREE.Vector3().setFromMatrixPosition(gun.matrixWorld).z < wall + .05, `${along.z}`);
});

test('the head spot follows a kneeling soldier at every size and heading', () => {
  for (const scale of [.95, 1.25]) for (const turn of [0, 2]) {
    const { group, body, at } = stand(scale); group.rotation.y = turn;
    const m = createSoldierMotion(group, body); run(m, 1, { ...calm, kneel: true });
    const head = at('Head'), spot = group.localToWorld(boneSpot(group, body, 'Head', .1, new THREE.Vector3()));
    assert.ok(Math.abs(spot.distanceTo(head) - .1 * scale) < 1e-6 && spot.y > head.y);
  }
});
