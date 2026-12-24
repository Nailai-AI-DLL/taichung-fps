import { checkFacing, checkAwareness } from './check-facing.mjs';
// Optional real-WebGL smoke test. See README for the local server and Playwright setup.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { measureMotion, measureHistory } from './check-motion.mjs';
import { checkStance } from './check-stance.mjs';
import { checkViewMotion } from './check-view-motion.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const seconds = Number(process.env.ROUTE_SECONDS || 0);
const url = new URL(process.env.GAME_URL || 'http://127.0.0.1:5273/');
url.searchParams.set('nolock', '1');
url.searchParams.set('adaptive', '0');
url.searchParams.set('quality', 'medium');
const captures = process.env.CAPTURES;
if (captures) mkdirSync(captures, { recursive: true });
const errors = [];
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: {width:1920, height:1080}, deviceScaleFactor:1 });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text());
    if (msg.type() === 'warning') console.warn(msg.text().slice(0,300));
  });
  page.on('requestfailed', req => errors.push(req.url()));
  await page.addInitScript(() => {
    window.__THREE_DEVTOOLS__ = new EventTarget();
    __THREE_DEVTOOLS__.addEventListener('observe', ({detail}) => {
      if (detail.isWebGLRenderer) window.engine = detail;
    });
    // Reproducible simulation and scenery for repeated runs of the same preset.
    let seed = 239;
    Math.random = () => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296);
  });
  async function enter(quality) {
    await page.waitForFunction(q => window.__game?.profile.quality === q && !document.querySelector('#btnStart').disabled, quality);
    const result = await page.evaluate(async () => {
      const g = window.__game;
      const deployMs = performance.now();
      await g.sceneryReady;
      const entries = [...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')];
      const gl = engine.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      return { quality:g.profile.quality, build:document.querySelector('#build').textContent,
        postProcessing:g.postProcessing, floatTargets:engine.capabilities.isWebGL2 && engine.extensions.has('EXT_color_buffer_float'),
        deployMs:Math.round(deployMs), detailMs:Math.round(performance.now()), rig:g.soldierReady() && !!g.fpArms(),
        dedicated:!!g.fpArms()?.pose, joints:g.fpArms()?.mesh.skeleton.bones.length,
        gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), bytes:entries.reduce((n,x)=>n+x.decodedBodySize,0),
        terrain:entries.filter(x=>x.name.includes('/assets/terrain/')).length, environment:!!g.gun.parent.parent.environment };
    });
    console.log(result);
    assert.ok(result.rig);
    assert.equal(result.dedicated,quality!=='classic');
    assert.equal(result.postProcessing,result.floatTargets && (quality==='medium' || quality==='high'));
    if(result.dedicated) assert.equal(result.joints,34);
    assert.equal(result.terrain, quality==='classic' ? 0 : quality==='low' ? 3 : 5);
    if (quality === 'medium') await snap('medium-menu');
    await page.locator('#btnStart').click(); await page.locator('#btnDeploy').click();
    const render=await page.evaluate(()=>{
      __game.step(810);
      const scene=__game.sceneStats?.() || engine.info.render;
      return { sceneCalls:scene.calls, finalCalls:engine.info.render.calls };
    });
    assert.ok(render.sceneCalls>1);
    if(result.postProcessing) assert.ok(render.sceneCalls>render.finalCalls, 'Expected distinct scene and fullscreen counters');
    await page.waitForTimeout(550);
    assert.equal(await page.evaluate(()=>__game.S.mode), 'playing');
    assert.equal(await page.evaluate(()=>engine.getContext().getError()), 0);
    const standing=await page.evaluate(()=>{
      const {P,MAP,gun}=__game;
      return P.pos.x===MAP.playerStart.x && P.pos.z===MAP.playerStart.z &&
        !P.crouch && !P.ads && P.yaw===0 && P.pitch===0 && gun.parent.fov===75;
    });
    assert.ok(standing,'Capture must use the unmodified standing spawn view');
    const weather = await page.evaluate(()=>{
      const scene=__game.gun.parent.parent;
      return [!!scene.getObjectByName('park/falling-leaves')?.count, !!scene.getObjectByName('park/backlit-dust')];
    });
    assert.deepEqual(weather,[quality!=='classic',quality==='high' || quality==='medium']);
  }
  async function snap(name) {
    if (!captures) return;
    await page.screenshot({ path:join(captures,name+'.jpg'), quality:97 });
  }
  async function poses(q) {
    await snap(q+'-spawn');
    for (const [name,x,z,yaw,pitch] of [
      ['street',42,-22,-1.65,-.04],['hall',-9,-29,.25,.26],['theater',0,20,Math.PI,0]
    ]) {
      await page.evaluate(([x,z,yaw,pitch])=>{
        const g=__game;
        g.startGame(); g.step(810);
        g.P.pos.set(x,0,z); g.P.yaw=yaw; g.P.pitch=pitch; g.step(2);
      },[x,z,yaw,pitch]);
      await page.waitForTimeout(550);
      await snap(q+'-'+name);
    }
  }
  async function highDetails() {
    // Stay in the same run so the opening title and radio text stay dismissed.
    await page.keyboard.press('c');
    let crouched=true;
    await page.evaluate(()=>{ __game.P.pitch=-.23; __game.step(30); });
    await snap('high-crouch');
    for (const [name,x,z,yaw,pitch,crouch] of [
      ['high-ground',0,20,.32,-.49,true],
      ['high-puddle',-1.33,18.8,.14,-.53,true],
      ['high-sacks',1.42,15.48,-.76,-.31,true],
      ['high-canopy',-4,15.7,.51,.17,false],
      ['high-skyline',-10,-9,.99,.23,false],
      ['high-civic',-27,-12.9,-.36,.50,false],
      ['high-gallery',-25,-53,0,.55,false],
      ['high-road',45,-20,1.2,-.69,false],
      ['high-cabinet',12.2,9.16,-1.02,-.16,false],
      ['high-container',2,-20,-.98,-.06,false],
      ['high-basket',10.7,22.45,-.77,-.28,false],
      ['high-barrier',1.6,-12.9,.65,-.40,false],
      ['high-block',4.95,2.86,-.71,-.43,false],
      ['high-vehicle',33.65,-21.16,-2.625,-.244,false],
      ['high-bus',48.34,42.62,-2.418,-.095,false],
      ['high-flag',8.45,21.7,-2.98,.77,false],
      ['high-pond',6,-148,.25,-.22,false],
    ]) {
      if (crouched!==crouch) await page.keyboard.press('c');
      crouched=crouch;
      const settled = await page.evaluate(([x,z,yaw,pitch])=>{
        const g=__game;
        g.P.pos.set(x,0,z); g.P.yaw=yaw; g.P.pitch=pitch; g.step(30);
        return { x:g.P.pos.x, z:g.P.pos.z, crouch:g.P.crouch };
      },[x,z,yaw,pitch]);
      // A collision during settling would move the camera off its mark.
      assert.deepEqual(settled,{x,z,crouch});
      await snap(name);
    }
  }
  // Re-develop one frozen frame without changing world geometry or time.
  // A raised eye rejects the water plane. A zero lens scale removes the
  // distance filter. Both effects should measurably affect their own region.
  async function checkOptics() {
    const result = await page.evaluate(()=>{
      const g=__game, gl=engine.getContext();
      if (!g.postProcessing) return null;
      const render=engine.render;
      let quad, lens, ao, graded, grade, resolved, settle;
      g.startGame();
      g.P.pos.set(6,0,-148); g.P.yaw=.25; g.P.pitch=-.22;
      try {
        engine.render=function(mesh,camera) {
          const target=engine.getRenderTarget();
          if(mesh.material?.uniforms?.obscurance?.value===target?.texture && target) ao=target;
          // The fullscreen triangle is reused. Keep the grading material
          // as well as its destination so each trial replays both passes.
          const own=mesh.material?.uniforms;
          if(target && own?.obscurance && own.meter && !own.response) {
            graded=target; grade=mesh.material;
          }
          if(target && own?.historyWeight) { resolved=target; settle=mesh.material; }
          if(!target) { quad=mesh; lens=camera; }
          render.call(this,mesh,camera);
        };
        g.step(10);
      } finally { engine.render=render; }
      const channels=new Uint8Array(ao.width*ao.height*4);
      engine.readRenderTargetPixels(ao,0,0,ao.width,ao.height,channels);
      let contacts=0;
      for(let i=2;i<channels.length;i+=4) if(channels[i]>8) contacts++;
      const u=quad.material.uniforms;
      const w=gl.drawingBufferWidth, h=gl.drawingBufferHeight;
      function sample() {
        const pixels=new Uint8Array(4*w*h);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return pixels;
      }
      let frame=sample();
      const resolve=quad.material;
      const {width:gw,height:gh}=graded, before=new Uint8Array(gw*gh*4);
      engine.readRenderTargetPixels(graded,0,0,gw,gh,before);
      let smoothed=0;
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const j=4*(Math.floor((y+.5)*gh/h)*gw+Math.floor((x+.5)*gw/w));
        if(Math.abs(before[j]-frame[4*(y*w+x)])>3) smoothed++;
      }
      // Leave history out, or it would hide nine tenths of each change.
      function develop() {
        for(const [material,target] of [[grade,graded],[settle,resolved],[resolve,null]]) {
          engine.setRenderTarget(target);
          quad.material=material;
          engine.render(quad,lens);
        }
        return sample();
      }
      const share=settle.uniforms.historyWeight.value;
      settle.uniforms.historyWeight.value=0;
      frame=develop();
      function difference(from,to) {
        const pixels=develop();
        let changed=0;
        for(let i=4*w*Math.floor(h*from);i<4*w*Math.floor(h*to);i+=4) {
          if(Math.abs(pixels[i]-frame[i])>1) changed++;
        }
        return changed;
      }
      const height=u.eyeWorld.value.y, scale=u.lensScale.value;
      try {
        u.eyeWorld.value.y+=4;
        const reflections=difference(.23,.65);
        u.eyeWorld.value.y=height;
        u.lensScale.value=0;
        const focus=difference(.67,1);
        return {reflections,focus,contacts,smoothed,error:gl.getError()};
      } finally {
        u.eyeWorld.value.y=height; u.lensScale.value=scale;
        settle.uniforms.historyWeight.value=share;
        g.startGame(); g.step(1);
      }
    });
    if(!result) return;
    console.log('Optical effects (affected pixels)',result);
    assert.ok(result.reflections>1000 && result.focus>1000 && result.contacts>0 && result.smoothed>1000);
    assert.equal(result.error,0);
  }
  // Read back the tiny HDR meter during this test only. Compare a sudden
  // change of view with the settled reading at the same pitch.
  async function checkExposure() {
    const result=await page.evaluate(()=>{
      const g=__game, gl=engine.getContext(), render=engine.render;
      if (!g.postProcessing) return null;
      const levels=[];
      engine.render=function(mesh,camera) {
        render.call(this,mesh,camera);
        if (!mesh.material?.uniforms?.response) return;
        const {width,height}=this.getRenderTarget();
        const pixels=new Float32Array(width*height*4);
        gl.readPixels(0,0,width,height,gl.RGBA,gl.FLOAT,pixels);
        let sum=0, weight=0;
        for (let i=0;i<pixels.length;i+=4) {
          sum+=pixels[i];
          weight+=pixels[i+1];
        }
        levels.push(+(sum/weight).toFixed(3));
      };
      try {
        g.startGame(); g.S.interT=300;
        g.step(810);
        g.P.pitch=-1;
        g.step(1);
        g.step(30);
        const paused=levels.length;
        g.step(0);
        const extra=levels.length-paused;
        g.P.pitch=1.3;
        g.step(1);
        g.step(30);
        return {levels,extra,error:gl.getError()};
      } finally {
        engine.render=render;
        g.startGame(); g.step(1);
      }
    });
    if (!result) return;
    console.log('Metered log luminance',result);
    assert.equal(result.error,0);
    assert.equal(result.extra,0);
    assert.equal(result.levels.length,5);
    const [start,down,grass,up,sky]=result.levels;
    assert.ok(grass<down && down<=start && grass<=up && up<sky);
    assert.ok(Math.abs(down-start)<.12 && Math.abs(up-grass)<.12);
  }
  // Keep the real colour, camera depth and surface shadows in place.
  // Move only the volume samples in front of or behind every sun blocker.
  async function checkScattering() {
    const result=await page.evaluate(()=>{
      const g=__game, gl=engine.getContext(), render=engine.render;
      if (!g.postProcessing) return null;
      g.startGame();
      g.S.interT=300;
      g.step(810);
      const {drawingBufferWidth:w,drawingBufferHeight:h}=gl;
      // Replay the full-screen passes from one HDR image. Re-rendering
      // the world can change a handful of overlapping geometry samples.
      const passes=[];
      engine.render=function(mesh,camera) {
        if (passes.length || mesh.material?.uniforms?.sunDepth) {
          passes.push({mesh,camera,material:mesh.material,target:this.getRenderTarget()});
        }
        render.call(this,mesh,camera);
      };
      try {
        g.step(0);
      } finally { engine.render=render; }
      const matrix=passes[0].material.uniforms.worldToSun.value.elements;
      const original=matrix[14];
      try {
        function frame(shift) {
          matrix[14]=original+shift;
          for(const {mesh,camera,material,target} of passes) {
            engine.setRenderTarget(target);
            mesh.material=material;
            engine.render(mesh,camera);
          }
          const pixels=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
          return pixels;
        }
        const actual=frame(0), dark=frame(2), clear=frame(-2), repeat=frame(0);
        let lit=0, blocked=0, unstable=0;
        for (let i=0;i<actual.length;i+=4) {
          if (actual[i]-dark[i]>2) ++lit;
          if (clear[i]-actual[i]>2) ++blocked;
          if (actual[i]!==repeat[i]) ++unstable;
        }
        return {lit,blocked,unstable,error:gl.getError()};
      } finally {
        matrix[14]=original;
        engine.setRenderTarget(null);
        g.startGame(); g.step(1);
      }
    });
    if (!result) return;
    console.log('Sunlit air (affected pixels)',result);
    assert.equal(result.error,0);
    assert.ok(result.lit>1000 && result.blocked>1000);
    assert.equal(result.unstable,0);
  }
  async function checkCanopy() {
    const result=await page.evaluate(()=>{
      const g=__game, gl=engine.getContext(), render=engine.render;
      const frames=[];
      // Capture a patch of the light mask around the clearing. Reading the
      // actual attachment catches an empty pass or a broken wind uniform.
      engine.render=function(scene,camera) {
        render.call(this,scene,camera);
        const target=this.getRenderTarget();
        if (target?.texture.name!=='park/canopy') return;
        const pixels=new Uint8Array(256*128*4);
        gl.readPixels(target.width/2-128,target.height/2-64,256,128,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        frames.push(pixels);
      };
      try {
        g.startGame();
        g.step(2);
        g.P.yaw=Math.PI;
        g.step(1,0);
        const frozen=frames.length;
        g.step(45);
        const [a,b]=frames;
        let covered=0, clear=0, changed=0;
        if(a && b) for(let i=0;i<a.length;i+=4) {
          if(a[i]>160) covered++;
          if(a[i]<64) clear++;
          if(Math.abs(a[i]-b[i])>10) changed++;
        }
        return {frozen,frames:frames.length,covered,clear,changed,error:gl.getError()};
      } finally {
        engine.render=render;
        g.startGame(); g.step(1);
      }
    });
    console.log('Canopy transmission',result);
    assert.equal(result.error,0);
    assert.equal(result.frozen,1);
    assert.equal(result.frames,2);
    assert.ok(result.covered>100 && result.clear>100 && result.changed>100);
  }
  async function resizeAndZoom() {
    const original=page.viewportSize();
    for (const [size,zoom] of [[{width:1024,height:768},true],[original,false]]) {
      await page.setViewportSize(size);
      await page.waitForFunction(({width,height})=>{
        const gl=engine.getContext();
        return gl.drawingBufferWidth===width && gl.drawingBufferHeight===height;
      },size);
      const result=await page.evaluate(async zoom=>{
        const g=__game, camera=g.gun.parent, gl=engine.getContext();
        g.P.ads=zoom; g.step(30);
        await new Promise(requestAnimationFrame);
        return { aspect:camera.aspect, fov:camera.fov, screen:engine.getRenderTarget()===null,
          lost:gl.isContextLost(), error:gl.getError() };
      },zoom);
      console.log('Viewport',size,result);
      assert.equal(result.aspect,size.width/size.height);
      assert.ok(zoom ? result.fov>0 && result.fov<75 : Math.abs(result.fov-75)<.15);
      assert.ok(result.screen && !result.lost);
      assert.equal(result.error,0);
    }
  }
  await page.goto(url.href);
  console.log('Chromium',browser.version());
  await enter('medium');
  await poses('medium');
  await checkCanopy();
  await checkScattering();
  await checkExposure();
  const mode = async expected => assert.equal(await page.evaluate(()=>__game.S.mode),expected);
  await page.keyboard.press('b'); await mode('shop');
  await page.keyboard.press('Escape'); await mode('playing');
  await page.keyboard.press('Escape'); await mode('paused');
  const weatherState = () => page.evaluate(async ()=>{
    await new Promise(requestAnimationFrame);
    const scene=__game.gun.parent.parent;
    const leaves=scene.getObjectByName('park/falling-leaves');
    return {
      time:__game.S.time, dust:scene.getObjectByName('park/backlit-dust').material.uniforms.seconds.value,
      flag:scene.getObjectByName('park/flag').geometry.attributes.position.version,
      leaves:leaves.instanceMatrix.version
    };
  });
  const frozen=await weatherState();
  assert.equal(frozen.time,frozen.dust);
  assert.deepEqual(await weatherState(),frozen);
  await page.locator('#btnResume').click(); await mode('playing');
  const resumed=await weatherState();
  assert.equal(resumed.time,resumed.dust);
  assert.ok(resumed.time>frozen.time && resumed.leaves>frozen.leaves && resumed.flag>frozen.flag);
  await checkStance(page);
  await checkViewMotion(page);
  await checkFacing(page);
  await checkAwareness(page);
  const poseTest = await page.evaluate(()=>{
    const g=__game, original=g.fpArms(), mesh=original.mesh, bones=mesh.skeleton.bones;
    g.startGame(); g.S.interT=300;
    const checked=[];
    for (const [i,w] of g.W().entries()) {
      w.owned=true;
      g.switchWeapon(i);
      for (const ads of [false,true,false]) {
        g.P.ads=ads;
        for (const frames of [1,3,6,24]) {
          g.step(frames);
          if (!bones.every(b=>b.matrixWorld.elements.every(Number.isFinite))) throw Error('Invalid bone matrix');
          if (!g.gun.position.toArray().every(Number.isFinite)) throw Error('Invalid view pose');
        }
      }
      if (!original.rig.visible || g.fpArms()!==original || g.P.wi!==i) throw Error('View rig changed');
      checked.push(w.def.id);
    }
    g.startGame(); g.step(1);
    return { views:checked.length, sameRig:g.fpArms()===original, gl:engine.getContext().getError() };
  });
  console.log('First-person pose checks', poseTest);
  assert.deepEqual(poseTest,{views:4,sameRig:true,gl:0});
  const cycles = await page.evaluate(()=>{
    const g=__game, memory=[], info=engine.info;
    // A fullscreen post-processing pass replaces the renderer's last counters.
    const triangles=()=>(g.sceneStats?.() || info.render).triangles;
    function reset() { g.startGame(); g.S.interT=300; g.step(1); }
    function crowd() { for(let i=0;i<14;i++) g.spawnEnemy({type:'rifle',dir:'N'}); g.step(2); }
    // Compare identical simulation instants. The active leaf count changes
    // as leaves settle, independently of actor visibility.
    reset(); g.step(2);
    const empty=triangles();
    g.P.yaw=Math.PI; g.step(1,0);
    const emptyRear=triangles();
    reset(); crowd();
    const front=triangles();
    g.P.yaw=Math.PI; g.step(1,0);
    const rear=triangles();
    reset();
    for(let i=0;i<10;i++) {
      crowd(); reset();
      memory.push({...info.memory});
    }
    return { extraFront:front-empty, extraRear:rear-emptyRear, memory };
  });
  console.log('14 actors and 10 restarts',cycles);
  assert.ok(cycles.extraFront>0 && cycles.extraRear===0);
  assert.deepEqual(cycles.memory.at(-1),cycles.memory[0]);
  async function sample(duration, route) {
    const result=await page.evaluate(async ({duration,route})=>{
      const g=__game, frame=()=>new Promise(requestAnimationFrame), times=[];
      // Camera path through the park, along the adjoining street and past City Hall.
      // Fixed poses measure rendering, not collision or navigation.
      const path=[[0,20,0,0],[0,-9,-.3,0],[0,-21,-1.57,0],[60,-21,-1.57,0],
        [60,-21,.8,.2],[7,-34,.3,.4],[0,-35,Math.PI,0],[0,20,Math.PI,0],[0,20,6.28,0]];
      const setupStart=performance.now();
      g.startGame(); g.S.interT=300;
      if (!route) for (let i=0;i<14;i++) g.spawnEnemy({type:'rifle',dir:'N'});
      g.step(route ? 460 : 812);
      const prepared=performance.now();
      // The first rAF timestamp can predate the end of synchronous preparation.
      // Report both the callback delay and the first interval, which may overlap
      // setup. Neither belongs in the steady-state sample.
      const first=await frame();
      const callbackDelayMs=performance.now()-prepared;
      const second=await frame();
      const begin=await frame();
      let now=begin;
      do {
        if(route){
          const s=(now-begin)/duration*(path.length-1), i=Math.floor(s);
          const [x,z,yaw,pitch]=path[i].map((v,j)=>v+(s-i)*(path[i+1][j]-v));
          g.P.pos.set(x,0,z); g.P.yaw=yaw; g.P.pitch=pitch;
        }
        const next=await frame();
        times.push(next-now); now=next;
      } while(now-begin<duration);
      times.sort((a,b)=>a-b);
      const { calls, triangles }=g.sceneStats?.() || engine.info.render;
      return { quality:g.profile.quality, setupMs:+(prepared-setupStart).toFixed(1), callbackDelayMs:+callbackDelayMs.toFixed(1),
        firstFrameMs:+(second-first).toFixed(1),
        frames:times.length, ms:Math.round(now-begin), fps:+(times.length*1000/(now-begin)).toFixed(1),
        p95:+times[Math.ceil(times.length*.95)-1].toFixed(1), over50:times.filter(t=>t>50).length,
        actors:g.enemies.length, mode:g.S.mode, calls, triangles };
    },{duration,route});
    console.log(route?'camera route':'14 actors',result);
    assert.equal(result.mode,'playing');
    assert.equal(result.actors,route?0:14);
    assert.ok(result.calls>1 && result.triangles>2, 'Expected scene counters before the fullscreen pass');
  }
  await sample(5000,false);
  if(seconds>0) await sample(seconds*1000,true);
  const waves=await page.evaluate(()=>{
    const g=__game, visited=new Set();
    g.startGame();
    for(let i=0;i<550 && g.S.mode==='playing';i++){
      g.step(60);
      if(g.S.wave>=0) visited.add(g.S.wave+1);
      for(const e of g.enemies) if(e.alive) g.damageEnemy(e,10000,false);
    }
    return {visited:[...visited],mode:g.S.mode,kills:g.S.kills};
  });
  console.log('scripted completion',waves);
  assert.deepEqual(waves,{visited:[1,2,3,4,5,6],mode:'won',kills:120});
  for (const q of ['classic','low','high']) {
    await page.evaluate(()=>__game.toMenu());
    // Use the existing quality reload to prove that the control preference
    // survives a full navigation, then restore Hybrid for the pose captures.
    const crouchMode=page.locator('#menu select[data-crouch-mode]');
    if(q==='classic') await crouchMode.selectOption('hold');
    await Promise.all([page.waitForURL(u=>u.searchParams.get('quality')===q),page.locator('#graphics').selectOption(q)]);
    if(q==='classic') {
      await page.waitForFunction(()=>!!window.__game);
      assert.equal(await crouchMode.inputValue(),'hold');
      await crouchMode.selectOption('hybrid');
    }
    await enter(q);
    if(q==='classic') await poses(q);
    else await snap(q+'-spawn');
    if(q==='high') {
      if(captures) await highDetails();
      await checkOptics();
      await checkCanopy();
      await checkScattering();
      await checkExposure();
      const motion=await page.evaluate(measureMotion);
      if(motion) {
        console.log('Slow pan',motion);
        assert.equal(motion.error,0);
        for(const {variation,before,retained} of motion.metrics) {
          // The graded image is not antialiased at all, so part of its contrast is stair steps.
          // Against a supersampled reference the same settings matched the detail of the earlier filter.
          assert.ok(variation>0 && variation<.5*before && retained>.55,'Expected less shimmer without heavy blur');
        }
        const history=await page.evaluate(measureHistory);
        console.log('History contribution (affected pixels)',history);
        assert.equal(history.error,0);
        assert.ok(history.pan.active && history.pan.changed>1000);
        assert.ok(history.fast.active);
        assert.deepEqual(history.cut,{active:false,changed:0});
        assert.ok(history.stopped.active && history.stopped.changed>1000);
        assert.deepEqual(history.restart,{active:false,changed:0});
      }
      await resizeAndZoom();
      await sample(5000,false);
    }
  }
  // Use a separate context to exercise the normal pointer-lock entry point.
  // Deliberately omit all terrain downloads and emulate a WebGL 1-only browser.
  await page.close();
  for (const scenario of ['missing-terrain','missing-character','no-float-targets','webgl1']) {
    const test = await browser.newPage({ viewport: {width:1366,height:768} });
    test.on('pageerror', e => errors.push(String(e)));
    test.on('console', msg => {
      if (msg.type()==='error' && !msg.text().startsWith('Failed to load resource')) errors.push(msg.text());
    });
    if (scenario==='webgl1') {
      await test.addInitScript(()=>{
        const ctx = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type,...args) {
          return type==='webgl2' ? null : ctx.call(this,type,...args);
        };
      });
    } else if (scenario==='no-float-targets') {
      await test.addInitScript(()=>{
        const proto=WebGL2RenderingContext.prototype, extension=proto.getExtension;
        proto.getExtension=function(name) {
          return /^EXT_color_buffer_(half_)?float$/.test(name) ? null : extension.call(this,name);
        };
      });
    } else if (scenario==='missing-character') {
      await test.route('**/assets/models/soldier.glb*', req=>req.abort('failed'));
    } else {
      await test.route('**/assets/terrain/**', req=>req.abort('failed'));
    }
    const target = new URL(url);
    target.searchParams.delete('nolock');
    await test.goto(target.href);
    await test.locator('#btnStart').click(); await test.locator('#btnDeploy').click();
    await test.evaluate(async()=>{ await __game.sceneryReady; __game.step(810); });
    const result = await test.evaluate(()=>({
      quality:__game.profile.quality, mode:__game.S.mode, locked:!!document.pointerLockElement,
      rig:__game.soldierReady(), independent:!!__game.fpArms()?.pose && __game.fpArms().rig.visible,
      postProcessing:__game.postProcessing,
      error:document.querySelector('#game canvas').getContext(
        __game.profile.classic?'webgl':'webgl2').getError(),
    }));
    console.log(scenario,result);
    assert.equal(result.quality,scenario==='webgl1'?'classic':'medium');
    assert.equal(result.rig,scenario==='missing-terrain' || scenario==='no-float-targets');
    if(scenario==='no-float-targets' || scenario==='webgl1') assert.equal(result.postProcessing,false);
    assert.equal(result.independent,scenario!=='webgl1');
    assert.equal(result.mode,'playing');
    assert.equal(result.error,0);
    if (result.locked) {
      await test.evaluate(()=>document.exitPointerLock());
      await test.locator('#btnResume').click();
      await test.waitForFunction(()=>__game.S.mode==='playing');
    }
    await test.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Browser checks passed');
} finally {
  if(errors.length) console.error(errors.slice(0,5));
  await browser.close();
}
