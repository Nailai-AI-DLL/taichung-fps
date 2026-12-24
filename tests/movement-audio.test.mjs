import test from 'node:test';
import assert from 'node:assert/strict';

// Record Web Audio automation without speakers, real time or browser APIs.
function param() {
  return {
    value: 0, ramps: [], sweeps: [], targets: [],
    setValueAtTime(value) { this.value = value; },
    setTargetAtTime(value) { this.targets.push(value); },
    linearRampToValueAtTime(value, time) { this.ramps.push({value,time}); },
    exponentialRampToValueAtTime(value) { this.sweeps.push(value); },
    cancelScheduledValues() {},
  };
}

async function rig(t) {
  const sources = [], gains = [];
  const connect = target => target;
  const ctx = {
    currentTime: 0, state: 'running', sampleRate: 128,
    resume() {}, createBuffer: () => ({getChannelData: () => new Float32Array(128)}),
    createGain() {
      const gain = param();
      gains.push(gain);
      return {gain,connect};
    },
    createBufferSource() {
      const source = {playbackRate:param(), start() {}, connect};
      sources.push(source);
      return source;
    },
    createDynamicsCompressor: () => ({threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),connect}),
    createConvolver: () => ({connect}),
    createBiquadFilter: () => ({frequency:param(), Q:param(), connect}),
  };
  globalThis.window = {AudioContext: class { constructor() { return ctx; } }};
  globalThis.document = {hidden:false, addEventListener() {}};
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const audio = await import('../src/audio.js?case='+encodeURIComponent(t.name));
  const player = {pos:{x:0,y:0,z:0}, yaw:0, onGround:true, landing:0, stance:0, crouch:false, bob:0};
  const map = {blocks:[{green:true,x0:-1,x1:1,z0:-1,z1:1}]};
  function tick(seconds, changes={}, playing=true) {
    ctx.currentTime += seconds;
    audio.updateAmbience(seconds,playing,Object.assign(player,changes),map);
  }
  audio.initAudio();
  tick(0);
  const [master,,,bus] = gains, [heel,sole,cloth] = gains.slice(-4); // the fire layer comes last
  return {audio,tick,sources,master,bus,heel,sole,cloth};
}

test('fabric follows posture changes once, with a quieter contact per grounded half-stride',async t=>{
  const {tick,sources,heel,sole,cloth} = await rig(t);
  tick(.1,{bob:Math.PI});
  tick(.2,{crouch:true});
  tick(.1,{stance:.5});
  tick(.12,{stance:1});
  assert.equal(cloth.ramps.length,4); // Two ramps each for the step and descent.
  tick(.2,{bob:Math.PI*2});
  assert.equal(heel.ramps.length,2);
  assert.equal(sole.ramps.length,2);
  assert.ok(heel.ramps[1].value < heel.ramps[0].value*.4);
  assert.ok(sole.ramps[1].value < sole.ramps[0].value*.5);
  assert.ok(cloth.ramps[4].value > cloth.ramps[0].value);
  tick(.3,{crouch:false,sprinting:true});
  tick(.2,{stance:0});
  assert.equal(cloth.ramps.length,8);
  assert.equal(sources.length,7);
  assert.ok(sources.every(source=>source.loop));
});

test('airborne motion is silent and a landing pulse causes just one strike',async t=>{
  const {tick,heel,sole} = await rig(t);
  tick(.1,{onGround:false,bob:Math.PI});
  assert.equal(heel.ramps.length,0);
  tick(.2,{onGround:true,landing:.04,bob:Math.PI*2});
  tick(.05,{landing:1,bob:Math.PI*3});
  tick(.1,{landing:.3});
  tick(.1,{landing:0});
  assert.equal(heel.ramps.length,1);
  assert.equal(sole.ramps.length,1);
  tick(.1,{bob:Math.PI*4});
  assert.equal(heel.ramps.length,2);
});

test('pause, mute, hidden tabs and restart discard stale strides and pose changes',async t=>{
  const {tick,audio,master,bus,heel,cloth,sources} = await rig(t);
  tick(.1,{},false);
  assert.equal(bus.targets.at(-1),0);
  tick(.5,{crouch:true,bob:Math.PI});
  audio.CFG.mute=true;
  audio.applyAudioGain();
  assert.equal(master.value,0);
  tick(.1,{crouch:false,bob:Math.PI*2});
  audio.CFG.mute=false;
  audio.CFG.vol=.37;
  audio.applyAudioGain();
  tick(.2);
  assert.equal(master.value,.37);
  document.hidden=true;
  tick(.1,{crouch:true,landing:.5});
  document.hidden=false;
  tick(.2);
  audio.initAudio();
  tick(.1,{bob:0,crouch:false,landing:0});
  assert.equal(heel.ramps.length,0);
  assert.equal(cloth.ramps.length,0);
  assert.equal(sources.length,7);
  assert.equal(bus.targets.at(-1),1);
});

test('sound arrives later, duller and quieter from further away, and from the right side',async()=>{
  const {reach,bearing,streetEcho}=await import('../src/audio.js');
  const near=reach(5,{x:5,z:0}), far=reach(80,{x:-80,z:0});
  assert.ok(near.v>far.v && near.dull>far.dull && near.delay<far.delay && near.send<far.send);
  assert.ok(near.pan>0 && far.pan<0);
  // Facing south turns the sides around.
  assert.ok(Math.abs(bearing({x:9,z:0},{x:0,z:0,yaw:Math.PI})+1)<1e-9);
  assert.equal(bearing({x:0,z:0},{x:0,z:0,yaw:0}),0);
  const data=[0,1].map(()=>new Float32Array(8000*2.2));
  streetEcho({sampleRate:8000,createBuffer:()=>({getChannelData:c=>data[c]})});
  for(const d of data) { assert.ok(d.every(v=>Number.isFinite(v) && Math.abs(v)<.5)); assert.ok(Math.abs(d.at(-1))<.001); }
});
