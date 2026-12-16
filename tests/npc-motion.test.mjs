import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleFrom, moveActor, separateActors, rememberedRoutes } from '../src/npc-motion.js';
import { buildGrid } from '../src/core.js';

const wall={minX:-3,maxX:3,minZ:2,maxZ:2.05,minY:0,maxY:2};
const p={x:0,y:0,z:0}, front={x:0,y:0,z:4};
test('NPC visibility respects facing, obstruction and player height',()=>{
  const see=(yaw,walls,height=1.65)=>visibleFrom(p,yaw,1.5,front,height,walls);
  assert.ok(see(0,[]));
  assert.ok(!see(Math.PI,[]));
  assert.ok(!see(Math.PI/2,[]));
  assert.ok(!see(0,[wall]));
  const low=[{...wall,maxY:1.3}];
  assert.ok(see(0,low));
  assert.ok(!see(0,low,1));
});
test('large moves slide along thin walls instead of crossing',()=>{
  const at={...p};
  moveActor(at,1,4,[wall]);
  assert.ok(at.z<=1.601 && at.x>.99);
});
test('overlapping actors separate without pushing one into a wall',()=>{
  const a={x:0,z:1.55},b={x:0,z:1.58};
  for(let i=0;i<12;i++) separateActors(a,b,[wall]);
  assert.ok(b.z<=1.601 && b.z-a.z>.89);
  const c={...a};
  separateActors(c,a,[]);
  assert.ok(Math.abs(c.x-a.x)>.89);
});
test('remembered paths route around walls and keep cell targets independent',()=>{
  const route=rememberedRoutes(buildGrid([wall]));
  const start={x:1,z:-3};
  const first=route(start,1,9,{});
  assert.notDeepEqual(first,route(start,1,-11,{}));
  assert.deepEqual(first,route(start,1,9,{}));
});
