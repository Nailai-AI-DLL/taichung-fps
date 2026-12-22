import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandAction} from '../src/hand-action.js';

test('crossing multiple animation markers does not lose or repeat contacts',()=>{
  for(const hz of [3,30,60,120]){
    const events=[], action=createHandAction(c=>events.push(c));
    for(let i=0;i<=hz;i++){
      action.update('m16',i/hz,1/hz);
      action.update('m16',i/hz,0);
    }
    assert.deepEqual(events,['cloth','unlatch','glove','seat','grip']);
  }
});

test('switching during a gesture retains the outgoing pose and cancels future cues',()=>{
  const events=[], action=createHandAction(c=>events.push(c));
  action.update('m9',.4,.016);
  let pose=action.update('m24',0,.016);
  assert.equal(pose.visual,'m9');
  assert.equal(pose.phase,.4);
  assert.ok(pose.blend>0 && pose.blend<1);
  for(let i=0;i<30;i++) pose=action.update('m24',0,.016);
  assert.equal(pose.visual,'m24');
  assert.equal(pose.phase,0);
  assert.equal(pose.swap,0);
  assert.deepEqual(events,['cloth','unlatch','glove','cloth','grip']);
});

test('rapid reselection reverses descent and reset clears all gesture state',()=>{
  const action=createHandAction(()=>{});
  action.update('m16',.3,.016);
  const down=action.update('m24',0,.04).swap;
  const reversed=action.update('m16',0,.016);
  assert.ok(reversed.swap<down && reversed.swap>0);
  assert.equal(reversed.visual,'m16');
  action.reset();
  assert.deepEqual(action.update('deagle',0,.016),{visual:'deagle',phase:0,blend:0,swap:0});
});

test('all four models have distinct animation timings and settle at rest',()=>{
  const lengths=new Set();
  for(const id of ['m16','m9','m24','deagle']){
    const action=createHandAction(()=>{});
    action.update('base',0,.001);
    for(let n=1;n<=300;n++){
      const pose=action.update(id,0,.001);
      if(pose.swap===0){ assert.equal(pose.visual,id); lengths.add(n); break; }
    }
  }
  assert.equal(lengths.size,4);
});
