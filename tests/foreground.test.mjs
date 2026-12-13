import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createArms, createViewMotion } from '../src/arms.js';
import { buildMap } from '../src/map.js';
import { meadow } from '../src/meadow.js';
import { createField } from '../src/weather.js';
import { createTurf } from '../src/turf.js';

test('independent first-person mesh binds every vertex to its own wrist and finger chains', () => {
  let lowCount;
  for (const quality of ['low','high']) {
    const {mesh,sides}=createArms(quality);
    const {bones}=mesh.skeleton;
    assert.equal(bones.length,34);
    assert.equal(new Set(bones.map(b=>b.name)).size,bones.length);
    for (const {hand,fore,digits} of Object.values(sides)) {
      assert.equal(digits.length,5);
      assert.equal(bones[hand].parent,bones[fore]);
      for(const d of digits) {
        const [base,mid,tip]=d.joints;
        assert.equal(bones[base].parent,bones[hand]);
        assert.equal(bones[mid].parent,bones[base]);
        assert.equal(bones[tip].parent,bones[mid]);
      }
    }
    const g=mesh.geometry;
    if (quality==='low') lowCount=g.index.count;
    else assert.ok(g.index.count>lowCount);
    assert.equal(g.groups.reduce((total,x)=>total+x.count,0),g.index.count);
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count));
    for(const attribute of Object.values(g.attributes)) assert.ok(attribute.array.every(Number.isFinite));
    const {skinIndex,skinWeight}=g.attributes;
    const used=new Set();
    for (let i=0; i<skinWeight.count; i++) {
      let sum=0;
      for(let j=0; j<4; j++) {
        const weight=skinWeight.array[i*4+j], b=skinIndex.array[i*4+j];
        assert.ok(weight>=0 && b<bones.length);
        if(weight) used.add(b);
        sum+=weight;
      }
      assert.ok(Math.abs(1-sum)<1e-6);
    }
    assert.equal(used.size,bones.length);
  }
});

test('view motion is time based and clears movement and transition state on reset', () => {
  function simulate(fps) {
    const group=new THREE.Group(), motion=createViewMotion();
    const player={yaw:0,pitch:0,kick:0,bob:0,vel:{x:0,z:0}};
    const initial=()=>motion.update(group,'a',player,1/fps,0,.1,-.2,-.4,false,0);
    initial();
    const origin=group.position.clone();
    for(let i=1;i<=fps;i++) motion.update(group,'a',player,1/fps,i/fps,.3,-.1,-.2,false,0);
    const end=group.position.clone();
    motion.update(group,'b',player,1/fps,1,.2,-.1,-.2,false,0);
    motion.reset();
    initial();
    assert.ok(group.position.distanceTo(origin)<1e-8);
    return end;
  }
  assert.ok(simulate(30).distanceTo(simulate(120))<1e-6);
});

test('moving between parks reuses buffers and restores the same meadow without roots in standing water', () => {
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(), map=buildMap(), field=createField();
  field.turf=createTurf(map,field,'medium');
  const update=meadow(scene,map,field,'medium'), matrix=new THREE.Matrix4();
  function tour() {
    for (const z of [12,-6,-150,-180,-193,-14,20]) {
      camera.position.set(0,1.67,z);
      update(camera,7);
    }
    const roots=[];
    for(const m of scene.children.filter(m=>m.visible)) {
      for(let i=0;i<m.count;i++) {
        m.getMatrixAt(i,matrix);
        const x=matrix.elements[12], z=matrix.elements[14];
        assert.ok(field.turf.at(x,z).wet<.6501);
        roots.push(x+','+z);
      }
    }
    assert.ok(roots.length>0);
    return roots.sort();
  }
  const first=tour(), allocated=scene.children.length;
  assert.deepEqual(tour(),first);
  assert.equal(scene.children.length,allocated);
  field.texture.dispose();
  field.turf.texture.dispose();
});
