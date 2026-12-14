import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from '../vendor/three.module.min.js';
import { createBody } from '../src/body.js';

function fixture(){
  const scene=new Group(), body=createBody(scene), root=scene.children[0];
  const p={pos:new Vector3(),pitch:0,yaw:0,gait:0,bob:0,onGround:true,sprinting:false,stance:0,landing:0};
  const update=()=>body.update(p,1/60);
  return {body,root,p,update};
}

test('body settles on both soles and lowers the hips without moving the player',()=>{
  const {root,p,update}=fixture();
  update();
  const [chest,waist,,,left,,,right]=root.children;
  const y=waist.position.y;
  p.stance=1;
  update();
  assert.ok(y-waist.position.y>.39);
  assert.equal(left.position.y,right.position.y);
  assert.equal(left.position.y,.099);
  assert.equal(chest.material.colorWrite,false);
  assert.ok(root.children.every(m=>m.castShadow));
  assert.equal(p.pos.length(),0);
});

test('opposite feet recover on alternate steps and restart clears turn lag',()=>{
  const {body,root,p,update}=fixture();
  p.gait=1;
  p.bob=Math.PI/2;
  update();
  const left=root.children[4],right=root.children[7];
  assert.ok(left.position.y>right.position.y);
  p.bob+=Math.PI;
  p.yaw=1;
  update();
  assert.ok(left.position.y<right.position.y);
  assert.ok(root.rotation.y>0 && root.rotation.y<1);
  body.reset();
  assert.equal(root.visible,false);
  update();
  assert.equal(root.rotation.y,1);
});

test('moving through a crouch keeps the leg joints connected at different tick rates',()=>{
  for(const hz of [30,60,120]) {
    const {body,root,p}=fixture();
    p.gait=1;
    for(let i=0;i<=hz;i++) {
      p.stance=i/hz;
      p.bob=p.stance*Math.PI*3;
      p.pos.z-=3/hz;
      p.pitch=-1.35;
      body.update(p,1/hz);
      root.updateMatrixWorld();
      for(const index of [2,3,5,6]) {
        const end=new Vector3(0,-.452,0).applyMatrix4(root.children[index].matrixWorld);
        const joint=root.children[index+1].getWorldPosition(new Vector3());
        assert.ok(end.distanceTo(joint)<1e-6);
      }
    }
  }
});

test('weight bearing foot stays anchored while translating and turning',()=>{
  for(const hz of [30,60,120]){
    const {body,p,root}=fixture();
    p.gait=1;
    p.pitch=-1.25;
    const right=root.children[7];
    const start=new Vector3(), current=new Vector3();
    let drift=0;
    for(let i=0;i<=Math.floor(.06*hz);i++){
      const t=i/hz;
      p.bob=Math.PI*t*5.2/1.82;
      p.pos.z=-5.2*t;
      p.yaw=.9*t;
      body.update(p,1/hz);
      right.getWorldPosition(current);
      if(!i) start.copy(current);
      drift=Math.max(drift,start.distanceTo(current));
    }
    assert.ok(drift<1e-6, 'drift in metres: '+drift);
  }
});

test('one boot can stand on a curb without lifting the other',()=>{
  const {p}=fixture();
  const scene=new Group();
  const body=createBody(scene,null,[{minX:.1,maxX:.4,minZ:-.4,maxZ:.3,maxY:.14}]);
  body.update(p,1/60);
  const parts=scene.children[0].children;
  assert.ok(Math.abs(parts[7].position.y-parts[4].position.y-.14)<1e-6);
  p.onGround=false;
  p.pos.y=.5;
  body.update(p,1/60);
  assert.ok(parts[7].position.y<.239);
});

test('chest and belt counter-rotate through the stride',()=>{
  const {root,p,update}=fixture();
  p.gait=1;
  for(const phase of [0,Math.PI]){
    p.bob=phase;
    update();
    assert.ok(root.children[0].rotation.y*root.children[1].rotation.y<0);
  }
});

test('garment panels fit within the rig at standing height',()=>{
  const {root,update}=fixture();
  update();
  for(const mesh of root.children.slice(1)){
    mesh.geometry.computeBoundingBox();
    const size=mesh.geometry.boundingBox.getSize(new Vector3());
    assert.ok(size.x<.51 && size.y<.61 && size.z<.4);
  }
});

test('knee compression deforms cloth and leaves attached hardware rigid',()=>{
  const {root,p,update}=fixture();
  update();
  const thigh=root.children[2], initial=thigh.morphTargetInfluences[0];
  p.stance=1;
  update();
  assert.ok(thigh.morphTargetInfluences[0]>initial+.3);
  const g=thigh.geometry, folded=g.morphAttributes.position[0];
  let moved=0;
  for(let i=0;i<folded.count;i++){
    const shift=Math.abs(folded.getZ(i)-g.attributes.position.getZ(i));
    if(g.attributes.finishType.getX(i)!==.5) assert.equal(shift,0);
    else moved=Math.max(moved,shift);
  }
  assert.ok(moved>.004);
});

test('stationary turn alternates feet and holds the supporting sole',()=>{
  for(const hz of [30,60,120]){
    const {body,p,root}=fixture();
    const feet=[root.children[4],root.children[7]];
    const lifted=new Set();
    const previous=feet.map(()=>new Vector3());
    for(let i=0;i<=hz*3;i++){
      p.yaw=Math.PI*Math.min(1,i/(hz*2));
      body.update(p,1/hz);
      let active=0;
      feet.forEach((foot,j)=>{
        const point=foot.getWorldPosition(new Vector3());
        if(point.y>.1){ lifted.add(j);active++; }
        if(i && point.y===.099 && previous[j].y===.099)
          assert.ok(point.distanceTo(previous[j])<1e-5);
        previous[j].copy(point);
      });
      assert.ok(active<=1);
    }
    assert.equal(lifted.size,2);
    assert.ok(feet.every(f=>f.position.y===.099));
  }
});

test('reversing lateral movement keeps boots on their own side',()=>{
  const {p,update,root}=fixture();
  p.gait=1;
  for(let i=0;i<150;i++){
    p.pos.x+=(i<75?1:-1)*5.2/60;
    p.bob+=Math.PI*5.2/60/1.82;
    update();
    assert.ok(root.children[4].position.x<=-.079);
    assert.ok(root.children[7].position.x>=.079);
  }
});

test('mobile detail budgets restore clothing before the player looks down',()=>{
  const {p}=fixture();
  let previous=0;
  for(const preset of ['mobile-lite','mobile','mobile-high',undefined]){
    const scene=new Group(),body=createBody(scene,null,[],null,preset);
    const meshes=scene.children[0].children;
    const triangles=()=>meshes.reduce((n,m)=>n+Math.min(m.geometry.index.count,m.geometry.drawRange.count)/3,0);
    p.pitch=0;
    body.update(p,1/60);
    const level=triangles();
    p.pitch=-1.3;
    body.update(p,1/60);
    const full=triangles();
    assert.ok(full>previous);
    assert.ok(preset?level<full:level===full);
    previous=full;
    p.pitch=0;
    p.stance=1;
    body.update(p,1/60);
    assert.equal(triangles(),full);
    p.stance=0;
  }
});

test('camera weight follows acceleration, braking and landing without residual drift',()=>{
  for(const hz of [30,60,120]){
    const {p,body}=fixture();
    const frame=()=>body.update(p,1/hz);
    frame();
    let launch=0, brake=0;
    for(let i=0;i<hz;i++){
      p.pos.z-=5.2/hz;
      launch=Math.min(launch,frame().forward);
    }
    for(let i=0;i<hz;i++) brake=Math.max(brake,frame().forward);
    assert.ok(launch<-.01 && brake>.01);
    p.landing=1;
    assert.ok(frame().drop>.02);
    p.landing=0;
    for(let i=0;i<2*hz;i++)frame();
    const m=frame();
    assert.ok(Math.abs(m.drop)+Math.abs(m.forward)+Math.abs(m.roll)<1e-7);
  }
});
