import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import {createFarShadow,farBounds,patchFarShadow} from '../src/far-shadow.js';
import {duskSun} from '../src/daylight.js';

test('the light loop of the vendored engine can still be patched',()=>{
  const {lights_fragment_begin,shadowmap_pars_fragment}=THREE.ShaderChunk;
  const chunks={lights_fragment_begin,shadowmap_pars_fragment};
  patchFarShadow(chunks);
  const s=chunks.lights_fragment_begin;
  assert.equal(s.split('farSun(').length,2);
  assert.equal((s.match(/#if/g)||[]).length,(s.match(/#endif/g)||[]).length);
  assert.ok(s.indexOf('farSun(')<s.indexOf('RE_Direct( directLight',s.indexOf('farSun(')));
  assert.throws(()=>patchFarShadow({lights_fragment_begin:'',shadowmap_pars_fragment:''}));
});
test('the far map covers the whole district and is drawn once',()=>{
  const scene=new THREE.Scene(), offset=new THREE.Vector3().copy(duskSun), {light}=createFarShadow(scene,offset,2048);
  const c=light.shadow.camera; c.updateProjectionMatrix(); c.position.copy(light.position); c.lookAt(0,0,0); c.updateMatrixWorld();
  const p=new THREE.Vector3();
  for(const x of [-200,200]) for(const y of [0,120]) for(const z of [-200,200]) {
    p.set(x,y,z).project(c);
    assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1,`${x} ${y} ${z}`);
  }
  assert.equal(light.shadow.autoUpdate,false);
  assert.equal(light.color.getHex(),0);
  const [l,r,b,t]=farBounds(offset,200,0);
  assert.ok(r-l<620 && t-b<620);
});

// City Hall stands 112 m sunward of the theatre lawn. A near map that starts 10 m from the light dropped it,
// and the shade on the theatre changed as the player walked.
test('the moving shadow map keeps casters far towards the sun', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/world.js', import.meta.url), 'utf8');
  const near = Number(source.match(/shadow\.camera\.near = classic \? 10 : (-?\d+)/)?.[1]);
  assert.ok(near <= -100, String(near));
});
