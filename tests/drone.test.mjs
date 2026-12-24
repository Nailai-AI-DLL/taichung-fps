import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildDrone } from '../src/drone.js';

test('the drone fits its hit box, looks along +Z and shares its geometry',()=>{
  const a=buildDrone(), b=buildDrone(), box=new THREE.Box3().setFromObject(a.body);
  assert.equal(a.rotors.length,4);
  for(const axis of ['x','z']) assert.ok(box.max[axis]<=.5 && box.min[axis]>=-.5, axis+' '+box.min[axis]+' '+box.max[axis]);
  assert.ok(box.max.y<=.25 && box.min.y>=-.25);
  assert.equal(a.body.children[0].geometry,b.body.children[0].geometry);
  let triangles=0; a.body.traverse(o=>{ if(o.isMesh) triangles+=o.geometry.index.count/3; });
  assert.ok(triangles<4000,String(triangles));
  assert.ok(a.body.children[0].geometry.attributes.position.array.every(Number.isFinite));
});
