// Soldiers in the running game: hit boxes while kneeling, visible corpses, CLASSIC materials, missing kit.
//   PLAYWRIGHT_PATH=... GAME_URL=http://127.0.0.1:5273/ node scripts/check-soldiers.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const base = process.env.GAME_URL || 'http://127.0.0.1:5273/';
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] });
async function open(quality, block) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => { const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => window.__hold ? 0 : raf(f); });
  if (block) await page.route('**/soldier-gear.glb*', r => r.abort());
  await page.goto(`${base}?nolock=1&adaptive=0&quality=${quality}`);
  await page.waitForFunction(() => window.__game && !document.querySelector('#btnStart').disabled, null, { timeout: 40000 });
  await page.evaluate(() => { const g = __game; window.__hold = true; g.startGame(); g.S.interT = 1e6; g.P.hp = 1e9; g.step(2); });
  return { page, errors };
}
async function kneeling(quality) {
  const { page, errors } = await open(quality);
  const r = await page.evaluate(() => {
    const g = __game, out = [];
    for (const type of ['rifle', 'assault', 'heavy']) {
      const e = g.spawnEnemy({ type, dir: 'N' }), p = e.group.position, hold = () => {
        // Hold him behind an imaginary low wall
        Object.assign(e.ai, { state: 'hide', kept: 0, wait: 9, node: { x: p.x, z: p.z, ex: p.x, ez: p.z, nx: 0, nz: 1, h: 1, low: true, peeks: [] } }); e.squad.contact = { x: 0, z: 20, age: 0 }; e.blocked = 0;
      };
      const before = e.hit.map(m => m.position.toArray());
      for (let i = 0; i < 90; i++) { hold(); g.step(1); }
      e.group.updateMatrixWorld(true);
      const at = o => o.matrixWorld.elements.slice(12, 15), bone = at(e.body.getObjectByName('mixamorigHead'));
      const gap = Math.hypot(...at(e.headParts[0]).map((v, i) => v - bone[i])), kneel = e.motion.kneeling();
      e.squad.contact = null; e.ai.node = null; e.ai.state = 'march'; for (let i = 0; i < 90; i++) g.step(1);
      const back = Math.max(...e.hit.map((m, i) => Math.max(Math.abs(m.position.x - before[i][0]), Math.abs(m.position.y - before[i][1]))));
      const maps = []; e.body.traverse(o => { if (o.isSkinnedMesh) maps.push(!!o.material.normalMap); });
      g.damageEnemy(e, 9999, false, { x: 1, y: 1, z: 0, blast: true }); g.step(30);
      const culled = []; e.body.traverse(o => { if (o.isSkinnedMesh) culled.push(o.frustumCulled); });
      out.push({ type, kneel, gap, back, maps, culled });
    }
    return out;
  });
  console.log(quality, JSON.stringify(r));
  for (const e of r) {
    assert.equal(e.kneel, 1, 'did not kneel'); assert.ok(e.gap < .12, `head box ${e.gap}`); assert.ok(e.back < 1e-9, `boxes not restored ${e.back}`);
    assert.deepEqual(e.maps, Array(2).fill(quality !== 'classic')); assert.deepEqual(e.culled, [false, false]);
  }
  assert.deepEqual(errors, []); await page.close();
}
async function withoutKit() {
  const { page, errors } = await open('low', true);
  const meshes = await page.evaluate(() => { const e = __game.spawnEnemy({ type: 'heavy', dir: 'N' }); let n = 0; e.body.traverse(o => { if (o.isSkinnedMesh) n++; }); __game.step(10); return n; });
  assert.equal(meshes, 1); assert.deepEqual(errors, []); await page.close();
}
try { await kneeling('low'); await kneeling('classic'); await withoutKit(); console.log('Soldier checks passed'); }
finally { await browser.close(); }
