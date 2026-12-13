import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createHistory } from '../src/antialias.js';
import { createLighting } from '../src/lighting.js';

test('the same world point reprojects through a moving eye, even with the clock stopped',()=>{
  const history=createHistory();
  const camera=new THREE.PerspectiveCamera(75,16/9,.05,1600);
  const world=new THREE.Vector3(2,1,-12);
  camera.position.set(0,1.6,20);
  camera.updateMatrixWorld();
  const expected=world.clone().project(camera);
  assert.deepEqual(history.update(camera,13),{index:0,valid:false});
  camera.position.x=.085;
  camera.rotation.set(.01,.03,0);
  camera.updateMatrixWorld();
  const state=history.update(camera,13);
  assert.deepEqual(state,{index:1,valid:true});
  const previous=history.viewToPrevious.clone();
  const eye=world.clone().applyMatrix4(camera.matrixWorldInverse);
  assert.ok(eye.applyMatrix4(previous).distanceTo(expected)<1e-10);
  for(let i=0;i<5;i++) {
    assert.deepEqual(history.update(camera,13),state);
    assert.ok(history.viewToPrevious.equals(previous));
  }
  assert.deepEqual(history.update(camera,13.02),{index:0,valid:true});
});

test('history rejects cuts, clock jumps, restarts and lens changes',()=>{
  const history=createHistory(), camera=new THREE.PerspectiveCamera();
  const update=time=>{
    camera.updateMatrixWorld();
    return history.update(camera,time).valid;
  };
  assert.equal(update(1),false);
  assert.equal(update(1.01),true);
  camera.rotateY(.7);
  assert.equal(update(1.02),false);
  assert.equal(update(1.02),false);
  assert.equal(update(1.03),true);
  camera.position.x+=2;
  assert.equal(update(1.04),false);
  assert.equal(update(1.05),true);
  camera.fov=47;
  camera.updateProjectionMatrix();
  assert.equal(update(1.06),false);
  assert.equal(update(1.07),true);
  assert.equal(update(.5),false);
  assert.equal(update(1),false);
  history.reset();
  assert.equal(update(1.01),false);
});

test('temporal resolve alternates raw grades without feedback and caps storage on resize',()=>{
  for(const quality of ['medium','high']) {
    const size=new THREE.Vector2(1920,1080);
    const camera=new THREE.PerspectiveCamera();
    const time={value:1}, view={sky:{material:{uniforms:{cloudTime:time}}},sunOffset:new THREE.Vector3(0,1,0)};
    let graded, resolve;
    const renderer={
      capabilities:{isWebGL2:true},extensions:{has:()=>true},
      getContext:()=>({getInternalformatParameter:()=>[4]}),
      getDrawingBufferSize:v=>v.copy(size),
      setRenderTarget(target) { this.current=target; },
      render(mesh) {
        const u=mesh.material.uniforms;
        if(u.meter && !u.response) graded=this.current;
        if(!this.current) resolve=u;
      }
    };
    const lighting=createLighting(renderer,{quality},view);
    function draw(t,previous) {
      time.value=t;
      lighting.begin();
      lighting.finish(camera);
      assert.equal(resolve.graded.value,graded.texture);
      assert.equal(resolve.history.value,previous?.texture??null);
      assert.equal(resolve.historyWeight.value>0,!!previous);
      return graded;
    }
    const a=draw(1), b=draw(1.02,a);
    assert.notEqual(a,b);
    assert.equal(b.texture.type,THREE.UnsignedByteType);
    assert.equal(b.depthBuffer,false);
    assert.equal(draw(1.02,a),b);
    assert.equal(draw(1.04,b),a);
    lighting.reset();
    draw(1.05);
    size.set(1600,900);
    draw(1.06);
    assert.deepEqual([b.width,b.height],[1600,900]);
    size.set(3840,2160);
    draw(1.08);
    draw(1.10);
    assert.deepEqual([b.width,b.height],[1,1]);
    size.set(1920,1080);
    draw(1.12);
    draw(1.14,a);
    let disposed=0;
    for(const target of [a,b]) target.addEventListener('dispose',()=>disposed++);
    lighting.dispose();
    assert.equal(disposed,2);
  }
});
