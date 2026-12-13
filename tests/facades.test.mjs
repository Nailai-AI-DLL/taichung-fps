import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { buildCity } from '../src/city.js';

// Only the office interiors need a canvas. The surface channels are packed
// directly on the CPU and the browser suite exercises their actual shaders.
function civicBlock(t, quality) {
  const ctx = {
    save() {}, restore() {}, scale() {}, translate() {}, fillRect() {},
    createLinearGradient:()=>({addColorStop() {}})
  };
  const original = globalThis.document;
  globalThis.document = {createElement:()=>({getContext:()=>ctx})};
  t.after(()=>{
    if (original) globalThis.document=original;
    else delete globalThis.document;
  });
  const scene = new THREE.Scene();
  const map = {
    buildings:[{style:'gov',x:-34,y:0,z:-74,w:34,h:62,d:30}],
    labels:[], decos:[], playerStart:{x:0,z:20}
  };
  const wetSky = {value:null}, probeReady = {value:false};
  buildCity(scene,map,{quality,wetSky,probeReady});
  const city = scene.children[0];
  const stone = city.children.find(c=>c.material.isMeshStandardMaterial).material.map;
  const glass = city.children.find(c=>c.material.isShaderMaterial).material;
  return {stone,glass,wetSky,probeReady};
}

for(const quality of ['low','medium','high']) {
  test(`city (${quality}) shares stone and glass weathering and follows probe availability`, t=>{
    const {stone,glass,wetSky,probeReady} = civicBlock(t,quality);
    assert.equal(stone,glass.uniforms.stone.value);
    assert.equal(stone.colorSpace,THREE.NoColorSpace);
    assert.ok(stone.generateMipmaps);
    assert.equal(stone.wrapS,THREE.RepeatWrapping);
    assert.equal(stone.wrapT,THREE.RepeatWrapping);
    if (quality==='low') {
      assert.equal(glass.uniforms.wetSky,undefined);
      assert.equal(glass.defines.CITY_PROBE,undefined);
    } else {
      assert.equal(glass.uniforms.wetSky,wetSky);
      assert.equal(glass.uniforms.probeReady,probeReady);
      assert.equal(glass.defines.CITY_PROBE,1);
    }
    const {width:n,height,data} = stone.image;
    assert.equal(n,quality==='low'?256:512);
    assert.equal(height,n);
    let across=0, along=0, slopeU=0, slopeV=0;
    for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const i=4*(y*n+x);
      across+=Math.abs(data[i+1]-data[4*(y*n+(x+1)%n)+1]);
      along+=Math.abs(data[i+1]-data[4*(((y+1)%n)*n+x)+1]);
      slopeU+=data[i+2]-128;
      slopeV+=data[i+3]-128;
    }
    // Strong vertical correlation in runoff. No aggregate tilt of the fins.
    assert.ok(along>0 && across>4*along);
    assert.ok(Math.abs(slopeU)<n*n && Math.abs(slopeV)<n*n);
  });
}
