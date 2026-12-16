import assert from 'node:assert/strict';

export async function checkFacing(page) {
  const results=await page.evaluate(()=>{
    const g=__game, rows=[];
    for(const type of ['rifle','assault','heavy']){
      g.startGame();
      g.S.interT=100;
      const e=g.spawnEnemy({type,dir:'N'});
      e.group.position.set(0,0,17);
      e.strafeT=10;
      e.los=true;
      e.losT=10;
      // A player has crossed behind an enemy mid-animation.
      e.group.rotation.y=Math.PI;
      e.aimT=2;
      e.shotT=0;
      const before=e.burst;
      g.step(1);
      const rear=e.burst, ready=e.aimT;
      g.step(16);
      const turning=e.burst;
      g.step(85);
      const resumed=e.shotT>0 || e.pauseT>0;
      rows.push({type,before,rear,ready,turning,resumed});
    }
    g.startGame();
    return rows;
  });
  console.log('Facing regression',results);
  for(const row of results){
    assert.equal(row.rear,row.before);
    assert.equal(row.ready,0);
    assert.equal(row.turning,row.before);
    assert.ok(row.resumed);
  }
}

export async function checkAwareness(page) {
  const state=await page.evaluate(()=>{
    const g=__game;
    g.startGame(); g.S.interT=100;
    const e=g.spawnEnemy({type:'rifle',dir:'N'});
    e.group.position.set(0,0,17); e.group.rotation.y=0;
    g.step(1);
    const seen=e.los;
    g.P.pos.set(0,0,11);
    g.step(1);
    const lost=!e.los && e.memory>0 && e.lastZ===20 && e.aimT===0;
    g.startGame(); g.S.interT=100;
    const d=g.spawnEnemy({type:'drone',dir:'N'});
    d.group.position.set(0,1.5,19);
    g.step(1);
    const marker=document.getElementById('dmgdir');
    const source=marker.textContent, initial=marker.style.transform;
    g.P.yaw=Math.PI/2; g.step(1);
    const turned=marker.style.transform;
    g.startGame();
    return {seen,lost,source,initial,turned,cleared:marker.style.opacity==='0'&&!marker.textContent};
  });
  assert.ok(state.seen && state.lost && state.cleared,JSON.stringify(state));
  assert.match(state.source,/drone.*HP/i);
  assert.notEqual(state.initial,state.turned);
  console.log('Awareness and HUD checks passed');
}
