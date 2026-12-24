import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap } from '../src/map.js';
import { positions } from '../src/positions.js';
import { buildGrid, raycastWorld, resolveCircle, mulberry32, cellIx, GRID_N } from '../src/core.js';
import { rememberedRoutes, moveActor, separateActors, visibleFrom, openGround } from '../src/npc-motion.js';
import { buildCover, shelters, lineFree } from '../src/cover.js';
import { createTactics } from '../src/tactics.js';
import { surfaces } from '../src/effects.js';
import { ENEMY_TYPES, TACTICS } from '../src/config.js';
import { modes } from '../src/difficulty.js';

const MAP = buildMap(), colliders = MAP.colliders, grid = buildGrid(colliders);
const hidden = (n, x, z) => raycastWorld(n.x, n.low ? .8 : 1.45, n.z, x - n.x, 1.5 - (n.low ? .8 : 1.45), z - n.z, colliders) < 1;

// A battle without a screen: the same decisions and collisions as the game, with the shooting reduced to counting.
function battle({ seed = 1, seconds = 60, player = () => ({ x: 0, z: 20 }), spawn, rules = modes.standard, each }) {
  const rand = mulberry32(seed), P = { pos: { x: 0, y: 0, z: 20 }, eye: 1.65 }, S = { rules, queue: [] };
  const tactics = createTactics({ colliders, grid, route: rememberedRoutes(grid), P, S, rand }), enemies = [], cmd = {}, dt = 1 / 30;
  for (const [type, dir, x, z] of spawn) {
    const def = ENEMY_TYPES[type], e = { type, def, alive: true, hp: def.hp, maxHp: def.hp, stuck: 0, strafeT: 0, strafe: 0, burst: def.burst, pauseT: 0, aimT: 0, shotT: 0, blocked: 0, low: 0, group: { position: { x, y: 0, z }, rotation: { y: Math.atan2(-x, 20 - z) } } };
    resolveCircle(e.group.position, .4, 0, 1.7, colliders); tactics.join(e, dir); enemies.push(e);
  }
  for (let f = 0; f < seconds / dt; f++) {
    Object.assign(P.pos, player(f * dt)); resolveCircle(P.pos, .4, 0, 1.7, colliders); tactics.begin(dt, enemies);
    for (const e of enemies) if (e.alive) {
      const p = e.group.position, d = Math.hypot(P.pos.x - p.x, P.pos.z - p.z), was = { ...p };
      e.los = d < e.def.range && visibleFrom(p, e.group.rotation.y, 1.5 - .5 * e.low, P.pos, P.eye, colliders);
      tactics.think(e, dt, e.los, d, cmd); e.low = cmd.kneel ? 1 : 0; let face = cmd.face;
      if (cmd.go) { const x = cmd.x - p.x, z = cmd.z - p.z, l = Math.hypot(x, z); if (l > 1e-3) { const k = Math.min(l, cmd.speed * dt) / l; moveActor(p, x * k, z * k, colliders); face ??= Math.atan2(x, z); } }
      if (face !== null) e.group.rotation.y = face;
      e.blocked = cmd.go && Math.hypot(p.x - was.x, p.z - was.z) < dt * .12 ? e.blocked + dt : 0; if (e.blocked > .45) { e.stuck++; e.blocked = 0; }
      if (cmd.fire && e.los && (e.shotT += dt) > 1.5) { e.shotT = 0; e.ai.fired++; }
      each?.({ e, cmd, t: f * dt, tactics, P, enemies });
    }
    for (let i = 0; i < enemies.length; i++) for (let j = i + 1; j < enemies.length; j++) separateActors(enemies[i].group.position, enemies[j].group.position, colliders);
  }
  return { tactics, enemies };
}
const north = [['rifle', 'N', 0, -100], ['rifle', 'N', 3, -102], ['assault', 'N', -3, -102], ['rifle', 'N', 0, -105]];

test('fighting positions keep clear of older pieces, trees, spawn points and the lane to City Hall', () => {
  const added = MAP.props.filter((p) => p.group !== undefined), older = MAP.props.filter((p) => p.group === undefined);
  assert.ok(added.length > 220 && added.length <= positions().length, `${added.length} pieces`);
  for (const p of added) {
    for (const q of older) assert.ok(Math.abs(q.x - p.x) > (q.w + p.w) / 2 + 1 || Math.abs(q.z - p.z) > (q.d + p.d) / 2 + 1, `${p.type} at ${p.x},${p.z}`);
    for (const t of MAP.trees) assert.ok(Math.abs(t.x - p.x) > p.w / 2 + .5 || Math.abs(t.z - p.z) > p.d / 2 + .5);
    assert.ok(surfaces[p.type], p.type + ' has no bullet impact');
  }
  assert.equal(raycastWorld(0, 1.6, 20, 0, 0, -44, colliders), 1, 'the view north from the command post is blocked');
});

test('the ground has cover: 90% of the park and both squares lies within 9 m of some', () => {
  const cover = colliders.filter((c) => c.kind !== 'bound' && c.kind !== 'tree' && c.maxY >= .9);
  for (const [x0, x1, z0, z1] of [[-60, 60, -11, 40], [-60, 60, -58, -30], [-58, 58, 60, 88]]) {
    const near = [];
    for (let x = x0; x <= x1; x += 4) for (let z = z0; z <= z1; z += 4) near.push(Math.min(...cover.map((c) => Math.hypot(Math.max(c.minX - x, 0, x - c.maxX), Math.max(c.minZ - z, 0, z - c.maxZ)))));
    near.sort((a, b) => a - b); assert.ok(near[Math.floor(near.length * .9)] < 9);
  }
});

test('cover: every node has room to stand and a straight way in', () => {
  const { nodes, near } = buildCover(colliders, grid); assert.ok(nodes.length > 1500);
  for (const n of nodes) {
    const p = resolveCircle({ x: n.x, z: n.z }, .4, 0, 1.7, colliders);
    assert.ok(Math.hypot(p.x - n.x, p.z - n.z) < 1e-6, `node ${n.x},${n.z} is inside something`);
    assert.ok(!grid[cellIx(n.ex) + cellIx(n.ez) * GRID_N] && lineFree(n.x, n.z, n.ex, n.ez, colliders));
    assert.ok(n.low || n.peeks.length);
  }
  const all = nodes.filter((n) => Math.hypot(n.x, n.z - 10) <= 30); assert.equal(near(0, 10, 30).length, all.length);
});

test('routes cut corners only over free ground', () => {
  const route = rememberedRoutes(grid), p = { x: 0, z: -122 }, out = {};
  const plain = { ...route(p, 0, 20, out) }, far = route(p, 0, 20, out, 7);
  assert.ok(Math.hypot(far.x - p.x, far.z - p.z) > Math.hypot(plain.x - p.x, plain.z - p.z)); assert.ok(openGround(grid, p, far));
});

test('a squad advances from cover to cover, shares no place, and never moves all at once', () => {
  const states = {}; let together = 0, samples = 0, shared = 0, exposed = 0, hides = 0;
  battle({ spawn: north, seconds: 70, each: ({ e, enemies, P }) => {
    states[e.ai.state] = (states[e.ai.state] || 0) + 1;
    if (e.ai.state === 'hide' && e.squad.contact?.age < .1) { hides++; if (!hidden(e.ai.node, P.pos.x, P.pos.z)) exposed++; }
    if (e !== enemies[0] || !e.squad.contact) return;
    samples++; if (enemies.every((m) => m.ai.state === 'go')) together++;
    const nodes = enemies.map((m) => m.ai.node).filter(Boolean); if (new Set(nodes).size < nodes.length) shared++;
  } });
  for (const s of ['march', 'go', 'hide', 'peek']) assert.ok(states[s] > 20, `${s}: ${states[s]}`);
  assert.equal(shared, 0); assert.ok(samples > 300); assert.ok(together < samples * .03, `${together} of ${samples}`);
  assert.ok(hides > 50 && exposed < hides * .05, `${exposed} of ${hides} hiding places were open to the player`);
});

test('flanking opens the angle between the two halves of a squad', () => {
  // The same fights with and without the flanking angle, once the squad has had 24 s to get round
  const angle = (flankAngle) => {
    const usual = TACTICS.flankAngle, seen = []; TACTICS.flankAngle = flankAngle;
    try {
      for (let seed = 1; seed <= 8; seed++) {
        let met = null;
        battle({ seed, spawn: north, seconds: 70, each: ({ enemies, P, e, t }) => {
        if (e !== enemies[0] || !e.squad.contact) return;
        met ??= t; if (t - met < 24) return;
        const b = (m) => Math.atan2(m.group.position.x - P.pos.x, m.group.position.z - P.pos.z);
        for (const s of enemies) if (s.ai.role === 'flank') for (const k of enemies) if (k.ai.role === 'base') { const d = b(s) - b(k); seen.push(Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI); }
        } });
      }
    } finally { TACTICS.flankAngle = usual; }
    seen.sort((x, y) => x - y); return seen[seen.length >> 1];
  };
  const on = angle(TACTICS.flankAngle), off = angle(0);
  assert.ok(on > 60 && on > off + 20, `median ${on.toFixed(0)} degrees, ${off.toFixed(0)} without flanking`);
});

test('they keep coming when the player is not in the park, instead of hiding where they see nothing', () => {
  for (const [x, z] of [[-110, -65.5], [100, 100], [60, 100], [-45, -85]]) {
    const near = ([px, pz]) => Math.hypot(px - x, pz - z), dirs = Object.entries(MAP.spawns).sort((a, b) => near(a[1][0]) - near(b[1][0])).slice(0, 2);
    const spawn = dirs.flatMap(([dir, pts]) => Array.from({ length: 4 }, (_, i) => [['rifle', 'rifle', 'assault', 'heavy'][i], dir, pts[0][0] + i * 1.5, pts[0][1]]));
    let blind = 0, n = 0;
    battle({ seed: 3, spawn, seconds: 110, player: () => ({ x, z }), each: ({ e, t }) => { if (t > 60) { n++; if (e.ai.unseen > 25) blind++; } } });
    assert.ok(blind < n * .15, `at ${x},${z} soldiers were blind ${(blind / n * 100).toFixed(0)}% of the time`);
  }
});

test('only soldiers who can see the player hold a place to fire in the open', () => {
  let worst = 0; const since = new Map();
  battle({ seed: 2, spawn: [['heavy', 'N', 0, -20], ['heavy', 'E', 45, 5], ['rifle', 'N', 4, -25]], seconds: 50, player: (t) => t < 15 ? { x: 0, z: 20 } : { x: -45, z: -85 }, each: ({ e, t }) => {
    if (e.ai.state !== 'fight' || !e.ai.token || e.los) since.set(e, t); else worst = Math.max(worst, t - since.get(e));
  } });
  assert.ok(worst < 1.5, `held for ${worst.toFixed(1)} s without a target`);
});

test('a dead soldier frees his cover, a wounded one falls back once, and nearby squads pass on a sighting', () => {
  let freed = false, back = null, told = false;
  battle({ seed: 6, spawn: [...north.map(([t, d, x, z]) => [t, d, x, z + 75]), ['rifle', 'E', 38, -32], ['rifle', 'E', 40, -34]], seconds: 30, each: ({ e, enemies, tactics, P }) => {
    const far = enemies[4]; if (!far.los && enemies.slice(0, 4).some((m) => m.los) && far.squad.contact) told = true;
    if (!freed && e.ai.state === 'hide' && e.ai.node) { const n = e.ai.node; assert.equal(n.owner, e); e.alive = false; tactics.drop(e); assert.equal(n.owner, null); freed = true; return; }
    if (freed && !back && e.squad.contact && e.type === 'rifle' && e.squad.members.length > 1) {
      const p = e.group.position; e.hp = 20; tactics.hurt(e); if (e.ai.fellBack) back = e; else e.ai.retry = Math.hypot(p.x - P.pos.x, p.z - P.pos.z);
    }
  } });
  assert.ok(freed && back && told, JSON.stringify({ freed, back: !!back, told }));
});

test('no more soldiers aim from cover at once than the difficulty allows', () => {
  const spawn = ['N', 'E', 'W'].flatMap((dir, i) => Array.from({ length: 4 }, (_, k) => ['rifle', dir, [0, 45, -45][i] + k * 2, [-35, 5, 5][i]]));
  for (const rules of Object.values(modes)) {
    let most = 0; battle({ spawn, rules, seconds: 25, each: ({ enemies }) => { most = Math.max(most, enemies.filter((m) => m.ai.token).length); } });
    assert.ok(most > 0 && most <= rules.shooters, `${rules.name}: ${most}`);
  }
});

test('they lose a player who slips away, search, and do not know where he went', () => {
  let searched = 0, guess = Infinity, lost = 0;
  // In view for 20 s, then gone to the far side of City Hall without a sound
  battle({ seed: 4, spawn: [['rifle', 'N', 0, -20], ['rifle', 'N', 4, -22], ['assault', 'N', -4, -22]], seconds: 36, player: (t) => t < 20 ? { x: 0, z: 20 } : { x: -110, z: -65.5 }, each: ({ e, t }) => {
    if (e.ai.state === 'search') searched++;
    if (t > 21 && t < 34 && e.squad.contact) { lost = Math.max(lost, e.squad.contact.age); guess = Math.min(guess, Math.hypot(e.squad.contact.x + 110, e.squad.contact.z + 65.5)); }
  } });
  assert.ok(searched > 20, `searched ${searched}`); assert.ok(lost > 6); assert.ok(guess > 60, `the squad guessed within ${guess} m`);
});

test('gunfire gives a rough direction, near misses pin, and a grenade scatters them', () => {
  const { tactics, enemies } = battle({ spawn: north.map(([t, d, x]) => [t, d, x, -60]), seconds: .1 }), e = enemies[0], p = e.group.position;
  assert.equal(e.squad.contact, null); tactics.noise(0, 20, TACTICS.gunshot);
  assert.ok(e.squad.contact && Math.hypot(e.squad.contact.x, e.squad.contact.z - 20) < 80 * TACTICS.hearingError * 1.5);
  const d = Math.hypot(p.x, p.z - 20), dir = { x: p.x / d, y: 0, z: (p.z - 20) / d }; tactics.passed({ x: .8, y: 1.2, z: 20 }, dir, 200); assert.ok(e.ai.pin > 0);
  const pin = e.ai.pin;
  tactics.passed({ x: 0, y: 1.2, z: 20 }, { x: 1, y: 0, z: 0 }, 200); assert.equal(e.ai.pin, pin, 'a shot the other way pinned him');
  for (let i = 0; i < 90; i++) tactics.grenade(p.x + 1, p.z, 1); assert.equal(e.ai.state, 'evade');
});

test('nobody stays stuck between the new obstacles', () => {
  for (const seed of [9, 10, 11]) {
  const spawn = Object.entries(MAP.spawns).flatMap(([dir, pts]) => pts.map(([x, z], i) => [i % 2 ? 'rifle' : 'assault', dir, x, z])), last = new Map(); let worst = 0, name = '';
  const { enemies } = battle({ seed, spawn, seconds: 100, each: ({ e, cmd, t }) => {
    const p = e.group.position, l = last.get(e); if (!l || !cmd.go || Math.hypot(p.x - l.x, p.z - l.z) > .5) last.set(e, { x: p.x, z: p.z, t }); else if (t - l.t > worst) { worst = t - l.t; name = `${e.ai.state} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`; }
  } });
  assert.ok(worst < 4, `${worst.toFixed(1)} s, ${name}`);
  for (const e of enemies) { const p = e.group.position; assert.ok(Math.hypot(p.x, p.z - 20) < 75, `${e.type} is still at ${p.x.toFixed(0)},${p.z.toFixed(0)}`); }
  }
});
