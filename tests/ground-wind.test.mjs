import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildMap } from '../src/map.js';
import { buildLitter } from '../src/litter.js';
import { meadow } from '../src/meadow.js';

function patch(wet, wear, quality='high') {
  const map=buildMap(), scene=new THREE.Scene();
  const field={turf:{at:()=>({wet,wear,cover:.61,light:.5})}};
  const update=buildLitter(scene,map,field,quality);
  const camera={position:new THREE.Vector3(0,1.65,20)};
  update(camera,0);
  const [leaves,contacts]=scene.children;
  return {map,scene,field,update,camera,leaves,contacts};
}

test('each leaf hinges at its own stalk with a matching contact, but grit and wet leaves stay fixed', () => {
  for (const [wet,wear] of [[.4,0],[.64,0],[.4,1]]) {
    const {leaves,contacts}=patch(wet,wear);
    const {geometry:g}=leaves;
    const {hinge,position,surface}=g.attributes;
    const end=g.index.array.subarray(0,g.drawRange.count).reduce((max,i)=>Math.max(max,i),0);
    let count=0, loose=0, solid=0;
    for (let i=0;i<=end;i++) {
      const x=hinge.getX(i), z=hinge.getY(i), dx=hinge.getZ(i), dz=hinge.getW(i);
      if (i===0 || x!==hinge.getX(i-1) || z!==hinge.getY(i-1)) count++;
      const k=16*(count-1), matrix=contacts.instanceMatrix.array;
      assert.equal(matrix[k+12],x);
      assert.equal(matrix[k+14],z);
      const freedom=surface.getZ(i);
      assert.ok(Math.abs(matrix[k+5]-(1+freedom))<1e-6);
      if (dx===0 && dz===0) {
        assert.equal(freedom,0);
        solid++;
      } else {
        // Raising the tip cannot drive the opposite end under the soil.
        const along=(position.getX(i)-x+dx)*dx+(position.getZ(i)-z+dz)*dz;
        assert.ok(along>=-1e-6);
        if (wet===.64 || wear===1) assert.equal(freedom,0);
        if (freedom>.5) loose++;
      }
    }
    assert.equal(count,contacts.count);
    assert.ok(solid>0 && solid<end);
    assert.equal(loose>0,wet===.4 && wear===0);
  }
});

test('leaves, contacts and meadow share simulation time without re-uploading at rest', () => {
  const {map,field,scene,update,camera,leaves,contacts}=patch(.41,.18,'medium');
  const grass=meadow(scene,map,field,'medium');
  grass(camera,0);
  function uniforms(mesh,kind) {
    const shader={...THREE.ShaderLib[kind],uniforms:{}};
    mesh.material.onBeforeCompile(shader);
    return shader.uniforms;
  }
  const leaf=uniforms(leaves,'lambert'), contact=uniforms(contacts,'basic');
  const blades=uniforms(scene.children[2],'lambert');
  assert.equal(leaf.leafTime,contact.leafTime);
  const {hinge}=leaves.geometry.attributes;
  const start=hinge.array.slice(), versions=[hinge.version,contacts.instanceMatrix.version];
  for (const seconds of [.1,.1,17.5,0]) {
    update(camera,seconds);
    grass(camera,seconds);
    assert.equal(leaf.leafTime.value,seconds);
    assert.equal(blades.grassTime.value,seconds);
    assert.deepEqual([hinge.version,contacts.instanceMatrix.version],versions);
  }
  camera.position.z=-165;
  update(camera,9);
  camera.position.z=20;
  update(camera,0);
  assert.deepEqual(hinge.array,start);
  assert.equal(patch(.41,.18,'low').leaves.geometry.attributes.hinge,undefined);
});
