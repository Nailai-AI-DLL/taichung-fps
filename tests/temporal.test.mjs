import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createHistory, jitter, trackActors, maxActors } from '../src/antialias.js';
import { createLighting } from '../src/lighting.js';

test('the same world point reprojects through a moving eye, even with the clock stopped',()=>{
  const history=createHistory();
  const camera=new THREE.PerspectiveCamera(75,16/9,.05,1600);
  const world=new THREE.Vector3(2,1,-12);
  camera.position.set(0,1.6,20);
  camera.updateMatrixWorld();
  const expected=world.clone().project(camera);
  const status=time=>{ const {index,valid}=history.update(camera,time); return {index,valid}; };
  assert.deepEqual(status(13),{index:0,valid:false});
  camera.position.x=.085;
  camera.rotation.set(.01,.03,0);
  camera.updateMatrixWorld();
  const state=history.update(camera,13);
  assert.deepEqual([state.index,state.valid],[1,true]);
  const previous=history.viewToPrevious.clone();
  const eye=world.clone().applyMatrix4(camera.matrixWorldInverse);
  assert.ok(eye.applyMatrix4(previous).distanceTo(expected)<1e-10);
  for(let i=0;i<5;i++) {
    assert.deepEqual(history.update(camera,13),{...state,advanced:false});
    assert.ok(history.viewToPrevious.equals(previous));
  }
  assert.deepEqual(status(13.02),{index:0,valid:true});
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

test('offsets stay within a pixel, average out and repeat while paused',()=>{
  assert.equal(new Set(jitter.map(String)).size,jitter.length);
  for(const axis of [0,1]) {
    assert.ok(jitter.every(o=>Math.abs(o[axis])<=.5));
    assert.ok(Math.abs(jitter.reduce((n,o)=>n+o[axis],0)/jitter.length)<.09);
  }
  const history=createHistory(), camera=new THREE.PerspectiveCamera();
  const a=history.update(camera,1).offset, b=history.update(camera,1.02).offset;
  assert.notDeepEqual(a,b);
  assert.deepEqual(history.update(camera,1.02).offset,b);
});

test('characters report their own displacement, but not a spawn or a teleport',()=>{
  const actor=(x,extra)=>({alive:true,group:{position:new THREE.Vector3(x,0,0)},...extra});
  const a=actor(0), drone=actor(4,{drone:true}), dead=actor(9,{alive:false}), tracker=trackActors();
  tracker.update([a,dead,drone]);
  assert.equal(tracker.count,2);
  assert.deepEqual(tracker.shifts[0].toArray(),[0,0,0]);
  assert.deepEqual([tracker.centres[0].y,tracker.centres[1].y],[1,0]);
  a.group.position.x=.05;
  tracker.update([drone,a]);
  assert.ok(Math.abs(tracker.shifts[1].x-.05)<1e-12,'the order of the list may change');
  a.group.position.x=30;
  tracker.update([a]);
  assert.equal(tracker.shifts[0].x,0);
  tracker.update(Array.from({length:maxActors+5},(_,i)=>actor(i)));
  assert.equal(tracker.count,maxActors);
});

test('a gradual zoom keeps its history',()=>{
  const history=createHistory(), camera=new THREE.PerspectiveCamera(75);
  history.update(camera,1);
  camera.fov=76.1; camera.updateProjectionMatrix();
  assert.equal(history.update(camera,1.02).valid,true);
});

test('accumulation alternates two images, restores the lens and caps storage on resize',()=>{
  for(const quality of ['medium','high']) {
    const size=new THREE.Vector2(1920,1080);
    const camera=new THREE.PerspectiveCamera(), lens=camera.projectionMatrix.clone();
    const time={value:1}, view={sky:{material:{uniforms:{cloudTime:time}}},sunOffset:new THREE.Vector3(0,1,0)};
    let settled, target, direct;
    const renderer={
      capabilities:{isWebGL2:true},extensions:{has:()=>true},
      getDrawingBufferSize:v=>v.copy(size),
      setRenderTarget(t) { this.current=t; },
      render(mesh) {
        const u=mesh.material.uniforms;
        if(u.historyWeight) { settled=u; target=this.current; direct=!this.current; }
      }
    };
    const lighting=createLighting(renderer,{quality},view);
    function draw(t,previous) {
      time.value=t;
      lighting.begin(camera);
      if(size.x===1920) assert.ok(!camera.projectionMatrix.equals(lens),'the scene is drawn with an offset');
      lighting.finish(camera);
      assert.ok(camera.projectionMatrix.equals(lens),'the offset must not leak into aiming or culling');
      assert.equal(settled.history.value,previous?.texture??null);
      assert.equal(settled.historyWeight.value>0,!!previous);
      return target;
    }
    const a=draw(1), b=draw(1.02,a);
    assert.notEqual(a,b);
    assert.equal(b.depthBuffer,false);
    assert.equal(draw(1.02,a),b,'a paused redraw overwrites the same image');
    assert.equal(draw(1.04,b),a);
    lighting.reset();
    draw(1.05);
    size.set(1600,900);
    draw(1.06);
    assert.deepEqual([b.width,b.height],[1600,900]);
    size.set(3840,2160);
    draw(1.08);
    assert.ok(direct);
    assert.deepEqual([b.width,b.height],[1,1]);
    size.set(1920,1080);
    draw(1.12);
    draw(1.14,target);
    let disposed=0;
    for(const t of [a,b]) t.addEventListener('dispose',()=>disposed++);
    lighting.dispose();
    assert.equal(disposed,2);
  }
});

test('a reduced scene still accumulates into a full-size image, and only with storage for it',()=>{
  const size=new THREE.Vector2(2000,1000), camera=new THREE.PerspectiveCamera();
  const view={sky:{material:{uniforms:{cloudTime:{value:1}}}},sunOffset:new THREE.Vector3(0,1,0)};
  const seen=[];
  let settled;
  const renderer={capabilities:{isWebGL2:true},extensions:{has:()=>true},getDrawingBufferSize:v=>v.copy(size),
    setRenderTarget(t) { this.current=t; seen.push(t); },
    render(mesh) { const u=mesh.material.uniforms; if(u.historyWeight) settled={target:this.current,u}; }};
  const lighting=createLighting(renderer,{quality:'high',scale:.7},view);
  const draw=()=>{ seen.length=0; lighting.begin(camera); lighting.finish(camera); return seen[0]; };
  let scene=draw();
  assert.deepEqual([scene.width,scene.height,settled.target.width,settled.target.height],[1400,700,2000,1000]);
  assert.deepEqual(settled.u.pixel.value.toArray(),[1/1400,1/700]);
  assert.deepEqual(settled.u.outPixel.value.toArray(),[1/2000,1/1000]);
  assert.deepEqual(settled.u.offset.value.toArray(),jitter[0]);
  // Without accumulation nothing would restore the missing pixels.
  size.set(3840,2160);
  scene=draw();
  assert.deepEqual([scene.width,scene.height],[3840,2160]);
  assert.deepEqual(settled.u.offset.value.toArray(),[0,0]);
  lighting.dispose();
});
