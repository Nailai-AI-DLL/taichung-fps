import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { animateFlag, buildBreeze } from '../src/breeze.js';
import { buildMap } from '../src/map.js';

test('the flag moves without stretching the horizontal strips or unpinning the seam', () => {
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4,1.6,24,12));
  const pose = animateFlag(flag);
  const {position,normal} = flag.geometry.attributes;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  pose(0);
  const still = position.array.slice();
  for (const seconds of [.5,3,16,1400]) {
    pose(seconds);
    assert.notDeepEqual(position.array,still);
    assert.ok(normal.array.every(Number.isFinite));
    for (let row=0;row<=12;row++) {
      const start = row*25;
      a.fromBufferAttribute(position,start);
      assert.ok(a.distanceTo(b.set(-1.2,1.6*(.5-row/12),0))<1e-6);
      for (let i=1;i<=24;i++) {
        b.fromBufferAttribute(position,start+i);
        assert.ok(Math.abs(a.distanceTo(b)-.1)<1e-6);
        a.copy(b);
      }
    }
  }
  pose(0);
  assert.deepEqual(position.array,still);
  const version = position.version;
  pose(0);
  assert.equal(position.version,version);
});

for (const quality of ['low','medium','high']) {
  test(`wind (${quality}) reuses a bounded particle pool across movement, pause and restart`, () => {
    const map = buildMap(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const wind = buildBreeze(scene,map,quality);
    const leaves = scene.getObjectByName('park/falling-leaves');
    const dust = scene.getObjectByName('park/backlit-dust');
    assert.equal(!!dust,quality!=='low');
    const buffer = leaves.instanceMatrix, matrices = buffer.array;
    camera.position.set(0,1.67,20);
    wind(camera,0);
    const count = leaves.count, initial = matrices.slice(0,count*16);
    assert.ok(count>0);
    const version = buffer.version;
    wind(camera,0);
    assert.equal(buffer.version,version);
    wind(camera,.5);
    assert.notDeepEqual(matrices.slice(0,count*16),initial);
    for (let t=1;t<90;t++) {
      camera.position.z=20-2.3*t;
      wind(camera,t);
      assert.equal(leaves.instanceMatrix,buffer);
      assert.ok(leaves.count<=buffer.count);
      assert.ok(matrices.subarray(0,leaves.count*16).every(Number.isFinite));
      for (let k=0;k<leaves.count;k++) assert.ok(matrices[k*16+13]>0);
      if (dust) assert.equal(dust.material.uniforms.seconds.value,t);
    }
    camera.position.set(500,0,500);
    wind(camera,0);
    assert.equal(leaves.count,0);
    camera.position.set(0,1.67,20);
    wind(camera,0);
    assert.equal(leaves.count,count);
    assert.deepEqual(matrices.slice(0,count*16),initial);
  });
}
