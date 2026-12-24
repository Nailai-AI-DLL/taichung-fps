import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { createEffects, budgets, budgetFor, surfaces } from '../src/effects.js';
import { createSupplies } from '../src/supplies.js';
import { surfaceAt, indexColliders, raycastWorld } from '../src/core.js';
import { buildMap } from '../src/map.js';
import { graphicsProfile } from '../src/graphics.js';
import { drawShaken } from '../src/view-motion.js';
import { readFileSync } from 'node:fs';

const camera=new THREE.PerspectiveCamera(); camera.position.set(0,1.65,8);
const make=(quality='medium',ground=()=>({grass:true,height:.074}))=>{
  const scene=new THREE.Scene();
  return {scene,fx:createEffects(scene,camera,graphicsProfile('?quality='+quality),new THREE.Vector3(-1,1,-3),ground)};
};
const up=new THREE.Vector3(0,1,0), at=(x=0,y=1,z=0)=>new THREE.Vector3(x,y,z);

test('a ray reports the face and the material it stopped at',()=>{
  const wall=[{minX:-1,maxX:1,minY:0,maxY:2,minZ:-1,maxZ:1,kind:'block'}];
  assert.deepEqual(surfaceAt(.2,1,1,wall),{kind:'block',x:0,y:0,z:1});
  assert.deepEqual(surfaceAt(-1,1,.2,wall),{kind:'block',x:-1,y:0,z:0});
  assert.deepEqual(surfaceAt(0,2,0,wall),{kind:'block',x:0,y:1,z:0});
  assert.deepEqual(surfaceAt(5,0,5,wall),{kind:'ground',x:0,y:1,z:0});
  assert.equal(surfaceAt(5,3,5,wall),null);
});

test('every collider a bullet can hit has an effect, except the invisible map boundary',()=>{
  const map=buildMap(), kinds=new Set(map.colliders.map(c=>c.kind));
  for(const kind of kinds) assert.equal(kind in surfaces,kind!=='bound',kind);
  indexColliders(map.colliders);
  // At 1.3 m: gabions are exactly 1.4 m high, and a ray along that edge meets the top face.
  // Fire outwards from the spawn point and resolve what each ray meets.
  let resolved=0, hits=0;
  for(let i=0;i<180;i++) {
    const a=i/180*Math.PI*2, dx=Math.sin(a)*300, dz=Math.cos(a)*300;
    const t=raycastWorld(0,1.3,20,dx,0,dz,map.colliders);
    if(t>=1) continue;
    hits++;
    const face=surfaceAt(dx*t,1.3,20+dz*t,map.colliders);
    if(face && face.x*dx+face.z*dz<0) resolved++;
  }
  assert.ok(hits>150 && resolved>=hits*.97,`${resolved} of ${hits} rays found an outward face`);
});

test('a long fight stays inside the fixed pools and then settles to nothing',()=>{
  for(const quality of ['low','medium','high']) {
    const {fx,scene}=make(quality), budget=budgets[quality], objects=scene.children.length;
    for(let i=0;i<240;i++) {
      fx.shot(at(),at(0,0,-1),at(1,0,0),{port:at()});
      fx.impact(at(),new THREE.Vector3(0,0,1),['block','container','sandbag','ground'][i%4]);
      fx.tracer(at(),at(0,1,-30),i%2);
      if(i%20===0) fx.explosion(at(0,.1,-4),1.35);
      fx.updateFx(1/60);
      const s=fx.stats();
      assert.ok(s.particles<=budget.particles && s.marks<=budget.marks);
    }
    assert.ok(fx.stats().particles>budget.particles*.4 && fx.stats().marks===budget.marks);
    assert.equal(scene.children.length,objects,'nothing is added to the scene during play');
    for(let i=0;i<60*12;i++) fx.updateFx(1/60);
    assert.equal(fx.stats().particles,0);
    assert.equal(scene.getObjectByName('effects/chips').visible,false);
    fx.clearFx();
    assert.equal(fx.stats().marks,0);
  }
  assert.equal(budgetFor({quality:'medium',preset:'mobile'}),budgets.low);
});

test('marks appear only on flat faces, and on the visible ground',()=>{
  const {fx,scene}=make('medium',()=>({grass:false,height:.074})), marks=scene.getObjectByName('effects/marks');
  for(const kind of ['sandbag','hesco','car','bus','barrier']) fx.impact(at(),up,kind);
  assert.equal(marks.count,0);
  fx.impact(at(3,0,0),up,'ground');
  assert.equal(marks.count,1);
  const m=new THREE.Matrix4(); marks.getMatrixAt(0,m);
  assert.ok(Math.abs(new THREE.Vector3().setFromMatrixPosition(m).y-.08)<1e-6);
});

test('hits on people show no blood',()=>{
  const {fx,scene}=make(), cloud=scene.getObjectByName('effects/particles');
  for(let i=0;i<20;i++) fx.body(at(),at(0,0,-1),'cloth');
  fx.updateFx(.03);
  const {array}=cloud.geometry.attributes.tint;
  assert.ok(fx.stats().particles>20);
  for(let i=0;i<fx.stats().particles;i++) assert.ok(array[i*4]<1.5*array[i*4+1],'no red-dominated particle');
});

test('an explosion shakes the view by distance, fades, and outshines a muzzle flash',()=>{
  const peak=distance=>{
    const {fx,scene}=make(), light=scene.children.find(o=>o.isPointLight);
    fx.explosion(at(0,.1,camera.position.z-distance),1.35);
    const position=light.position.clone();
    fx.shine(at(50,50,50),14,.045);
    assert.ok(light.position.equals(position));
    let most=0;
    for(let i=0;i<30;i++) { fx.updateFx(1/60); most=Math.max(most,Math.abs(fx.sway.pitch)); }
    for(let i=0;i<120;i++) fx.updateFx(1/60);
    assert.equal(Math.abs(fx.sway.pitch),0);
    assert.equal(light.intensity,0);
    return most;
  };
  assert.ok(peak(4)>peak(15) && peak(15)>0);
  assert.equal(peak(40),0);
});

test('supply models rest on the ground and share geometry between copies',()=>{
  const supplies=createSupplies();
  for(const type of ['ammo','med','supply']) {
    const a=supplies.create(type), b=supplies.create(type), mesh=a.children[0];
    assert.equal(mesh.geometry,b.children[0].geometry);
    mesh.geometry.computeBoundingBox();
    const {min,max}=mesh.geometry.boundingBox;
    assert.ok(Math.abs(min.y)<.011 && max.y>.15,type);
    assert.ok(mesh.geometry.index.count/3<1500);
  }
});

test('view shake reaches the picture and never the aim',()=>{
  const eye=new THREE.PerspectiveCamera(), aim=()=>eye.getWorldDirection(new THREE.Vector3());
  eye.rotation.order='YXZ'; eye.rotation.set(.1,.7,0); eye.updateMatrixWorld();
  const before=aim(), matrix=eye.matrixWorld.clone(), sway={pitch:.05,yaw:.04,roll:.06};
  let drawn;
  drawShaken(eye,sway,()=>{ drawn=eye.matrixWorld.clone(); });
  assert.ok(!drawn.equals(matrix));
  assert.ok(eye.matrixWorld.equals(matrix) && aim().equals(before));
  assert.throws(()=>drawShaken(eye,sway,()=>{ throw new Error('lost'); }));
  assert.ok(eye.matrixWorld.equals(matrix));
  // The game must have no other route from the shake to the camera.
  const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
  assert.equal(main.match(/fx\.sway/g).length,1);
  assert.match(main,/drawShaken\(camera, fx\.sway, drawView\)/);
});

test('short tracers and flashes are drawn even at 20 frames a second',()=>{
  for(const emit of [fx=>fx.tracer(at(),at(0,1,-7)),fx=>fx.shot(at(),at(0,0,-1),at(1,0,0))]) {
    const {fx,scene}=make('low'); emit(fx); fx.updateFx(.05);
    const {tint,trail}=scene.getObjectByName('effects/particles').geometry.attributes;
    let lit=false;
    for(let i=0;i<fx.stats().particles;i++) lit||=tint.array[i*4]>2 && tint.array[i*4+3]>.1;
    assert.ok(lit);
    fx.updateFx(.05); fx.updateFx(.05);
    assert.ok(trail.array.every(Number.isFinite));
  }
});
