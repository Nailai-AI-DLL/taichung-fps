// Screenshots from fixed viewpoints, with the frame cost and download size of each quality.
//   PLAYWRIGHT_PATH=... node scripts/views.mjs http://127.0.0.1:5273/ out-dir
// QUALITY=high  ONLY=spawn,street  WIDTH=1600 HEIGHT=900 DPR=1  SAMPLES=40
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const [base='http://127.0.0.1:5273/', out='.'] = process.argv.slice(2);
const { QUALITY='high', ONLY='', WIDTH=1600, HEIGHT=900, DPR=1, SAMPLES=40 } = process.env;
// x, z, yaw (0 faces north, towards city hall), pitch
export const VIEWS = {
  spawn:    [0, 20, 0, 0],
  avenue:   [30, -20, 1.45, 0],
  street:   [70, -40, .2, 0],
  boulevard:[-20, -122, -1.3, .03],
  south:    [-8, 52, 2.6, .05],
  squad:    [0, 20, 0, 0],
};
const median = a => a.sort((x,y)=>x-y)[a.length>>1];
mkdirSync(out, { recursive:true });
const browser = await chromium.launch({ channel:'chromium', args:['--mute-audio'] });
let failed = false;
try {
  for (const quality of QUALITY.split(',')) {
    const page = await browser.newPage({ viewport:{width:+WIDTH,height:+HEIGHT}, deviceScaleFactor:+DPR });
    let bytes = 0;
    page.on('response', async r => { try { bytes += (await r.body()).length; } catch {} });
    page.on('pageerror', e => { failed = true; console.error('page error:', e.message); });
    page.on('console', m => { if (m.type()==='error') { failed = true; console.error('console:', m.text()); } });
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = f => window.__hold ? 0 : raf(f);
      let seed = 239;
      Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    });
    const url = new URL(base);
    for (const [k,v] of Object.entries({nolock:1,adaptive:0,quality})) url.searchParams.set(k,v);
    await page.goto(url.href);
    await page.waitForFunction(() => window.__game && !document.querySelector('#btnStart').disabled, null, {timeout:60000});
    await page.evaluate(async () => {
      const g = __game; await g.sceneryReady; window.__hold = true;
      g.startGame(); g.S.interT = 1e6; g.step(5);
    });
    const rows = {};
    for (const [name,[x,z,yaw,pitch]] of Object.entries(VIEWS)) {
      if (ONLY && !ONLY.split(',').includes(name)) continue;
      const times = await page.evaluate(({x,z,yaw,pitch,name,n}) => {
        const g = __game, {P,S} = g, gl = document.querySelector('#game canvas').getContext('webgl2'), px = new Uint8Array(4);
        for (const e of g.enemies) if (e.alive) g.damageEnemy(e,1e6,false);
        for (let i=0;i<20;i++) { P.hp = 1e6; g.step(1,.5); }
        S.mode = 'playing';
        P.pos.set(x,0,z); P.vel.set(0,0,0); P.yaw = yaw; P.pitch = pitch;
        if (name==='squad') for (let i=0;i<14;i++) {
          const e = g.spawnEnemy({type:['rifle','assault','heavy'][i%3],dir:'N'});
          e.group.position.set(-14+i*2.1,0,-6-(i%4)*3);
        }
        const a = [];
        for (let i=0;i<n+8;i++) {
          P.hp = 1e6; const t = performance.now();
          g.step(1); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
          if (i>7) a.push(performance.now()-t);
        }
        return a;
      }, {x,z,yaw,pitch,name,n:+SAMPLES});
      const stats = await page.evaluate(() => { const s = __game.sceneStats(); return [s.calls,s.triangles]; });
      rows[name] = `${median(times).toFixed(1)}ms ${stats[0]}c ${(stats[1]/1e6).toFixed(2)}M`;
      // The canvas is read in the task that drew it: nothing presents while the loop is held.
      const jpg = await page.evaluate(() => { __game.step(1); return document.querySelector('#game canvas').toDataURL('image/jpeg',.9); });
      const { writeFileSync } = await import('node:fs');
      writeFileSync(`${out}/${quality}-${name}.jpg`, Buffer.from(jpg.split(',')[1],'base64'));
    }
    console.log(quality, `${(bytes/1e6).toFixed(1)} MB`, JSON.stringify(rows,null,1));
    await page.close();
  }
} finally { await browser.close(); }
if (failed) process.exitCode = 1;
