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
