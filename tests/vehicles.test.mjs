import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { vehicle, vehicleMaterials } from '../src/vehicles.js';
import { carGrid } from '../src/car-body.js';

const qualities = ['low','medium','high'];
const {props} = buildMap();

for (const [type,style] of [['car','hatch'],['car','sedan'],['bus']]) {
  test(`${type} ${style ?? ''} detail increases without changing the three batches or map footprint`, () => {
    const {w,d,h} = props.find(p=>p.type===type);
    const length = Math.max(w,d), width = Math.min(w,d);
    let previous = 0;
    for (const quality of qualities) {
      const parts = vehicle(type==='bus',quality,{style});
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
  const {burnt,...intact} = vehicleMaterials(), materials = Object.values(intact);
  assert.ok(burnt.customProgramCacheKey());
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

test('burnt vehicles lose their windows, stay inside the footprint and stand on the ground',()=>{
  for(const [bus,style,l,w,h] of [[false,'hatch',4.4,1.9,1.45],[false,'sedan',4.4,1.9,1.45],[true,'bus',11,2.6,3.1]]) {
    const parts=vehicle(bus,'high',{style,burnt:true}), box=new THREE.Box3();
    assert.equal(parts.length,2);
    for(const geo of parts) { geo.computeBoundingBox(); box.union(geo.boundingBox); assert.ok(geo.attributes.position.array.every(Number.isFinite)); }
    assert.ok(Math.max(-box.min.x,box.max.x)<l/2+.06 && Math.max(-box.min.z,box.max.z)<w/2+.06 && box.max.y<h+.02 && box.max.y>h*.8);
    assert.ok(box.min.y>=0 && box.min.y<.03);
  }
});
test('the surface of a car has no folds or holes between its parts',()=>{
  for(const style of ['hatch','sedan']) for(const detail of [0,1,2]) {
    const {points}=carGrid(style,detail);
    for(let i=1;i<points.length;i++) for(let j=0;j<points[i].length;j++) {
      assert.ok(points[i][j][0]>=points[i-1][j][0]-1e-6,`${style} ${detail} station ${i} row ${j}`);
      if(j) assert.ok(points[i][j][1]>=points[i][j-1][1]-.012,`${style} ${detail} height ${i} ${j}`);
    }
  }
});
