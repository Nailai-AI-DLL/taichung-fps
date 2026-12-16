import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from '../vendor/three.module.min.js';
import { createMovement } from '../src/movement.js';
import { createViewMotion } from '../src/view-motion.js';

function fixture(hz=60) {
  const P={pos:new Vector3(),vel:new Vector3(),yaw:0,pitch:0,kick:0,ads:false};
  const body=createMovement(P,[],'hybrid'), motion=createViewMotion();
  const camera=new Group(), group=new Group(), dt=1/hz;
  let tick=0;
  function frame(advance=true) {
    if (advance) body.update(dt,camera);
    return motion.update(group,'a',P,dt,++tick*dt,0,0,0,P.ads,0);
  }
  function tap(code) { body.down(code); body.up(code); }
  return {P,body,group,frame,tap};
}

test('running follows actual travel, quiets in the air and eases out on stopping',()=>{
  const {P,body,group,frame,tap}=fixture();
  P.sprinting=true;
  const still=frame(false);
  assert.equal(still.sprint,0);
  assert.equal(still.swing,0);
  body.down('KeyW');
  for(let i=0;i<40;i++) frame();
  const walk=group.quaternion.clone();
  body.down('ShiftLeft');
  assert.ok(frame().sprint<.1);
  for(let i=0;i<26;i++) frame();
  assert.ok(frame().sprint>.95 && group.quaternion.angleTo(walk)>.45);
  tap('Space');
  const bob=P.bob;
  for(let i=0;i<22;i++) frame();
  const flight=frame();
  assert.equal(P.bob,bob);
  assert.ok(flight.air>.97 && Math.hypot(flight.swing,flight.pump)<.03);
  body.release();
  for(let i=0;i<90;i++) frame();
  const rest=frame();
  assert.ok(rest.sprint<.001 && rest.air<.001 && rest.contact<.001);
  assert.ok(rest.shift.length()<.006);
});

test('the forearms lag the change of stance in opposite directions',()=>{
  const {frame,tap}=fixture();
  tap('KeyC');
  for(let i=0;i<6;i++) frame();
  assert.ok(frame().drop>.2);
  for(let i=0;i<40;i++) frame();
  const low=frame();
  assert.ok(low.low===1 && Math.abs(low.drop)<.001);
  tap('KeyC');
  for(let i=0;i<8;i++) frame();
  assert.ok(frame().drop<-.2);
  for(let i=0;i<40;i++) frame();
  const up=frame();
  assert.ok(up.low===0 && Math.abs(up.drop)<.001);
});

test('jump lands in two stages at 30, 60 and 144 Hz, then returns to the idle trajectory',()=>{
  for(const hz of [30,60,144]) {
    const {P,frame,tap}=fixture(hz), idle=fixture(hz);
    tap('Space');
    let bodyPeak=0, handPeak=0, bodyTick=0, handTick=0, dip=0, lift=0, offset;
    for(let i=0;i<1.5*hz;i++) {
      const pose=frame();
      offset=pose.shift.y-idle.frame().shift.y;
      if (!P.onGround) {
        assert.equal(pose.contact,0);
        continue;
      }
      if (P.landing>bodyPeak) { bodyPeak=P.landing; bodyTick=i; }
      if (pose.contact>handPeak) { handPeak=pose.contact; handTick=i; }
      dip=Math.min(dip,offset);
      if (!P.landing) lift=Math.max(lift,offset);
    }
    assert.ok(handPeak>.7 && handPeak<bodyPeak);
    assert.ok(handTick>bodyTick && (handTick-bodyTick)/hz<.09);
    assert.ok(dip<-.02 && lift>.003 && lift<.012);
    assert.ok(Math.abs(offset)<.0001);
  }
});

test('constant inputs give the same spring response and shoulder frame at different rates',()=>{
  function sample(hz) {
    const {P,group,frame}=fixture(hz);
    Object.assign(P,{gait:.75,sprinting:true,stance:.5,bob:1.7});
    P.vel.x=3;
    let pose;
    for(let i=0;i<hz/6;i++) pose=frame(false);
    const elbow=new Vector3(-.4,-.35,.27);
    const local=elbow.clone().sub(pose.shift).applyQuaternion(pose.inverse);
    assert.ok(group.localToWorld(local).distanceTo(elbow)<1e-8);
    return group;
  }
  const base=sample(30);
  for(const group of [sample(60),sample(144)]) {
    assert.ok(group.position.distanceTo(base.position)<1e-7);
    assert.ok(group.quaternion.angleTo(base.quaternion)<1e-6);
  }
});

test('reload gesture reaches, returns and clears without a residual offset',()=>{
  const {P,group}=fixture(), motion=createViewMotion();
  const at=phase=>motion.update(group,'a',P,1/60,1,0,0,0,false,Math.sin(phase*Math.PI),phase,0);
  at(0);
  const rest=group.position.clone();
  assert.equal(at(.44).reachOut,1);
  assert.ok(group.rotation.z>.35);
  assert.ok(at(.69).returnBeat>.9);
  assert.equal(at(1).reachOut,0);
  assert.ok(group.position.distanceTo(rest)<1e-6);
});

test('foreground drops below view during a swap and recovers',()=>{
  const {P,group}=fixture(), motion=createViewMotion();
  const at=(id,swap)=>motion.update(group,id,P,1/60,1,0,0,0,false,0,0,swap);
  at('a',0);
  const y=group.position.y;
  at('a',.5);
  assert.ok(group.position.y<y-.2);
  at('b',1);
  assert.ok(group.position.y<y-.5);
  at('b',0);
  assert.ok(Math.abs(group.position.y-y)<1e-6);
});
