import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildLitter } from '../src/litter.js';

for (const quality of ['low', 'medium', 'high']) {
  test(`park litter (${quality}) reuses buffers, stays within budget and returns unchanged`, () => {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), map = buildMap();
    const {x, z} = map.playerStart;
    let samples = 0;
    const update = buildLitter(scene, map, { at() { samples++; return .45; } }, quality);
    function visit(px, pz) {
      camera.position.set(px, 1.65, pz);
      update(camera, 1);
      const meshes = scene.children.filter(m => m.isMesh && m.visible);
      assert.ok(meshes.length < 3);
      let triangles = 0;
      for (const mesh of meshes) {
        const g = mesh.geometry;
        const count = Math.min(g.drawRange.count, g.index.count);
        const index = g.index.array.subarray(g.drawRange.start, g.drawRange.start + count);
        assert.ok(index.every(i => i < g.attributes.position.count));
        assert.ok(g.attributes.position.array.every(Number.isFinite));
        triangles += count / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
      }
      assert.ok(triangles < 20000);
      return meshes;
    }
    const first = visit(x,z);
    assert.ok(first.length);
    const ground = first.find(m => !m.isInstancedMesh).geometry;
    const snapshot = () => {
      const indices = ground.index.array.subarray(0, ground.drawRange.count);
      const lastVertex = indices.reduce((max, i) => Math.max(max, i), 0);
      return ground.attributes.position.array.slice(0, 3*(lastVertex+1));
    };
    const initial = snapshot(), sampled = samples;
    update(camera, 10);
    assert.equal(samples, sampled, 'standing still should not resample the lawn');
    const pond = map.decos.find(d => d.type==='pond');
    assert.equal(visit(pond.x, pond.z).length, 0);
    const restored = visit(x,z);
    assert.equal(restored.length, first.length);
    restored.forEach((m,i) => assert.equal(m.geometry, first[i].geometry));
    assert.deepEqual(snapshot(), initial);
  });
}

test('the local wetness atlas takes precedence over base noise in standing water', () => {
  const scene = new THREE.Scene(), map = buildMap(), {x,z} = map.playerStart;
  const field = { at: () => .4, turf: { at: () => ({wet:.65}) } };
  const update = buildLitter(scene, map, field, 'medium');
  update({position:new THREE.Vector3(x,1.65,z)}, 0);
  assert.ok(!scene.children.some(m => m.visible));
});

test('damp ground mats leaves down and catches grit without lifting buried stones', () => {
  const map=buildMap();
  function sample(wet) {
    const scene=new THREE.Scene();
    const turf={at:()=>({wet,wear:.22,cover:.4,light:.5})};
    const update=buildLitter(scene,map,{turf},'high');
    update({position:map.playerStart});
    const contacts=scene.children.find(mesh=>mesh.isInstancedMesh);
    const {geometry}=scene.children.find(mesh=>!mesh.isInstancedMesh);
    const {position,surface}=geometry.attributes;
    const indices=geometry.index.array.subarray(0,geometry.drawRange.count);
    const last=indices.reduce((max,i)=>Math.max(max,i),0);
    assert.ok(last<surface.count && geometry.drawRange.count<=geometry.index.count);
    assert.ok(contacts.count<=contacts.instanceMatrix.count);
    assert.ok(indices.length/3+2*contacts.count<20000);
    let curl=0, buried=0, skirt=0, chips=0;
    for (let i=0;i<=last;i++) {
      const h=position.getY(i), lift=surface.getX(i);
      assert.equal(surface.getY(i)>.5,wet>.5);
      if (h<.06) {
        buried++;
        skirt++;
      }
      if (skirt && (h>=.06 || i===last)) {
        // Coarse gravel has a hexagonal skirt, fine chips a triangle.
        assert.ok(skirt===6 || skirt===3);
        if (skirt===3) chips++;
        skirt=0;
      }
      if (h<=.065) assert.equal(lift,0);
      curl=Math.max(curl,lift);
    }
    return {curl,buried,chips};
  }
  const dry=sample(.41), damp=sample(.62);
  assert.ok(damp.curl>0 && damp.curl<dry.curl);
  assert.ok(dry.buried>0 && damp.buried>dry.buried);
  assert.equal(dry.chips,0);
  assert.ok(damp.chips>0);
});
