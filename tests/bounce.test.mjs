import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { bakeGroundLight, lightSpan } from '../src/irradiance.js';
import { bakeBounce, receiveBounce } from '../src/bounce.js';

function bake(t,map,lamps=[]) {
  const floor=bakeGroundLight(map,[],lamps,'high');
  const turf={at:(x,z)=>({wear:x>0?1:0,cover:x>0?0:1,light:.5,wet:z>0?.7:.35})};
  const texture=bakeBounce(map,turf,floor);
  t.after(()=>{texture.dispose(); floor.dispose();});
  const {data,width,height}=texture.image;
  assert.equal(height,width*2);
  assert.ok(texture.generateMipmaps);
  assert.equal(texture.colorSpace,THREE.NoColorSpace);
  return (x,z,upper=false)=>{
    const px=Math.floor(width*(x/lightSpan+.5));
    const py=Math.floor(width*(z/lightSpan+.5))+(upper?width:0);
    const i=4*(py*width+px);
    return Array.from(data.subarray(i,i+4));
  };
}

test('resampling the ground light keeps an isolated lamp centred', t=>{
  const sample=bake(t,{blocks:[],trees:[],buildings:[],props:[]},[[0,0]]);
  for (const x of [.4,1.2,2.1,3.1]) {
    const rgb=sample(x,.4);
    assert.ok(rgb[3]>0);
    assert.deepEqual(sample(-x,-.4),rgb);
    assert.deepEqual(sample(.4,-x),rgb);
  }
});

test('soil bounce tracks green cover, wetness and the actual lamp positions', t=>{
  const sample=bake(t,{blocks:[{green:true,x0:-24,x1:24,z0:-24,z1:24}],
    trees:[],buildings:[],props:[]},[[14,-14]]);
  const grass=sample(-8,-8), mud=sample(8,-8), wet=sample(-8,8), lit=sample(16,-14);
  assert.ok(grass[1]>grass[0] && mud[0]>mud[1]);
  assert.ok(wet.slice(0,3).every((v,i)=>v<grass[i]));
  assert.ok(lit[3]>0 && mud[3]===0 && lit[0]>mud[0]);
  assert.deepEqual(sample(-8,-8,true),[0,0,0,0]);
});

test('upper bounce tile resolves small props and encodes roof height without wrapping',t=>{
  const sample=bake(t,{blocks:[],trees:[{x:18,z:0,s:1}],
    buildings:[{x:30,z:-26,w:16,d:14,h:64,style:'gov'}],
    props:[{x:0,z:0,w:.32,d:.32,color:0xff0000,h:1},
           {x:207.9,z:16,w:4,d:3,color:0x0088ee,h:2}]});
  const stone=sample(30,-26,true), west=sample(22,-26,true);
  assert.equal(stone[3],128);
  assert.ok(west[0]>stone[0]);
  const canopy=sample(18,0,true);
  assert.ok(canopy[1]>canopy[0] && canopy[3]===0);
  for (const x of [-.05,.05]) {
    const corner=sample(x,.05,true);
    assert.ok(corner[0]>0 && corner[0]<100 && corner[1]===0);
  }
  assert.ok(sample(207.8,16,true)[2]>0);
  assert.deepEqual(sample(-207.8,16,true),[0,0,0,0]);
});

test('bounce composes with standard materials and skips an absent atlas',()=>{
  const mat=new THREE.MeshStandardMaterial();
  mat.customProgramCacheKey=()=>'stone';
  mat.onBeforeCompile=shader=>{shader.uniforms.stone={value:1};};
  const compile=mat.onBeforeCompile;
  receiveBounce(mat,null);
  assert.equal(mat.onBeforeCompile,compile);
  const binding={value:null};
  receiveBounce(mat,binding,true);
  assert.notEqual(mat.customProgramCacheKey(),'stone');
  const shader={...THREE.ShaderLib.standard,uniforms:{}};
  mat.onBeforeCompile(shader);
  assert.equal(shader.uniforms.stone.value,1);
  assert.equal(shader.uniforms.bounceLight,binding);
  assert.equal(shader.fragmentShader.split('#include <opaque_fragment>').length,2);
  mat.dispose();
});
