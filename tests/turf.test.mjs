import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap } from '../src/map.js';
import { createField } from '../src/weather.js';
import { createTurf } from '../src/turf.js';

test('all lawn corners and interior roots sample the same atlas texels as the shader', () => {
  const map=buildMap(), field=createField();
  for (const quality of ['low','high']) {
    const turf=createTurf(map,field,quality);
    const {data,width,height}=turf.texture.image;
    const regions=[];
    for (const {x0,x1,z0,z1} of map.blocks.filter(b=>b.green)) {
      const [u0,v0]=turf.uv(x0,z0), [u1,v1]=turf.uv(x1,z1);
      assert.ok(u0>0 && u1<1 && v0>0 && v1<1);
      assert.ok(regions.every(([a,b])=>v0>b || v1<a));
      regions.push([v0,v1]);
      for(const [a,b] of [[0,0],[1,1],[1,0],[0,1],[.37,.197],[.76,.536]]) {
        const x=x0+(x1-x0)*a, z=z0+(z1-z0)*b;
        const u=(u0+(u1-u0)*a)*width-.5, v=(v0+(v1-v0)*b)*height-.5;
        const {wet,wear,cover,light}=turf.at(x,z);
        [wet,wear,cover,light].forEach((value,c)=>{
          let filtered=0;
          for (const i of [Math.floor(u),Math.floor(u)+1]) {
            for (const j of [Math.floor(v),Math.floor(v)+1]) {
              filtered+=data[4*(i+j*width)+c]*(1-Math.abs(i-u))*(1-Math.abs(j-v))/255;
            }
          }
          assert.ok(Math.abs(value-filtered)<1e-8);
        });
      }
    }
    assert.deepEqual(turf.uv(0,-125),[-1,-1]);
    assert.equal(turf.at(0,-125).wet,field.at(0,-125));
    // The two visible hollows still reach the standing water threshold.
    const {x,z}=map.playerStart;
    assert.ok(turf.at(x-1.52,z-3.14).wet>.665);
    assert.ok(turf.at(x-4.56,z-4.63).wet>.665);
    turf.texture.dispose();
  }
  field.texture.dispose();
});

test('traffic and tree-root wear follows the map and does not tile with the base noise', () => {
  const map=buildMap();
  const soil={at:()=>.46};
  const clean=createTurf({...map,props:[],trees:[]},soil,'low');
  const touched=createTurf(map,soil,'low');
  const {x,z}=map.playerStart;
  const tree=map.trees.find(t=>Math.abs(t.x-x)<15 && Math.abs(t.z-z)<14);
  const wall=map.props.find(p=>p.type==='sandbag');
  for (const p of [tree,wall]) {
    const before=clean.at(p.x,p.z), after=touched.at(p.x,p.z);
    assert.ok(after.wear>before.wear && after.cover<before.cover);
  }
  assert.ok(clean.at(x,z).wear>clean.at(x+27,z).wear);
  assert.equal(clean.at(x+27,z).wear,touched.at(x+27,z).wear);
  clean.texture.dispose();
  touched.texture.dispose();
});

test('scuffs stay discontinuous near the park entrance at both atlas resolutions', () => {
  // Remove props and terrain noise so all compaction comes from foot traffic.
  const map={...buildMap(),props:[],trees:[]};
  const {x,z}=map.playerStart;
  for (const quality of ['low','high']) {
    const turf=createTurf(map,{at:()=>.46},quality);
    const quiet=turf.at(x-6,z-2);
    for (const [left,right,near,far] of [[-.9,.9,2.5,8],[-5.1,-2.3,4.1,4.9]]) {
      let scuffed=0, intact=0, samples=0;
      for(let dx=left;dx<right;dx+=.05) for(let dz=near;dz<far;dz+=.05) {
        const p=turf.at(x+dx,z-dz);
        samples++;
        if (p.wear<quiet.wear+.1) intact++;
        if (p.wear>quiet.wear+.3) {
          scuffed++;
          assert.ok(p.cover<quiet.cover-.15 && p.wet>quiet.wet+.02);
        }
      }
      assert.ok(scuffed>0 && intact>samples*.4);
    }
    turf.texture.dispose();
  }
});
