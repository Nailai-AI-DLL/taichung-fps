import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../vendor/three.module.min.js';
import { PLAYER as PL } from '../src/config.js';
import { createMovement, loadCrouchMode, saveCrouchMode } from '../src/movement.js';

function fixture(mode, colliders = []) {
  const P = { pos: new Vector3(), vel: new Vector3(), yaw: 0, ads: false };
  const camera = { position: new Vector3() };
  const m = createMovement(P, colliders, mode);
  function step(n = 1, dt = 1/60) {
    for (let i = 0; i < n; i++) m.update(dt, camera);
  }
  function tap(key) { m.down(key); m.up(key); }
  return { P, camera, m, step, tap };
}

test('Hybrid ignores key repeats and preserves the C latch across Ctrl holds and menus', () => {
  const {P, m, step, tap} = fixture();
  m.down('KeyC'); m.down('KeyC'); m.up('KeyC');
  m.down('ControlLeft'); m.down('ControlRight'); step(20);
  m.up('ControlRight'); m.up('ControlLeft'); step(20);
  assert.equal(P.stance, 1);
  m.release(); step(20);
  assert.ok(P.crouch);
  tap('KeyC'); step(20);
  assert.equal(P.stance, 0);
  m.down('ControlLeft'); step(20);
  assert.ok(P.crouch);
  m.release(); step(20);
  assert.ok(!P.crouch);
});

test('Hold supports simultaneous keys and Toggle consumes a single edge on either binding', () => {
  const {P, m, step, tap} = fixture('hold');
  m.down('KeyC'); m.down('ControlRight'); m.up('KeyC'); step();
  assert.ok(P.crouch);
  m.up('ControlRight'); step();
  assert.ok(!P.crouch);
  m.setMode('toggle');
  tap('ControlLeft'); step();
  assert.ok(P.crouch);
  tap('KeyC'); step();
  assert.ok(!P.crouch);
  tap('ControlRight'); step();
  m.setMode('hybrid'); step();
  assert.ok(!P.crouch);
});

test('full crouch, rise and accelerated rise have frame-independent timing and bounded height', () => {
  for (const hz of [30, 60, 144]) {
    const {P, m, step, tap} = fixture();
    function transition(seconds, target) {
      const frames = Math.ceil(seconds * hz);
      for (let i = 1; i <= frames; i++) {
        const before = P.eye;
        step(1, 1/hz);
        assert.ok(P.eye >= PL.eyeCrouch && P.eye <= PL.eye);
        assert.ok(Math.abs(P.eye - target) <= Math.abs(before - target));
        if (i < frames) assert.notEqual(P.eye, target);
      }
      assert.equal(P.eye, target);
    }
    tap('KeyC'); transition(PL.lowerTime, PL.eyeCrouch);
    tap('KeyC'); transition(PL.riseTime, PL.eye);
    tap('KeyC'); transition(PL.lowerTime, PL.eyeCrouch);
    m.down('ShiftRight'); m.down('KeyW'); transition(PL.fastRiseTime, PL.eye);
  }
});

test('starting a run clears the latch and consumes a simultaneous physical hold until released', () => {
  const {P, m, step, tap} = fixture();
  tap('KeyC'); m.down('ControlRight'); m.down('ShiftLeft'); step();
  assert.ok(P.crouch && !P.sprinting);
  P.ads = true; m.down('KeyW'); step();
  assert.ok(P.crouch && !P.sprinting);
  P.ads = false; step();
  assert.ok(P.sprinting && !P.crouch);
  m.up('ShiftLeft'); step();
  assert.ok(!P.sprinting && !P.crouch);
  m.up('ControlRight'); m.down('ControlRight'); step();
  assert.ok(P.crouch);
});

test('a short jump tap escapes crouch, lands once and settles even with Ctrl held', () => {
  const {P, m, camera, step, tap} = fixture();
  tap('KeyC'); m.down('ControlLeft'); step(20);
  tap('Space'); step();
  assert.ok(!P.crouch && !P.onGround && P.pos.y > 0);
  m.down('Space'); // Pressing again in flight cannot chain another jump.
  let peak = 0, contacts = 0;
  for (let i = 0; i < 90; i++) {
    const air = !P.onGround;
    step();
    if (air && P.onGround) contacts++;
    peak = Math.max(peak, P.landing);
  }
  assert.equal(contacts, 1);
  assert.ok(peak > .8 && peak <= 1);
  assert.equal(P.landing, 0);
  assert.equal(camera.position.y, PL.eye);
  assert.ok(!P.crouch);
});

test('crouched diagonal movement is speed-limited and produces smaller, slower steps', () => {
  function sample(low) {
    const {P, camera, m, step, tap} = fixture();
    if (low) tap('KeyC');
    m.down('KeyW'); m.down('KeyD'); step(90);
    const phase = P.bob, start = P.pos.clone();
    let amplitude = 0;
    for (let i = 0; i < 60; i++) {
      step();
      amplitude = Math.max(amplitude, Math.abs(camera.position.y - P.eye));
    }
    assert.ok(Math.abs(P.pos.distanceTo(start) - (low ? PL.crouch : PL.walk)) < 1e-6);
    return {amplitude, steps:(P.bob - phase) / Math.PI};
  }
  const low = sample(true), high = sample(false);
  assert.ok(low.steps > 1 && low.steps < high.steps);
  assert.ok(low.amplitude > 0 && low.amplitude < high.amplitude * .4);
});

test('blocked movement has no ongoing stride or camera bob, and resetting clears jump intent', () => {
  const wall = {minX:-2,maxX:2,minY:0,maxY:2,minZ:-2,maxZ:-1};
  const {P, camera, m, step, tap} = fixture('hybrid', [wall]);
  m.down('KeyW'); step(75);
  const phase = P.bob;
  step(60);
  assert.equal(P.bob, phase);
  assert.ok(Math.abs(camera.position.y - PL.eye) < 1e-8);
  tap('KeyC'); tap('Space'); m.reset(); step();
  assert.ok(P.onGround && !P.crouch && !P.sprinting);
  assert.equal(P.bob, 0);
});

test('mode settings tolerate malformed and blocked storage', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  let value = 'unknown';
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:()=>value, setItem:(_,v)=>{ value=v; },
  }});
  assert.equal(loadCrouchMode(), 'hybrid');
  saveCrouchMode('toggle');
  assert.equal(loadCrouchMode(), 'toggle');
  Object.defineProperty(globalThis, 'localStorage', {get(){ throw Error('storage blocked'); }});
  saveCrouchMode('hold');
  assert.equal(loadCrouchMode(), 'hybrid');
});

test('touch steering preserves partial speed and releases sprint on returning to center',()=>{
  const {P,m,step}=fixture();
  m.steer(.3,.4); step(90);
  assert.ok(Math.abs(P.vel.length()-PL.walk*.5)<.001);
  m.steer(0,1); step(30);
  assert.ok(P.sprinting);
  m.release(); step(90);
  assert.ok(!P.sprinting && P.vel.length()<.001);
});

test('Hybrid touch release toggles only for taps and ignores holds consumed by jump',()=>{
  const {P,m,step,tap}=fixture();
  function press(short){
    m.down('ControlLeft'); step();
    m.finishTouchCrouch(short); step();
  }
  press(false); assert.ok(!P.crouch);
  press(true); assert.ok(P.crouch);
  press(false); assert.ok(P.crouch);
  press(true); assert.ok(!P.crouch);
  m.down('ControlLeft'); tap('Space'); step();
  m.finishTouchCrouch(true); step(80);
  assert.ok(P.onGround && !P.crouch);
});
