import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildStreets, parkLanterns } from '../src/streets.js';

function checkHalos(mesh) {
  assert.ok(mesh.isInstancedMesh);
  assert.equal(mesh.geometry.attributes.directed.count,mesh.count);
  const {material}=mesh;
  assert.ok(material.transparent && material.depthTest && !material.depthWrite);
  assert.equal(material.blending,THREE.CustomBlending);
  assert.equal(material.blendSrcAlpha,THREE.ZeroFactor);
  assert.equal(material.blendDstAlpha,THREE.OneFactor);
}

test('one park glow batch follows the lantern glass and ground light centres',()=>{
  const scene=new THREE.Scene();
  const centres=parkLanterns(scene);
  const glass=scene.getObjectByName('park/lantern-glass');
  const halos=scene.getObjectByName('park/lantern-glows');
  checkHalos(halos);
  assert.equal(scene.children.filter(o=>o.material.transparent).length,1);
  assert.equal(halos.count,centres.length);
  assert.equal(glass.count,centres.length);
  const lens=new THREE.Matrix4(), billboard=new THREE.Matrix4();
  for (const [i,[x,z]] of centres.entries()) {
    glass.getMatrixAt(i,lens);
    halos.getMatrixAt(i,billboard);
    assert.deepEqual(billboard.elements.slice(12),lens.elements.slice(12));
    assert.ok(Math.hypot(x-lens.elements[12],z-lens.elements[14])<.00001);
    assert.equal(halos.geometry.attributes.directed.getX(i),0);
  }
  const {uv,color}=glass.geometry.attributes;
  let middle=0, rim=0;
  for(let i=0;i<uv.count;i++) {
    if(uv.getY(i)===.5) middle=Math.max(middle,color.getY(i));
    if(uv.getY(i)===0) rim=Math.max(rim,color.getY(i));
  }
  assert.ok(middle>1 && rim>0 && rim<middle/2);
});

test('street lighting shares pole positions across presets and directs only signal glows',t=>{
  // Only the sign plates need a canvas. The lamp colours are vertex data.
  const ctx={save(){},restore(){},translate(){},fillRect(){},strokeRect(){},fillText(){},
    createLinearGradient:()=>({addColorStop(){}})};
  globalThis.document={createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{delete globalThis.document;});
  const map=buildMap();
  const low=new THREE.Scene();
  const centres=buildStreets(low,map,{quality:'low'});
  assert.equal(low.getObjectByName('streets/glows'),undefined);
  for(const quality of ['medium','high']) {
    const scene=new THREE.Scene();
    assert.deepEqual(buildStreets(scene,map,{quality}),centres);
    const halos=scene.getObjectByName('streets/glows');
    const active=scene.getObjectByName('streets/signals').count/3;
    checkHalos(halos);
    assert.equal(halos.count,active+centres.length);
    const {directed}=halos.geometry.attributes;
    for(let i=0;i<halos.count;i++) assert.equal(directed.getX(i),i<active ? 1 : 0);
    const m=new THREE.Matrix4();
    for(const [i,[x,z]] of centres.entries()) {
      halos.getMatrixAt(active+i,m);
      assert.ok(Math.hypot(x-m.elements[12],z-m.elements[14])<.00001);
    }
  }
});
