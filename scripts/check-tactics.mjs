// Plays whole waves with a scripted player and reports what the enemies did. Use it to compare two builds.
//   PLAYWRIGHT_PATH=... node scripts/check-tactics.mjs http://127.0.0.1:5274/ http://127.0.0.1:5273/
// ROUNDS=3  WAVES=0,1,3  MODE=standard  PLAYER=fight|hold
// fight: aims at whoever is visible, ducks between bursts and moves between four spots. hold: stands still, never shoots.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const urls = process.argv.slice(2); if (!urls.length) urls.push('http://127.0.0.1:5273/');
const { ROUNDS = 3, WAVES = '0,1,3', PLAYER = 'fight', LIMIT = 240 } = process.env;
const browser = await chromium.launch({ channel: 'chromium', args: ['--mute-audio'] });
async function run(base, wave) {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } }), errors = [], rows = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const raf = requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => window.__hold ? 0 : raf(f);
    let seed = 1; window.reseed = (n) => { seed = n; };
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  });
  await page.goto(base + '?nolock=1&adaptive=0&quality=classic');
  await page.waitForFunction(() => window.__game && !document.querySelector('#btnStart').disabled, null, { timeout: 60000 });
  for (let round = 0; round < +ROUNDS; round++) {
    rows.push(await page.evaluate(async ({ wave, round, PLAYER, LIMIT }) => {
      const g = __game, { P, S } = g; window.__hold = true; reseed(1000 * wave + round + 7);
      const { raycastWorld } = await import(new URL('src/core.js', location.href).href);
      g.startGame(); S.wave = wave - 1; S.interT = .01; g.step(2);
      const spots = [[0, 20], [-7.5, 22], [0, 11], [8, 17]], out = { wave, damage: 0, shots: 0, time: 0, still: 0, behind: 0, exposed: 0, samples: 0, shooters: 0, spread: 0, spreadN: 0, near: 0, moved: 0 };
      let cool = 0, spot = 0, move = 0, last = new Map(), life = [];
      const seen = (e) => { const p = e.group.position, h = e.drone ? 0 : e.motion && e.motion.kneeling() > .5 ? .95 : 1.35; return raycastWorld(P.pos.x, P.pos.y + P.eye, P.pos.z, p.x - P.pos.x, p.y + h - P.pos.y - P.eye, p.z - P.pos.z, g.MAP.colliders) >= 1; };
      P.pos.set(0, 0, 20);
      for (let f = 0; f < LIMIT * 60 && (S.queue.length || S.alive || f < 60); f += 4) { // four steps for each picture
        P.hp = 1e6; P.vel.set(0, 0, 0);
        g.step(4); out.damage += 1e6 - P.hp;
        if (S.interT > 0) break;
        const live = g.enemies.filter((e) => e.alive);
        if (PLAYER === 'fight') {
          if ((move -= 4 / 60) <= 0) { move = 9; spot = (spot + 1) % 4; P.pos.set(spots[spot][0], 0, spots[spot][1]); }
          // A fair shot: 0.55 s to find a target, then a hit chance that falls with distance.
          if ((cool -= 4 / 60) <= 0) {
            const t = live.filter(seen).map((e) => [Math.hypot(e.group.position.x - P.pos.x, e.group.position.z - P.pos.z), e]).sort((a, b) => a[0] - b[0])[0];
            if (t) { cool = .32; if (Math.random() < Math.max(.12, .6 - t[0] / 110)) g.damageEnemy(t[1], 27 * (Math.random() < .12 ? 2.4 : 1), false); } else cool = .55;
          }
        }
        if (f % 16) continue;
        for (const e of live) if (!e.drone) {
          const p = e.group.position, d = Math.hypot(p.x - P.pos.x, p.z - P.pos.z), was = last.get(e); last.set(e, { x: p.x, z: p.z });
          if (d > 60) continue;
          const vis = seen(e); out.samples++; if (vis) out.exposed++; else out.behind++;
          if (d < 12) out.near++;
          if (was && Math.hypot(p.x - was.x, p.z - was.z) > .2) out.moved++;
          if (e.los && e.burst < e.def.burst) out.shooters++;
        }
        const close = live.filter((e) => !e.drone && Math.hypot(e.group.position.x - P.pos.x, e.group.position.z - P.pos.z) < 60);
        if (close.length > 2) { // widest gap between bearings: 360 minus it is the arc the player has to watch
          const b = close.map((e) => Math.atan2(e.group.position.x - P.pos.x, e.group.position.z - P.pos.z)).sort((a, c) => a - c); let gap = b[0] + 2 * Math.PI - b.at(-1);
          for (let i = 1; i < b.length; i++) gap = Math.max(gap, b[i] - b[i - 1]);
          out.spread += 360 - gap * 180 / Math.PI; out.spreadN++;
        }
        out.time = f / 60;
      }
      out.left = S.alive + S.queue.length;
      const n = out.samples || 1;
      return { wave, seconds: +out.time.toFixed(0), left: out.left, damage: Math.round(out.damage), perMinute: Math.round(out.damage / Math.max(1, out.time) * 60), hidden: +(out.behind / n).toFixed(2), moving: +(out.moved / n).toFixed(2), close: +(out.near / n).toFixed(2), arc: Math.round(out.spread / (out.spreadN || 1)) };
    }, { wave, round, PLAYER, LIMIT: +LIMIT }));
  }
  const mean = (k) => rows.reduce((x, r) => x + r[k], 0) / rows.length;
  console.log(base, PLAYER, 'wave', wave + 1, Object.keys(rows[0]).slice(1).map((k) => `${k} ${mean(k).toFixed(k === 'hidden' || k === 'moving' || k === 'close' ? 2 : 0)}`).join('  '));
  if (errors.length) { console.error(errors); process.exitCode = 1; }
  await page.close();
}
try { for (const url of urls) await Promise.all(WAVES.split(',').map((w) => run(url, +w))); } finally { await browser.close(); }
