import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createArms } from '../src/arms.js';

for (const quality of ['low','medium','high']) {
  test(`garment (${quality}) keeps a covered wrist under flexion without extra material passes`, () => {
    const {mesh,sides}=createArms(quality);
    const {geometry,material,skeleton}=mesh;
    assert.equal(geometry.groups.length,3);
    assert.ok(geometry.index.count/3 < (quality==='low' ? 24000 : 60000));
    for (const surface of material.slice(0,2)) {
      for (const texture of [surface.map,surface.normalMap]) {
        assert.ok(texture.generateMipmaps);
        assert.equal(texture.minFilter,THREE.LinearMipmapLinearFilter);
        assert.equal(texture.wrapS,THREE.RepeatWrapping);
        assert.equal(texture.wrapT,THREE.RepeatWrapping);
      }
    }
    // Separate the bind-space limbs. Probe just below the knuckle pads,
    // where the wrist bridge used to poke through the creased leather.
    const ray=new THREE.Raycaster();
    for (const {fore,sign,hand} of Object.values(sides)) {
      skeleton.bones[fore].position.x=sign*.10;
      skeleton.bones[hand].rotation.x=sign*.57;
    }
    mesh.updateMatrixWorld(true);
    for (const {hand,sign} of Object.values(sides)) {
      const frame=skeleton.bones[hand].matrixWorld;
      for (const y of [.026,.037]) {
        ray.ray.origin.set(-sign*.003,y,-.07).applyMatrix4(frame);
        ray.ray.direction.set(0,0,1).transformDirection(frame);
        const [first]=ray.intersectObject(mesh,false);
        assert.ok(first && first.distance<.05);
        assert.equal(first.face.materialIndex,1,'expected leather at the back of the hand');
      }
    }
  });
}
