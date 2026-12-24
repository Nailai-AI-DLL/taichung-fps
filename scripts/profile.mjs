// Where a frame goes: CPU time of update and submit, then the GPU cost of the scene with parts hidden.
//   PLAYWRIGHT_PATH=... node scripts/profile.mjs http://127.0.0.1:5273/     QUALITY=high VIEW=squad
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const { QUALITY='high', VIEW='spawn' } = process.env, base = process.argv[2] || 'http://127.0.0.1:5273/';
const browser = await chromium.launch({ channel:'chromium', args:['--mute-audio'] });
try {
  const page = await browser.newPage({ viewport:{width:1600,height:900}, deviceScaleFactor:2 });
  page.on('pageerror', e => console.error(e.message));
  await page.addInitScript(() => { const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => window.__hold ? 0 : raf(f); });
  await page.goto(`${base}?nolock=1&adaptive=0&quality=${QUALITY}`);
  await page.waitForFunction(() => window.__game && !document.querySelector('#btnStart').disabled, null, {timeout:60000});
  const out = await page.evaluate(async name => {
    const g = __game, {P,S,view} = g; await g.sceneryReady; window.__hold = true;
    g.startGame(); S.interT = 1e6;
    P.pos.set(...(name==='street' ? [70,0,-40] : [0,0,20])); P.yaw = name==='street' ? .2 : 0;
    if (name==='squad') for (let i=0;i<14;i++) g.spawnEnemy({type:['rifle','assault','heavy'][i%3],dir:'N'}).group.position.set(-14+i*2.1,0,-6-(i%4)*3);
    const r = view.renderer, gl = r.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);
    const med = a => a.sort((x,y)=>x-y)[a.length>>1], frame = () => { P.hp = 1e6; g.step(1); sync(); };
    const time = (f,n=11) => { const a=[]; for (let i=0;i<n+3;i++) { const t=performance.now(); f(); if(i>2) a.push(performance.now()-t); } return +med(a).toFixed(2); };
    for (let i=0;i<10;i++) frame();
    const rows = {}, base = () => time(frame);
    rows.frame = base();
    const submit = []; for (let i=0;i<15;i++) { P.hp=1e6; const t=performance.now(); g.step(1); submit.push(performance.now()-t); sync(); }
    rows.cpuOnly = +med(submit).toFixed(2);
    const L = g.lighting;
    // Each full-screen pass in the order it is drawn, by leaving it out.
    if (L) {
      const real = r.render, names = []; let skip = '';
      r.render = function(scene,camera) {
        const m = scene.isMesh && scene.material, id = m ? (m.name ||= 'pass'+names.length) : '';
        if (m && !names.includes(id)) names.push(id);
        if (!m || id !== skip) real.call(r,scene,camera);
      };
      frame(); rows.passes = {}; const all = base();
      for (const id of names) { skip = id; rows.passes[id] = +(all-base()).toFixed(2); }
      r.render = real;
    }
    view.renderer.shadowMap.enabled && (r.shadowMap.autoUpdate = false, rows.withoutShadowPass = base(), r.shadowMap.autoUpdate = true);
    const parts = [];
    for (const o of view.scene.children) {
      if (!o.visible || o.isLight || o === view.camera) continue;
      let tris = 0, n = 0; o.traverse(m => { if (m.isMesh) { n++; const c = (m.geometry.index||m.geometry.attributes.position).count/3; tris += c*(m.isInstancedMesh?m.count:1); } });
      parts.push({o, name:o.name||o.type, tris, n});
    }
    const groups = {}; for (const p of parts) (groups[p.name==='Mesh' ? 'mesh '+(p.o.material.customProgramCacheKey?.().slice(-24)||'') : p.name.split('/')[0].replace(/[\d-].*$/,'')] ??= []).push(p);
    rows.after = base();
    rows.hidden = {};
    for (const [k,list] of Object.entries(groups)) {
      for (const p of list) p.o.visible = false;
      const t = base(); for (const p of list) p.o.visible = true;
      rows.hidden[k] = `${t}ms  (${list.length} objects, ${(list.reduce((s,p)=>s+p.tris,0)/1e3).toFixed(0)}k triangles in total)`;
    }
    rows.again = base();
    return rows;
  }, VIEW);
  console.log(QUALITY, VIEW, JSON.stringify(out,null,1));
} finally { await browser.close(); }
