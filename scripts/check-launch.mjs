// Requires a secure origin or localhost serving the entire public game.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const browser=await chromium.launch({channel:'chromium',args:['--mute-audio']});
const url=process.env.GAME_URL||'http://127.0.0.1:5273/';
const mobile={viewport:{width:844,height:390},isMobile:true,hasTouch:true};
// Chromium sometimes drops the context's touch emulation, and the game then starts in desktop mode.
async function touch(page){
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
}
const coarse=page=>page.evaluate(()=>matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints>0);
try {
  const context=await browser.newContext(mobile);
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await touch(page);
  await page.goto(url);
  assert.ok(await coarse(page),'Touch emulation is off, so this run says nothing about the game');
  await page.waitForSelector('#btnStart:enabled');
  assert.equal(await page.locator('#loadMeter').getAttribute('value'),'100');
  await page.waitForFunction(()=>navigator.serviceWorker.controller && document.querySelector('#appStatus').textContent==='OFFLINE READY');
  const cdp=await context.newCDPSession(page);
  const result=await cdp.send('Page.getAppManifest');
  assert.deepEqual(result.errors.filter(err=>err.critical),[]);
  assert.equal(JSON.parse(result.data).name,'The Last Block');
  await page.tap('#menu [data-full]');
  await page.waitForFunction(()=>!!document.fullscreenElement);
  await page.tap('#menu [data-full]');
  await page.waitForFunction(()=>!document.fullscreenElement);
  await context.setOffline(true);
  await page.goto(new URL('?quality=mobile-lite',url).href);
  await page.waitForSelector('#btnStart:enabled');
  await page.tap('#btnStart'); await page.tap('#btnDeploy');
  await page.tap('#guideGo');
  await page.waitForFunction(()=>__game.S.mode==='playing' && __game.profile.preset==='mobile-lite');
  assert.deepEqual(errors,[]);
  console.log('Manifest, fullscreen and offline deployment passed');
  await context.close();

  // Simulate the in-app browser marker without relying on a live social post.
  const app=await browser.newPage({...mobile,userAgent:'Mozilla/5.0 Mobile TwitterAndroid'});
  await touch(app);
  await app.goto(url);
  assert.ok(await coarse(app),'Touch emulation is off, so this run says nothing about the game');
  await app.waitForSelector('#appHelp');
  assert.equal(await app.textContent('#helpTitle'),'Playing inside X');
  await app.tap('#helpContinue');
  await app.evaluate(()=>{window.installOffer=null;});
  await app.tap('#menu [data-install]');
  assert.equal(await app.textContent('#helpTitle'),'Install game');
  await app.tap('#helpClose');
  await app.tap('#btnStart'); await app.tap('#btnDeploy'); await app.tap('#guideGo');
  await app.waitForFunction(()=>__game.S.mode==='playing');
  console.log('X hint, install fallback and continue passed');
}finally{await browser.close();}
