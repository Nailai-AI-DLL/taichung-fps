import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { vehicle, vehicleMaterials } from '../src/vehicles.js';

const qualities = ['low','medium','high'];
const {props} = buildMap();

for (const type of ['car','bus']) {
  test(type+' detail increases without changing the three batches or map footprint', () => {
    const {w,d,h} = props.find(p=>p.type===type);
    const length = Math.max(w,d), width = Math.min(w,d);
    let previous = 0;
    for (const quality of qualities) {
      const parts = vehicle(type==='bus',quality);
      assert.equal(parts.length,3);
      const box = new THREE.Box3();
      let triangles = 0;
      for (const geo of parts) {
        const {position,normal,color,uv,fleet} = geo.attributes;
        assert.ok(position.count>0 && geo.index.count>0);
        for (const attribute of [position,normal,color,uv,fleet]) {
          assert.equal(attribute.count,position.count);
          assert.ok(attribute.array.every(Number.isFinite));
        }
        assert.ok(fleet.array.every(value=>value===Number(type==='bus')));
        assert.ok(geo.index.array.every(i=>i>=0 && i<position.count));
        assert.equal(geo.index.count%3,0);
        triangles += geo.index.count/3;
        geo.computeBoundingBox();
        box.union(geo.boundingBox);
      }
      // The original map rotates the long axis of the local +X prototype.
      // Allow a small inset for the bumper and door trim, but no overshoot.
      for (const s of [-1,1]) {
        const end = s<0 ? box.min : box.max;
        for (const gap of [length/2-s*end.x,width/2-s*end.z]) {
          assert.ok(gap>=-1e-5 && gap<.02);
        }
      }
      assert.ok(Math.abs(box.min.y)<1e-5 && Math.abs(box.max.y-h)<1e-5);
      assert.ok(triangles>previous);
      previous = triangles;
    }
  });
}

test('paint, trim and windows reuse one texture with independent shaders', () => {
  const materials = Object.values(vehicleMaterials());
  const keys = new Set(), textures = new Set();
  for (const mat of materials) {
    const shader = {...THREE.ShaderLib.standard,uniforms:{}};
    mat.onBeforeCompile(shader);
    assert.match(shader.vertexShader,/attribute float fleet/);
    assert.match(shader.fragmentShader,/texture2D\(finishAtlas/);
    assert.ok(shader.uniforms.finishAtlas.value.isDataTexture);
    textures.add(shader.uniforms.finishAtlas.value);
    keys.add(mat.customProgramCacheKey());
  }
  assert.equal(keys.size,3);
  assert.equal(textures.size,1);
});
