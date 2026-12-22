import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MECHANISMS, createWeaponAction, magazineAt, reloadCues } from '../src/weapon-action.js';
import { ARMS, FP } from '../src/weapon-hands.js';
import { WEAPONS } from '../src/config.js';

const make=sound=>createWeaponAction(ARMS,FP.grips,sound);
const ids=Object.keys(MECHANISMS);
const defs=Object.fromEntries(WEAPONS.map(w=>[w.id,w]));
const near=(a,b,by=1e-9)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<=by,`${a} / ${b}`));

test('every weapon has moving parts, and at rest the hands match the authored grip',()=>{
  assert.deepEqual([...ids].sort(),Object.keys(defs).sort());
  for(const id of ids) {
    const a=make().update(id,0,0,false,2,1/60);
    assert.deepEqual([a.back,a.turn,a.lift,...a.magazine],[0,0,0,0,0,0,0]);
    for(const key of ['l','r']) for(const f of ['at','fingers','palm','elbow']) near(a.hands[key][f],ARMS[id][key][f]);
  }
});

test('a shot cycles the action once and finishes before the next shot can be fired',()=>{
  for(const id of ids) for(const hz of [30,60,144]) {
    const action=make(), dt=1/hz; let most=0, ejected=0, back=0;
    action.shot(id);
    for(let t=0;t<defs[id].interval;t+=dt) { const a=action.update(id,0,0,false,2,dt); back=a.back; most=Math.max(most,back); ejected+=a.eject; }
    assert.ok(back<1e-6,`${id} at ${hz} Hz still open: ${back}`);
    assert.ok(most<=MECHANISMS[id].travel+1e-9);
    if(hz>=60) assert.ok(most>MECHANISMS[id].travel*.5,`${id} at ${hz} Hz opened ${most}`);
    assert.equal(ejected,MECHANISMS[id].kick?0:1);
  }
});

test('an empty magazine holds the action open until the reload closes it',()=>{
  for(const id of ids.filter(id=>MECHANISMS[id].kick)) {
    const action=make(), m=MECHANISMS[id], step=p=>action.update(id,p,p?1:0,true,2,1/60);
    action.shot(id); for(let i=0;i<30;i++) step(0);
    assert.ok(step(0).back>m.travel*.9); assert.equal(step(0).round,false);
    assert.ok(step(m.shut-.01).back>m.travel*.9);
    assert.equal(step(m.shut+.05).back,0);
  }
  const bolt=make(); let most=0;
  for(let p=.01;p<1;p+=.01) most=Math.max(most,bolt.update('m24',p,1,true,2.8,.028).back);
  assert.ok(most>.08);
  for(let p=.01;p<1;p+=.01) assert.equal(make().update('m24',p,1,false,2.8,.028).back,0);
});

test('the old magazine leaves the view before the new one appears, which ends seated',()=>{
  for(const id of ids) {
    const m=MECHANISMS[id], at=p=>magazineAt(m,p).slice();
    near(at(.05),[0,0,0,0]); near(at(m.seat),[0,0,0,0]); near(at(.99),[0,0,0,0]);
    const swap=m.drop?.28:.40;
    assert.ok(at(swap-.011)[1]<=-.35 && at(swap)[1]<=-.35);
    // Straight along the well for the last few centimetres
    for(let p=m.seat-.05;p<m.seat;p+=.005) assert.ok(Math.abs(at(p)[0])<.02,`${id} ${at(p)}`);
    let last=at(swap); for(let p=swap;p<=m.seat+.01;p+=.002) { const now=at(p); assert.ok(now[1]>=last[1]-1e-9 && now[1]-last[1]<.03); last=now; }
  }
});

test('hands move without a jump through a whole reload, full or empty',()=>{
  for(const id of ids) for(const empty of [false,true]) {
    const action=make(), seconds=defs[id].reload, dt=1/240; let last;
    for(let t=dt;t<seconds;t+=dt) {
      const {hands}=action.update(id,t/seconds,1,empty,seconds,dt);
      const now=[...hands.l.at,...hands.r.at];
      if(last) assert.ok(Math.hypot(...now.map((v,i)=>v-last[i]))<.022,`${id} ${empty} at ${(t/seconds).toFixed(3)}`);
      last=now;
    }
    near(last,[...ARMS[id].l.at,...ARMS[id].r.at],.002);
  }
});

test('switching away cancels a bolt cycle, and a cancelled reload returns every part',()=>{
  const heard=[], action=make(c=>heard.push(c));
  action.shot('m24'); action.update('m24',0,0,false,2.8,.3);
  action.update('m9',0,0,false,1.3,.3); assert.equal(action.update('m24',0,0,false,2.8,.3).back,0);
  assert.deepEqual(heard,[]);
  const a=action.update('m16',.5,0,false,2,.016);
  near(a.magazine,[0,0,0,0]); near(a.hands.l.at,ARMS.m16.l.at);
});

test('reload sounds are in order and known to the synthesizer',()=>{
  const audio=readFileSync(new URL('../src/audio.js',import.meta.url),'utf8');
  for(const id of ids) for(const empty of [false,true]) {
    const cues=reloadCues(id,empty), at=cues.map(c=>c[0]);
    assert.deepEqual(at,[...at].sort((a,b)=>a-b)); assert.ok(at.at(-1)<1);
    for(const [,cue] of cues) assert.ok(audio.includes(`cue==='${cue}'`),cue);
    assert.equal(cues.some(c=>c[1]==='shut'),empty);
  }
});
