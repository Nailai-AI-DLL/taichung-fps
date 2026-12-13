import assert from 'node:assert/strict';

// Run inputs and fixed steps in one browser task so rAF can't advance a blend
// between samples. Measure relative to the camera, excluding eye height and bob.
export async function checkViewMotion(page) {
  const result=await page.evaluate(()=>{
    const g=window.__game, {P}=g, arms=g.fpArms(), {mesh}=arms;
    const {bones}=mesh.skeleton, camera=g.gun.parent;
    const key=(code,down)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
    const tap=code=>{ key(code,true); key(code,false); };
    function difference(a,b) {
      const max=measure=>Math.max(...a.map((side,i)=>measure(side,b[i])));
      return {
        distance:max((x,y)=>x.at.distanceTo(y.at)),
        angle:max((x,y)=>x.rotation.angleTo(y.rotation)),
        sleeve:max((x,y)=>x.fore.angleTo(y.fore)),
        fold:max((x,y)=>Math.abs(x.fold-y.fold)),
      };
    }
    const folds=[[],[]];
    let previous, span, maxStep=0, maxAngle=0;
    function sample(ticks=1) {
      g.step(ticks);
      if (g.fpArms()!==arms || !arms.rig.visible || !bones.every(b=>b.matrixWorld.elements.every(Number.isFinite)))
        throw Error('Invalid first-person rig at '+g.S.time);
      const weights=mesh.morphTargetInfluences;
      if (weights?.length!==2 || !weights.every(v=>v>=0 && v<=1)) throw Error('Invalid sleeve weights');
      const pose=Object.values(arms.sides).map(({fore,hand},i)=>{
        const wrist=bones[hand], sleeve=bones[fore];
        if (wrist.parent!==sleeve || wrist.position.length()>.01) throw Error('Detached wrist '+i);
        const frame=camera.matrixWorldInverse.clone().multiply(wrist.matrixWorld);
        folds[i].push(weights[i]);
        return {at:wrist.position.clone().setFromMatrixPosition(frame),
          rotation:wrist.quaternion.clone().setFromRotationMatrix(frame),
          fore:sleeve.quaternion.clone(),fold:weights[i]};
      });
      const separation=pose[0].at.distanceTo(pose[1].at);
      span??=separation;
      if (Math.abs(separation-span)>.015) throw Error('Hand separation changed at '+g.S.time);
      if (previous) {
        const {distance,angle,sleeve}=difference(previous,pose);
        maxStep=Math.max(maxStep,distance/ticks);
        maxAngle=Math.max(maxAngle,angle/ticks,sleeve/ticks);
      }
      previous=pose;
      return pose;
    }
    function transition(ticks) {
      sample();
      for (let i=1;i<ticks;i+=4) sample(Math.min(4,ticks-i));
      return previous;
    }
    function restart() {
      g.startGame();
      g.S.interT=300;
      previous=null;
      return sample();
    }
    const idle=restart();
    key('KeyW',true);
    const walk=transition(28);
    tap('KeyC');
    const low=transition(20);
    if (!P.crouch || P.stance<.99 || P.gait<.1) throw Error('Expected crouch walk');
    tap('KeyC');
    const rise=transition(22);
    if (P.crouch || P.stance>.01) throw Error('Expected standing walk');
    key('ShiftLeft',true);
    const sprint=transition(28);
    if (!P.sprinting) throw Error('Expected sprint');
    tap('Space');
    sample();
    if (P.onGround) throw Error('Expected takeoff');
    key('ShiftLeft',false);
    key('KeyW',false);
    const airborne=transition(19);
    if (P.onGround || P.pos.y<=0) throw Error('Expected jump arc');
    transition(11);
    for (let i=0;i<30 && !P.onGround;i++) sample();
    if (!P.onGround || !P.landing) throw Error('Expected landing');
    const impact=transition(5);
    transition(14);
    const settled=sample(72);
    if (P.sprinting || P.landing || !P.onGround) throw Error('Expected recovery');
    tap('KeyC');
    sample(18); // Restart mid-action to expose stale animation state.
    const reset=difference(idle,restart());
    return {maxStep,maxAngle,walk:difference(idle,walk),crouch:difference(walk,low),
      rise:difference(low,rise),sprint:difference(rise,sprint),jump:difference(airborne,settled),
      impact:difference(impact,settled),
      recovery:difference(idle,settled),reset,foldRange:folds.map(f=>Math.max(...f)-Math.min(...f))};
  });
  console.log('First-person movement',result);
  assert.ok(result.maxStep<.06 && result.maxAngle<.24,'Discontinuous arm motion');
  for (const state of ['walk','crouch','rise','jump','impact']) {
    const {distance,angle,sleeve}=result[state];
    assert.ok(distance>.004 || angle>.012 || sleeve>.012,'Missing pose change at '+state);
  }
  assert.ok(result.sprint.distance>.03 || result.sprint.angle>.1,'Sprint too similar to walk');
  assert.ok(result.foldRange.every(range=>range>.01),'Static sleeve');
  assert.ok(result.recovery.distance<.02 && result.recovery.angle<.06,'Residual motion after landing');
  assert.ok(Object.values(result.reset).every(v=>v<1e-6),'Motion state leaked across restart');
}
