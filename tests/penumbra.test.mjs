import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { bakeGroundLight, lightSpan, softenGroundSun } from '../src/irradiance.js';

test('open corners receive more skylight than the middle of a long wall', t=>{
  for (const quality of ['low','medium','high']) {
    const wall={x:0,z:0,w:16,d:10,h:40};
    const field=bakeGroundLight({buildings:[wall],props:[],trees:[]},[],[],quality);
    t.after(()=>field.dispose());
    const {data,width}=field.image;
    const at=(x,z)=>{
      const cell=v=>Math.floor((v/lightSpan+.5)*width);
      return data[2*(cell(x)+width*cell(z))];
    };
    // At this distance the broad skirt is visible without the base strip.
    const z=wall.d/2+2;
    const centre=at(0,z), end=at(wall.w/2,z);
    assert.ok(centre>at(6.5,z) && at(6.5,z)>end && end>0);
    assert.equal(end,at(-wall.w/2,-z));
    assert.ok(at(0,wall.d/2)>centre && centre>at(0,z+2));
    assert.equal(at(0,z+10),0);
  }
});

test('low bag walls keep a dark contact strip and a shorter skirt than tall objects', t=>{
  function field(h) {
    const props=[{x:0,z:0,w:4,d:.9,h}];
    const texture=bakeGroundLight({buildings:[],trees:[],props},[],[],'high');
    t.after(()=>texture.dispose());
    const {data,width}=texture.image;
    return z=>data[2*(width/2+width*Math.floor((z/lightSpan+.5)*width))];
  }
  const bags=field(1), container=field(2.6);
  assert.ok(bags(.5)>bags(1.1) && bags(1.1)>bags(1.5) && bags(1.5)>0);
  assert.ok(container(1.5)>bags(1.5));
  assert.equal(bags(2.5),0);
  assert.ok(container(2.5)>0);
});

test('grass and wet ground share the directional shadow filter without extra textures', ()=>{
  for (const quality of ['low','medium','high']) {
    for (const model of [THREE.ShaderLib.lambert,THREE.ShaderLib.standard]) {
      const shader={fragmentShader:model.fragmentShader,uniforms:{}};
      softenGroundSun(shader,quality);
      assert.deepEqual(shader.uniforms,{});
      assert.equal(shader.fragmentShader===model.fragmentShader,quality==='low');
      assert.equal(shader.fragmentShader.split('#include <shadowmap_pars_fragment>').length,2);
    }
  }
});
