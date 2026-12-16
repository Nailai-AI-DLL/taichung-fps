import test from 'node:test';
import assert from 'node:assert/strict';
import {ShaderLib} from '../vendor/three.module.min.js';
import {finishForeground} from '../src/foreground-light.js';

test('foreground shares the live capture and canopy without replacing existing surface uniforms',()=>{
  const light={wetSky:{value:null},probeReady:{value:false},
    canopy:{uniforms:{canopyMask:{value:null},parkRect:{value:null},castSlope:{value:null}}}};
  const shader={...ShaderLib.standard,uniforms:{existing:1}};
  finishForeground(shader,light);
  assert.equal(shader.uniforms.existing,1);
  assert.equal(shader.uniforms.canopyMask,light.canopy.uniforms.canopyMask);
  light.probeReady.value=true;
  assert.equal(shader.uniforms.probeReady.value,true);
  assert.ok(shader.fragmentShader.includes('lightAtHand=parkSun'));
  assert.ok(shader.fragmentShader.indexOf('float variance=')>shader.fragmentShader.indexOf('#include <normal_fragment_maps>'));
  assert.ok(shader.fragmentShader.includes('#include <opaque_fragment>'));
});

test('classic and canopy-free views do not sample a missing mask',()=>{
  const shader={...ShaderLib.standard,uniforms:{}};
  finishForeground(shader,null);
  assert.equal(shader.fragmentShader,ShaderLib.standard.fragmentShader);
  finishForeground(shader,{wetSky:{value:null},probeReady:{value:false}});
  assert.doesNotMatch(shader.fragmentShader,/canopyMask|parkSun/);
});
