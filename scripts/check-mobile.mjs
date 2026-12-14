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
  await page.goto(process.env.GAME_URL || 'http://127.0.0.1:5273/');
  await page.waitForSelector('#rotate');
  const landscape={width:844,height:390};
  await page.setViewportSize(landscape);
  await page.waitForSelector('#btnStart:enabled');
  assert.equal(await page.evaluate(()=>__game.profile.preset),'mobile');
  const tap=id=>page.locator('[data-act="'+id+'"]').tap();
  const mode=m=>page.waitForFunction(value=>__game.S.mode===value,m);
  await page.tap('#btnStart'); await mode('playing');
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
  assert.deepEqual(errors,[]);
  console.log('Mobile touch checks passed');
} finally { await browser.close(); }
