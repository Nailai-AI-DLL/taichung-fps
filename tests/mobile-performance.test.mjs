import test from 'node:test';
import assert from 'node:assert/strict';
import {presets,pixelBudget,resolutionController} from '../src/mobile-performance.js';

test('mobile tiers bound the buffer in either orientation and leave desktop DPR unchanged',()=>{
  for(const p of Object.values(presets)){
    for(const [w,h] of [[844,390],[390,844],[1366,1024]]){
      const ratio=pixelBudget(p,w,h,3);
      assert.ok(ratio<=p.pixelRatio && w*h*ratio*ratio<=p.pixels+1);
      assert.equal(pixelBudget(p,w,h,3,.7),ratio*.7);
    }
  }
  assert.equal(pixelBudget({pixelRatio:2},1920,1080,3),2);
});

test('adaptive rendering bounds reductions and waits for sustained recovery',()=>{
  for(const fps of [30,60]){
    const control=resolutionController(fps);
    function run(ms,n){
      const events=[];
      for(let i=0;i<n;i++){
        const value=control.sample(ms);
        if(value!==undefined) events.push(value);
      }
      return events;
    }
    assert.deepEqual(run(44,200),[.9,.8,.7]);
    assert.deepEqual(run(1000/fps,fps*4),[]);
    control.sample(900);
    assert.deepEqual(run(1000/fps,fps*4),[]);
    assert.deepEqual(run(1000/fps,fps*18),[.8,.9,1]);
  }
});

test('a recovery that fails straight away waits longer before the next attempt',()=>{
  const control=resolutionController(60);
  let scale=1, changes=0;
  // Full size takes 21 ms, the next step down fits the display.
  for(let t=0;t<120000;){
    const ms=scale===1 ? 21 : 1000/60;
    t+=ms;
    const next=control.sample(ms);
    if(next!==undefined) { scale=next; changes++; }
  }
  assert.ok(changes>=3 && changes<=6, `${changes} size changes in two minutes`);
});

test('desktop restores full size when fewer pixels do not help',()=>{
  const control=resolutionController(60,{giveUp:true}), events=[];
  for(let i=0;i<2000;i++){
    const next=control.sample(1000/30);
    if(next!==undefined) events.push(next);
  }
  assert.deepEqual(events,[.9,.8,.7,1]);
});
