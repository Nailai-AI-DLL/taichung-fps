import test from 'node:test';
import assert from 'node:assert/strict';
import {preferences,anchors,joystick} from '../src/touch-layout.js';
import {createMovement} from '../src/movement.js';
import {Vector3} from '../vendor/three.module.min.js';

test('touch settings round trip and reject unsafe offsets and malformed profiles',()=>{
  const cfg=preferences({fingers:4,left:true,sprint:12,dead:35,vertical:'bad',layouts:{
    4:{jump:{x:-5,y:13,size:300,opacity:0}}
  }});
  assert.equal(cfg.dead,30);
  assert.equal(cfg.sprint,60);
  assert.equal(cfg.vertical,100);
  assert.deepEqual(cfg.layouts[4].jump,{x:0,y:1,size:140,opacity:30});
  assert.equal(cfg.layouts[2].jump.x,undefined);
  assert.deepEqual(preferences(JSON.parse(JSON.stringify(cfg))),cfg);
  assert.deepEqual(preferences({fingers:11,left:1}),preferences());
});

test('extra fingers move controls to the upper corners without changing the two-finger layout',()=>{
  const [two,three,four]=[2,3,4].map(n=>anchors(n,810,360));
  assert.ok(two.fire[0]>.5 && three.fire[0]<.5);
  assert.deepEqual(two.aim,three.aim);
  assert.ok(four.aim[1]<three.aim[1]);
});

test('stick dead zone and sprint threshold respond independently of keyboard controls',()=>{
  const p={pos:new Vector3(),vel:new Vector3(),yaw:0,ads:false};
  const m=createMovement(p,[]);
  const step=()=>m.update(1/60,{position:new Vector3()});
  assert.equal(Math.hypot(...joystick(5,3,80,.15)),0);
  assert.ok(Math.abs(Math.hypot(...joystick(50,50,40,.15))-1)<1e-6);
  m.steer(0,.72,.8);step();assert.ok(!p.sprinting);
  m.steer(0,.72,.7);step();assert.ok(p.sprinting);
  m.release();m.down('KeyW');step();assert.ok(!p.sprinting);
  m.down('ShiftLeft');step();assert.ok(p.sprinting);
});
