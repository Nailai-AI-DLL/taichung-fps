// How enemy soldiers think: squads that share what they know, take cover, cover each other, go round the side, search
// and pull back. Decisions only: enemies.js moves, turns, animates and shoots. No three.js or DOM.
import { buildCover, shelters, lineFree } from './cover.js';
import { raycastWorld, cellIx, cellCenter, nearestFree, GRID_N } from './core.js';
import { TACTICS as T } from './config.js';

const { hypot, atan2, sin, cos, PI, max, min, abs } = Math;
const wrap = (a) => atan2(sin(a), cos(a));

export function createTactics({ colliders, grid, route, P, S, rand = Math.random }) {
  const cover = buildCover(colliders, grid), squads = [], list = [], step = { x: 0, z: 0 };
  let shooters = 0, picks = 0, count = 0, sectorT = 0, clock = 0, everyone = 0;
  const sector = { x: 0, z: 0 };
  const at = (e) => e.group.position;
  const far = (a, x, z) => hypot(a.x - x, a.z - z);
  const between = (a, b) => a + rand() * (b - a);

  // ---------------------------------------------------------------- squads
  function join(e, dir) {
    let q = squads.find((s) => s.dir === dir && s.members.length < T.squad && clock - s.born < T.formUp && s.members.every((m) => m.alive));
    if (!q) {
      // Each new squad comes in on its own bearing, so that attacks from one street still arrive from several sides.
      q = { id: count, dir, side: count % 2 ? 1 : -1, bearing: [0, .75, -.75, 1.3, -1.3][count % 5], born: clock, members: [], contact: null, planT: 0, searched: new Set() };
      count++; squads.push(q);
    }
    q.members.push(e); e.squad = q;
    e.ai = { state: 'march', t: 0, role: 'base', node: null, goal: null, from: null, peek: null, wait: 0, fired: 0, peeks: 0, blind: 0, pin: 0, token: false, limit: 1, fellBack: false, via: false, noNode: 0, unseen: 0 };
  }
  function drop(e) { release(e); if (e.squad) e.squad.members = e.squad.members.filter((m) => m !== e); }
  function release(e) { const a = e.ai; if (a?.node) { a.node.owner = null; a.node = null; } }
  function clear() { for (const n of cover.nodes) n.owner = null; squads.length = 0; sectorT = clock = count = 0; }

  function tell(q, x, z, age, sure = false) {
    if (q.contact && q.contact.age < age) return;
    const fresh = !q.contact || q.contact.age > 6;
    q.contact = { x, z, age, sure }; q.searched.clear();
    if (fresh) q.planT = 0;
  }
  // Something was heard. The further away, the vaguer the place.
  function noise(x, z, radius) {
    for (const q of squads) {
      if (q.heardT > clock || q.contact?.age < 1) continue;
      const near = min(...q.members.map((e) => far(at(e), x, z)), Infinity);
      if (near > radius) continue;
      q.heardT = clock + 1; const blur = near * T.hearingError;
      tell(q, x + between(-blur, blur), z + between(-blur, blur), 1);
    }
  }
  // A player's bullet flew from o along dir for that many metres: whoever it passed closely keeps his head down.
  function passed(o, dir, reach) {
    for (const e of list) if (e.alive && !e.drone) {
      const p = at(e), t = (p.x - o.x) * dir.x + (p.y + 1.1 - o.y) * dir.y + (p.z - o.z) * dir.z;
      if (t < 2 || t > reach + 1.5) continue;
      if (hypot(o.x + dir.x * t - p.x, o.y + dir.y * t - p.y - 1.1, o.z + dir.z * t - p.z) < T.nearMiss) e.ai.pin = min(2, e.ai.pin + (e.type === 'heavy' ? .15 : .45));
    }
  }
  function hurt(e) {
    const a = e.ai, d = far(at(e), P.pos.x, P.pos.z), blur = d * .06; if (!a) return;
    a.pin = min(2, a.pin + .7); a.hit = true;
    tell(e.squad, P.pos.x + between(-blur, blur), P.pos.z + between(-blur, blur), .5);
  }
  function grenade(x, z, left) {
    for (const e of list) {
      const a = e.ai; if (!e.alive || !a || a.state === 'evade' || left > 1.5) continue;
      if (far(at(e), x, z) < 7 && rand() < .12) set(e, 'evade', { danger: { x, z }, t: 1.3 });
    }
  }

  function begin(dt, enemies) {
    clock += dt; picks = 2; list.length = 0; shooters = 0; everyone = 0;
    for (const e of enemies) if (e.alive && !e.drone && e.ai) {
      list.push(e); everyone++; if (e.ai.token) shooters++;
      e.ai.pin = max(0, e.ai.pin - .4 * dt);
    }
    const last = !S.queue?.length && everyone <= T.lastFew;
    if ((sectorT -= dt) <= 0) { sectorT = last ? 2 : 4; const r = last ? 4 : 10; sector.x = Math.round(P.pos.x / r) * r; sector.z = Math.round(P.pos.z / r) * r; }
    for (let i = squads.length - 1; i >= 0; i--) {
      const q = squads[i]; q.members = q.members.filter((m) => m.alive && !m.gone); q.last = last;
      if (!q.members.length) { if (clock - q.born > T.formUp) squads.splice(i, 1); continue; }
      if (q.contact) { q.contact.age += dt; if (q.contact.age > T.giveUp) { q.contact = null; q.searched.clear(); } }
      // Survivors join whoever is close by
      if (q.members.length === 1 && clock - q.born > T.formUp) {
        const p = at(q.members[0]), other = squads.find((s) => s !== q && s.members.length && s.members.length < T.squad && far(at(s.members[0]), p.x, p.z) < 60);
        if (other) { q.members[0].squad = other; other.members.push(q.members[0]); other.planT = 0; squads.splice(i, 1); continue; }
      }
      if (q.contact && (q.planT -= dt) <= 0) plan(q);
      // The radio: squads near each other pass on a fresh sighting
      if (q.contact?.sure && q.contact.age < .5 && !(q.radioT > clock)) {
        q.radioT = clock + 2.5; const p = at(q.members[0]);
        for (const s of squads) if (s !== q && s.members.length && far(at(s.members[0]), p.x, p.z) < T.radio) tell(s, q.contact.x + between(-3, 3), q.contact.z + between(-3, 3), 1.2);
      }
    }
  }

  // Who keeps the player busy and who goes round
  function plan(q) {
    q.planT = 7;
    const n = q.members.length, movers = n < 2 ? 0 : n === 2 ? 1 : Math.floor(n / 2);
    const order = q.members.filter((e) => e.type !== 'heavy').sort((a, b) => (b.type === 'assault') - (a.type === 'assault') || (b.ai.role === 'flank') - (a.ai.role === 'flank'));
    q.members.forEach((e) => { e.ai.role = 'base'; }); order.slice(0, movers).forEach((e) => { e.ai.role = 'flank'; });
  }

  // ---------------------------------------------------------------- choosing a place
  const found = [];
  function wanted(e, q) { // the ideal spot for this role, as a point
    const c = q.contact, p = at(e), d = far(p, c.x, c.z), bearing = atan2(p.x - c.x, p.z - c.z), a = e.ai;
    let turn = 0, r = max(e.def.pref * .5, min(e.def.pref, d - T.advance));
    if (a.role === 'flank') {
      const base = q.members.find((m) => m.ai.role === 'base' && m !== e), from = base ? atan2(at(base).x - c.x, at(base).z - c.z) : bearing;
      // Go round in steps instead of cutting straight across in front of the guns
      const left = wrap(from + q.side * T.flankAngle - bearing);
      turn = max(-.8, min(.8, left)); r = max(9, min(d, e.def.pref * .7)); a.turning = abs(left) > .45;
    } else a.turning = false;
    if (q.last) r *= .6;
    return { x: c.x + sin(bearing + turn) * r, z: c.z + cos(bearing + turn) * r };
  }
  function choose(e, want, { reach = T.dash, threat, from, minimum = 6, nearer = Infinity } = {}) {
    if (picks <= 0) return null; picks--;
    const p = at(e), mine = e.ai.node; let best = null, tries = 0;
    cover.near(p.x, p.z, reach, found);
    const rated = [];
    for (const n of found) {
      if (n.owner && n.owner !== e && n.owner.alive) continue;
      const travel = far(p, n.x, n.z), t = threat && hypot(threat.x - n.x, threat.z - n.z);
      if (threat && (t < minimum || t > nearer)) continue;
      let score = far(want, n.x, n.z) + travel * .35 + rand() * 2 + (n.h < 1.1 ? 1.5 : 0);
      if (n === mine) score += 4;
      if (from && far(from, n.x, n.z) < 7) score += 12;
      for (const m of e.squad.members) if (m !== e && m.ai.node && far(m.ai.node, n.x, n.z) < 3) score += 6;
      rated.push([score, n]);
    }
    rated.sort((a, b) => a[0] - b[0]);
    for (const [, n] of rated) {
      if (tries++ > 14) break;
      if (threat && !shelters(n, threat.x, threat.z, colliders)) continue;
      best = n; break;
    }
    return best;
  }
  function take(e, node, extra) {
    const a = e.ai, old = a.node; if (old && old !== node) { a.from = { x: old.ex, z: old.ez }; old.owner = null; }
    a.node = node; node.owner = e; a.peeks = a.blind = 0; a.limit = 1 + Math.floor(rand() * 3);
    // Too far out to hit much: one look, then on to the next place
    const k = e.squad.contact; if (k && far(node, k.x, k.z) > e.def.pref * T.reach) a.limit = 1;
    set(e, 'go', { goal: { x: node.x, z: node.z, ex: node.ex, ez: node.ez }, t: 14, ...extra });
  }
  function leave(e) { const a = e.ai; if (a.node) { a.from = { x: a.node.ex, z: a.node.ez }; release(e); } }
  function set(e, state, more) {
    const a = e.ai;
    if (state !== 'peek' && state !== 'fight') a.token = false;
    if ((state === 'evade' || state === 'search' || state === 'fight' || state === 'march') && a.node) leave(e);
    a.state = state; if (state === 'search') a.spot = null; a.t = 0; a.kept = 0; a.fired = 0; a.quiet = 0; Object.assign(a, more);
  }
  function token(e) {
    const a = e.ai; if (a.token) return true;
    if (shooters >= (S.rules?.shooters ?? T.shooters)) return false;
    shooters++; return a.token = true;
  }
  // A squad moves in turns: some run while the others watch or fire.
  function mayMove(e) {
    const q = e.squad, n = q.members.length; if (n < 2) return true;
    return q.members.filter((m) => m !== e && m.ai.state === 'go').length < max(1, Math.floor(n / 2));
  }

  // ---------------------------------------------------------------- walking
  const inside = (p) => grid[cellIx(p.x) + cellIx(p.z) * GRID_N];
  function walk(cmd, e, x, z, speed) {
    const p = at(e), a = e.ai;
    if (a.from && (!inside(p) || far(p, a.from.x, a.from.z) < .5)) a.from = null;
    if (a.from) { cmd.x = a.from.x; cmd.z = a.from.z; } else { route(p, x, z, step, 7); cmd.x = step.x; cmd.z = step.z; }
    cmd.speed = speed; cmd.go = true;
  }
  function walkTo(cmd, e, goal, speed) { // the last metres to a node lie outside the path grid
    const p = at(e), d = far(p, goal.x, goal.z);
    if (goal.ex === undefined) return walk(cmd, e, goal.x, goal.z, speed);
    if (far(p, goal.ex, goal.ez) < .7 || (d < 4 && lineFree(p.x, p.z, goal.x, goal.z, colliders, .36))) { cmd.x = goal.x; cmd.z = goal.z; cmd.go = true; cmd.speed = speed; e.ai.from = null; }
    else walk(cmd, e, goal.ex, goal.ez, speed);
  }

  // ---------------------------------------------------------------- one soldier
  // Fills cmd: go with x, z and speed; face; kneel; fire (may shoot what he sees); suppress (a place to shoot at); run.
  function think(e, dt, sees, dist, cmd) {
    const a = e.ai, q = e.squad, p = at(e), def = e.def, c = () => q.contact;
    Object.assign(cmd, { go: false, speed: 0, face: null, kneel: false, fire: false, suppress: null, strafe: false });
    a.t -= dt; a.kept += dt; a.unseen = sees ? 0 : a.unseen + dt;
    if (sees) tell(q, P.pos.x, P.pos.z, 0, true);
    else if (dist < T.touch && !(q.contact?.age < 1)) tell(q, P.pos.x, P.pos.z, .5);
    const close = sees && dist < (e.type === 'assault' ? 11 : 9);
    if (e.stuck > 2) { e.stuck = 0; a.from = null; a.noNode = 1.5; set(e, 'fight', { t: 1 }); }
    if (a.noNode > 0) a.noNode -= dt;

    if (a.state === 'evade') {
      const dx = p.x - a.danger.x, dz = p.z - a.danger.z, l = hypot(dx, dz) || 1;
      cmd.x = p.x + dx / l * 3; cmd.z = p.z + dz / l * 3; cmd.go = true; cmd.speed = def.speed * 1.5;
      if (a.t < 0) set(e, c() ? 'fight' : 'march', { t: .3 });
      return cmd;
    }
    if (close && a.state !== 'fight' && a.state !== 'peek' && !(a.state === 'go' && a.retreat)) set(e, 'fight', { t: 2.5 });

    // Hurt and not alone: break off once
    if (a.hit) {
      a.hit = false;
      if (!a.fellBack && c() && e.type !== 'heavy' && e.hp < e.maxHp * T.fallBack && q.members.length > 1) {
        const k = c(), d = far(p, k.x, k.z) || 1, w = { x: p.x + (p.x - k.x) / d * 11, z: p.z + (p.z - k.z) / d * 11 }, n = choose(e, w, { threat: k });
        if (n) { a.fellBack = true; take(e, n, { retreat: true }); }
      } else if (a.state === 'peek') toHide(e, between(.9, 1.8));
      else if (a.state === 'fight' && c() && !close) a.t = 0;
    }

    if (a.state === 'march') march(cmd, e, q, sees);
    else if (a.state === 'go') {
      walkTo(cmd, e, a.goal, def.speed * (def.run || 1) * (c() ? 1.12 : 1));
      if (far(p, a.goal.x, a.goal.z) < .3) {
        const long = a.retreat; a.retreat = false; cmd.go = false;
        if (c()) toHide(e, long ? between(3, 4.5) : between(.25, .9)); else set(e, 'watch', { t: between(.3, .9) });
      } else if (a.t < 0) { leave(e); set(e, 'fight', { t: 1 }); }
      else if (c() && a.kept > .4 && !a.retreat && a.node && a.checkT !== Math.floor(clock * 2)) {
        // The player moved: this place no longer hides anybody
        a.checkT = Math.floor(clock * 2);
        if (!shelters(a.node, c().x, c().z, colliders)) decide(e, q);
      }
    } else if (a.state === 'watch') {
      cmd.kneel = !!a.node?.low; const to = c() || sector;
      cmd.face = atan2(to.x - p.x, to.z - p.z) + sin(a.kept * 1.8) * .55;
      if (c()) decide(e, q); else if (a.t < 0 && mayMove(e)) set(e, 'march');
    } else if (a.state === 'hide') hide(cmd, e, q, sees, dist);
    else if (a.state === 'peek') peek(cmd, e, q, sees, dt);
    else if (a.state === 'search') search(cmd, e, q, dt);
    if (a.state === 'fight') fight(cmd, e, q, sees, dist, dt, close);
    return cmd;
  }

  function toHide(e, wait) {
    const a = e.ai; if (!a.node) return set(e, 'fight', { t: 1 });
    set(e, 'hide', { wait });
  }

  // Nothing known: close in on the district, street by street at first, then from cover to cover
  function march(cmd, e, q, sees) {
    const a = e.ai, p = at(e), d = far(p, sector.x, sector.z);
    if (q.contact) { decide(e, q); return; }
    if (!a.via && d > 62 && q.bearing) {
      if (!q.via) {
        const b = atan2(p.x - sector.x, p.z - sector.z) + q.bearing, x = max(-180, min(180, sector.x + sin(b) * 50)), z = max(-180, min(180, sector.z + cos(b) * 50));
        const ix = cellIx(x), iz = cellIx(z), k = grid[ix + iz * GRID_N] ? nearestFree(grid, ix, iz) : ix + iz * GRID_N;
        q.via = { x: cellCenter(k % GRID_N), z: cellCenter((k / GRID_N) | 0) };
      }
      if (far(p, q.via.x, q.via.z) < 9) a.via = true;
      return walk(cmd, e, q.via.x, q.via.z, e.def.speed * (e.def.run || 1));
    }
    if (d > 40 || e.type === 'heavy' || a.noNode > 0) { if (d < 8) { set(e, 'search'); return; } return walk(cmd, e, sector.x, sector.z, e.def.speed * (e.def.run || 1)); }
    if (d < 13) { set(e, 'search'); return; }
    route(p, sector.x, sector.z, step, 7); // along the route, a bound further on
    const l = far(p, step.x, step.z) || 1, w = { x: p.x + (step.x - p.x) / l * 13, z: p.z + (step.z - p.z) / l * 13 }, n = choose(e, w, { threat: sector, reach: 17 });
    if (n && far(sector, n.x, n.z) < d - 3) take(e, n);
    else { if (!n && picks <= 0) return; a.noNode = 1.2; }
  }

  // The squad knows where the player is: get to a place that suits the role
  function decide(e, q) {
    const a = e.ai, k = q.contact, p = at(e);
    if (!k) return set(e, 'march');
    if (e.type === 'heavy') return set(e, 'fight', { t: 4 });
    if (k.age > T.lost) return set(e, 'search');
    if (!mayMove(e)) { if (a.state !== 'hide') set(e, 'fight', { t: between(.6, 1.2) }); else a.wait = .5; return; }
    // Cover without a view helps nobody for long: whoever has seen nothing for a while must get closer, in the open if need be
    const blind = a.unseen > T.impatient * (a.role === 'flank' && a.turning ? 2 : 1), w = blind ? k : wanted(e, q);
    const n = a.noNode > 0 ? null : choose(e, w, { threat: k, nearer: blind ? far(p, k.x, k.z) - 5 : Infinity });
    if (n === a.node && n) { a.peeks = 0; a.turning = false; return toHide(e, between(.3, .9)); }
    if (n) return take(e, n);
    a.noNode = 1; set(e, 'fight', { t: blind ? 4 : 1.5 });
  }

  function hide(cmd, e, q, sees, dist) {
    const a = e.ai, k = q.contact, p = at(e), to = k || sector;
    cmd.kneel = !!a.node.low; cmd.face = atan2(to.x - p.x, to.z - p.z);
    if (far(p, a.node.x, a.node.z) > .3) { cmd.go = true; cmd.x = a.node.x; cmd.z = a.node.z; cmd.speed = e.def.speed; }
    if (sees && !shelters(a.node, P.pos.x, P.pos.z, colliders)) return set(e, 'fight', { t: 1.6 }); // outflanked
    if (!k) return set(e, 'watch', { t: 1 });
    if (a.kept < a.wait + a.pin * .7) return;
    if (k.age > T.lost && a.blind) return set(e, 'search');
    // Still on the way round: keep going while the others fire
    if (a.turning && mayMove(e)) { decide(e, q); return; }
    if (a.peeks >= a.limit || (a.unseen > T.impatient && a.blind) || !shelters(a.node, k.x, k.z, colliders)) { decide(e, q); return; }
    if (!token(e)) { if (a.kept > a.wait + 3.5) { a.peeks = a.limit; } return; }
    // Where to lean out: over the top, or past the corner that shows the player
    const y = 1.5 * e.def.scale, clear = (x, z) => raycastWorld(x, y, z, k.x - x, 1.4 - y, k.z - z, colliders) >= 1;
    const over = a.node.low && a.node.h < y - .05, spots = over ? [{ x: a.node.x, z: a.node.z }, ...a.node.peeks] : a.node.peeks;
    const view = spots.find((s) => clear(s.x, s.z));
    if (!view && !a.blind && far(p, k.x, k.z) > e.def.pref * T.reach && mayMove(e)) { a.token = false; a.blind = 1; decide(e, q); return; }
    const spot = view || spots[Math.floor(rand() * spots.length)];
    if (!spot) { a.token = false; a.peeks = a.limit; return; }
    e.burst = e.def.burst; e.pauseT = 0; e.aimT = 0;
    set(e, 'peek', { peek: spot, token: true, limit: a.limit, bursts: T.bursts + Math.floor(rand() * 2) });
  }

  function peek(cmd, e, q, sees, dt) {
    const a = e.ai, k = q.contact, p = at(e), to = k || sector, off = far(p, a.peek.x, a.peek.z);
    cmd.fire = true; cmd.face = atan2(to.x - p.x, to.z - p.z);
    if (off > .12) { cmd.go = true; cmd.x = a.peek.x; cmd.z = a.peek.z; cmd.speed = e.def.speed * .8; }
    const done = (found) => { a.peeks++; a.blind = found ? 0 : a.blind + 1; toHide(e, between(...T.hide) * (q.last ? .6 : 1)); };
    if (sees) { a.quiet = 0; a.spotted = clock; } else a.quiet += dt;
    if (a.fired >= a.bursts || a.pin > 1 || a.kept > 7) return done(a.spotted > clock - 5);
    // Nobody there: the base of fire keeps shooting at the last place, the others look elsewhere
    if (a.quiet > .7) {
      if (k && k.age < T.suppress && a.role === 'base' && off < .3) cmd.suppress = k;
      else if (a.quiet > 1.4) done(false);
    }
  }

  // Lost him: look behind the cover near the last place, one spot each, weapons up
  function search(cmd, e, q, dt) {
    const a = e.ai, p = at(e), k = q.contact || sector;
    if (q.contact && q.contact.age < T.lost * .6) return decide(e, q);
    if (!a.spot) {
      if (picks <= 0) return; picks--;
      let best = null, score = Infinity;
      cover.near(k.x, k.z, 8 + min(12, (q.contact?.age || 6) * 1.2), found);
      for (const n of found) {
        if (q.searched.has(n) || [...q.searched].some((s) => far(s, n.x, n.z) < 3)) continue;
        const s = far(p, n.x, n.z) + far(k, n.x, n.z) * .8 + rand() * 3; if (s < score) { score = s; best = n; }
      }
      a.spot = best ? { x: best.ex, z: best.ez, tx: best.x, tz: best.z } : { x: k.x, z: k.z, tx: k.x, tz: k.z };
      if (best) q.searched.add(best); else q.searched.clear();
      a.look = 0;
    }
    if (far(p, a.spot.x, a.spot.z) > 1.2 && a.kept < 12) {
      walk(cmd, e, a.spot.x, a.spot.z, e.def.speed * .8);
      if (far(p, a.spot.x, a.spot.z) < 6) cmd.face = atan2(a.spot.tx - p.x, a.spot.tz - p.z);
    } else {
      a.look += dt; cmd.face = atan2(a.spot.tx - p.x, a.spot.tz - p.z) + sin(a.look * 3) * 1.1;
      if (a.look > 1.3) { a.spot = null; a.kept = 0; if (!q.contact && far(p, sector.x, sector.z) > 16) set(e, 'march'); }
    }
  }

  // In the open: shoot while moving, then find somewhere better
  function fight(cmd, e, q, sees, dist, dt, close) {
    const a = e.ai, k = q.contact, p = at(e), def = e.def;
    // Only somebody with a target takes up one of the places to fire
    if (sees) a.quiet = 0; else if ((a.quiet += dt) > 1) a.token = false;
    cmd.fire = close || (sees ? token(e) : a.token);
    if (a.t < 0 && !close && (a.t < -2.5 || a.fired >= (e.type === 'heavy' ? 2 : sees ? 1 : 0))) {
      if (k && k.age > T.lost) return set(e, 'search');
      if (!k) return set(e, 'march');
      if (e.type !== 'heavy') { decide(e, q); if (a.state !== 'fight') return; }
      else a.fired = 0;
    }
    if (!k) return a.t < 0 ? set(e, 'march') : undefined;
    const dx = (k.x - p.x) / (far(p, k.x, k.z) || 1), dz = (k.z - p.z) / (far(p, k.x, k.z) || 1);
    cmd.face = atan2(dx, dz);
    if (!sees) { // get a view first
      if (far(p, k.x, k.z) > 2.5) walk(cmd, e, k.x, k.z, def.speed * (def.run || 1)); else if (k.age > 1.5) set(e, 'search');
      if (cmd.go && dist > 12) cmd.face = null;
      return;
    }
    if ((e.strafeT -= dt) <= 0) { e.strafe = Math.floor(rand() * 3) - 1; e.strafeT = .8 + rand() * 1.6; }
    let mx = -dz * e.strafe * .6, mz = dx * e.strafe * .6;
    const want = def.pref * (q.last ? .5 : 1);
    if (dist > want) { route(p, k.x, k.z, step, 4); const l = far(p, step.x, step.z) || 1; mx += (step.x - p.x) / l; mz += (step.z - p.z) / l; } else if (dist < min(8, def.pref * .5)) { mx -= dx * .6; mz -= dz * .6; }
    const l = hypot(mx, mz);
    // Backing or stepping into a wall gets nobody anywhere: stand, and try the other side next
    if (l > .01 && !lineFree(p.x, p.z, p.x + mx / l * .8, p.z + mz / l * .8, colliders)) { e.strafe = -e.strafe; return; }
    if (l > .01) { cmd.go = true; cmd.x = p.x + mx * 3; cmd.z = p.z + mz * 3; cmd.speed = def.speed * .55; }
  }

  return { join, drop, clear, begin, think, noise, passed, hurt, grenade, squads, cover, sector, shooting: () => shooters };
}
