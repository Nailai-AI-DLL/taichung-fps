// Chromium mobile viewport and native touch events. Run with the desktop suite's server.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium,webkit}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const safari=process.env.ENGINE==='webkit';
const browser=safari?await webkit.launch():await chromium.launch({channel:'chromium',args:['--mute-audio']});
try {
  const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:844},deviceScaleFactor:2});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,200))});
  if(!safari) {
    // Chromium sometimes drops the context's touch emulation, and the game then starts in desktop mode.
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  }
  await page.goto(process.env.GAME_URL || 'http://127.0.0.1:5273/');
  assert.ok(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints>0),'Touch emulation is off, so this run says nothing about the game');
  await page.waitForSelector('#rotate');
  const landscape={width:844,height:390};
  await page.setViewportSize(landscape);
  await page.waitForSelector('#btnStart:enabled');
  assert.equal(await page.evaluate(()=>__game.profile.preset),'mobile');
  // The page must hand out the light rifle and the small maps, not only ship them.
  const arms=await page.evaluate(async()=>{
    const g=__game; await g.assetsReady; await g.soldierReady;
    let largest=0, triangles=0;
    g.gun.traverse(o=>{for(const m of [o.material].flat()) for(const t of Object.values(m||{})) if(t?.isTexture) largest=Math.max(largest,t.source.data?.width||0);});
    g.spawnEnemy({type:'rifle',dir:'N'}); const e=g.enemies.pop();
    e.handGun.traverse(o=>{if(o.isMesh) triangles+=o.geometry.index.count/3;});
    e.group.removeFromParent();
    return {largest,triangles,light:!!g.gun.getObjectByName('lod')};
  });
  assert.ok(arms.largest===1024 && arms.triangles>0 && arms.triangles<=6000 && !arms.light,JSON.stringify(arms));
  const openControls=()=>page.tap('#menu [data-controls]');
  const assertLayout=async n=>{
    await page.tap('[data-count="'+n+'"]');
    await page.tap('#layoutEdit');
    assert.ok(await page.isEnabled('#editDone'),'Preset overlap '+n);
    await page.tap('#editDone');
  };
  await openControls();
  for (const fingers of [2,3,4]) await assertLayout(fingers);
  await page.tap('[data-side="left"]');
  await page.tap('#layoutEdit');
  const jump=page.locator('[data-act=jump]');
  const rect=await jump.boundingBox();
  assert.ok(rect.x<landscape.width/2);
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(156,180,{steps:6});
  await page.mouse.up();
  assert.equal(await page.textContent('#chosen'),'Jump');
  await page.locator('#t-size').fill('120');
  await page.locator('#t-opacity').fill('45');
  await page.tap('#editDone');
  await page.tap('#touchSave');
  await page.reload();
  await page.waitForSelector('#btnStart:enabled');
  await openControls();
  await page.tap('#layoutEdit');
  const moved=await jump.boundingBox();
  assert.ok(Math.abs(moved.x+moved.width/2-156)<2 && moved.width>rect.width);
  assert.equal(await jump.evaluate(el=>getComputedStyle(el).opacity),'0.45');
  await page.tap('#editDone');
  await page.tap('#touchReset');
  await page.tap('#touchCancel');
  await openControls();
  assert.equal(await page.getAttribute('[data-side="left"]','aria-pressed'),'true');
  await page.tap('#touchReset');
  await page.tap('#touchSave');
  const tap=id=>page.locator('[data-act="'+id+'"]').tap();
  const mode=m=>page.waitForFunction(value=>__game.S.mode===value,m);
  await page.tap('#btnStart'); await page.tap('#btnDeploy'); await page.tap('#guideGo'); await mode('playing');
  await page.evaluate(()=>__game.S.interT=90);
  if (!safari) {
    const cdp=await page.context().newCDPSession(page);
    const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const a={x:120,y:270,id:1}, b={x:440,y:160,id:2};
    await send('touchStart',a);
    await send('touchStart',a,b);
    a.y-=52; b.x+=64;
    await send('touchMove',a,b);
    await page.waitForFunction(()=>__game.P.sprinting && __game.P.pos.z<19.9 && __game.P.yaw<-.05);
    await send('touchEnd',b);
    assert.ok(await page.evaluate(()=>__game.P.sprinting));
    await send('touchCancel');
    await page.waitForFunction(()=>!__game.P.sprinting);
  }
  await tap('low'); await page.waitForFunction(()=>__game.P.stance>.95);
  await tap('jump'); await page.waitForFunction(()=>!__game.P.onGround);
  await page.waitForFunction(()=>__game.P.onGround&&!__game.P.crouch);
  await tap('aim'); assert.ok(await page.evaluate(()=>__game.P.ads));
  await tap('pause'); await mode('paused');
  await page.tap('#btnResume'); await mode('playing');
  assert.ok(await page.evaluate(()=>!__game.P.ads));
  await tap('buy'); await mode('shop');
  await page.tap('#btnShopClose'); await mode('playing');
  await page.setViewportSize({width:375,height:667});
  await mode('paused');
  await page.setViewportSize({width:667,height:375});
  await page.tap('#btnResume'); await mode('playing');
  await tap('fire'); await page.waitForFunction(()=>__game.S.shots>0);
  await tap('reload');
  await tap('grenade'); await tap('swap');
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
  await page.tap('#btnRestart'); await mode('playing');
  await tap('pause'); await page.tap('#btnMenu'); await mode('menu');
  await openControls();
  await page.tap('[data-count="4"]');
  await page.tap('[data-side="left"]');
  await page.tap('#touchSave');
  await page.tap('#btnStart'); await page.tap('#btnDeploy');
  await mode('playing'); // first-run guide should stay dismissed
  if(!safari){
    const client=await page.context().newCDPSession(page);
    const contact=async(id,key)=>{
      const r=await page.locator('[data-act="'+key+'"]').boundingBox();
      return {id,x:r.x+r.width/2,y:r.y+r.height/2};
    };
    const points=[{id:1,x:535,y:240},{id:2,x:270,y:150},await contact(3,'aim'),await contact(4,'fire')];
    for(let i=1;i<=4;i++) await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:points.slice(0,i)});
    points[0].y-=38;
    points[1].x+=30;
    await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:points});
    await page.waitForFunction(()=>__game.P.pos.z<19.9 && __game.P.yaw<0 && __game.P.ads && __game.S.shots>0);
    await client.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
    console.log('Four simultaneous touches passed');
  }
  assert.deepEqual(errors,[]);
  console.log('Mobile touch checks passed');
} finally { await browser.close(); }
