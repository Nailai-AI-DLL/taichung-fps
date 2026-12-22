// Frame cost of one or more builds, measured in alternation so that heat and background load affect all of them alike.
//   PLAYWRIGHT_PATH=... node scripts/bench.mjs http://127.0.0.1:5274/ http://127.0.0.1:5273/
// QUALITY=medium,high  ROUNDS=3  WIDTH=1600 HEIGHT=900 DPR=2
// Each frame waits for the GPU through a one-pixel readback. Compare builds with it; it is not the frame rate players see.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const urls = process.argv.slice(2);
if (!urls.length) urls.push('http://127.0.0.1:5273/');
const { QUALITY='medium,high', ROUNDS=3, WIDTH=1600, HEIGHT=900, DPR=2 } = process.env;
const median = a => a.sort((x,y)=>x-y)[a.length>>1];
const browser = await chromium.launch({ channel:'chromium', args:['--mute-audio'] });
try {
  for (const quality of QUALITY.split(',')) {
    const pages = [];
    for (const base of urls) {
      const page = await browser.newPage({ viewport:{width:+WIDTH,height:+HEIGHT}, deviceScaleFactor:+DPR });
      // The page's own loop would compete with the measured frames.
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
        const g = __game, {P,S} = g;
        await g.sceneryReady;
        window.__hold = true;
        g.startGame(); S.interT = 1e6; g.step(5);
        const gl = document.querySelector('#game canvas').getContext('webgl2'), px = new Uint8Array(4);
        window.view = (name) => {
          S.mode = 'playing';
          for (const e of g.enemies) if (e.alive) g.damageEnemy(e,1e6,false);
          for (let i=0;i<20;i++) { P.hp = 1e6; g.step(1,.5); }
          P.pos.set(...(name==='street' ? [70,0,-40] : [0,0,20])); P.vel.set(0,0,0); P.yaw = name==='street' ? .2 : 0; P.pitch = 0;
          if (name==='fourteen') for (let i=0;i<14;i++) {
            const e = g.spawnEnemy({type:['rifle','assault','heavy'][i%3],dir:'N'});
            e.group.position.set(-14+i*2.1,0,-6-(i%4)*3);
          }
        };
        window.sample = n => {
          const a = [];
          for (let i=0;i<n+5;i++) {
            P.hp = 1e6;
            const t = performance.now();
            g.step(1); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
            if (i>4) a.push(performance.now()-t);
          }
          return a;
        };
        window.info = `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`;
      });
      pages.push(page);
    }
    const rows = urls.map(() => ({}));
    for (const name of ['spawn','street','fourteen']) {
      for (const page of pages) await page.evaluate(n => view(n), name);
      const samples = urls.map(() => []);
      for (let r=0;r<+ROUNDS;r++) for (const [i,page] of pages.entries()) samples[i].push(...await page.evaluate(() => sample(25)));
      samples.forEach((a,i) => { rows[i][name] = +median(a).toFixed(1); });
    }
    for (const [i,page] of pages.entries()) {
      console.log(quality, urls[i], await page.evaluate(() => `${info} calls ${__game.sceneStats().calls} tris ${__game.sceneStats().triangles}`), rows[i]);
      await page.close();
    }
  }
} finally { await browser.close(); }
