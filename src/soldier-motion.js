// Movement added on top of the soldier's clips: legs that follow the direction of travel, hit reactions,
// kneeling, reloading and falling. Presentation only: decisions, accuracy and hit points stay in enemies.js.
//
// Group space: +z is where the soldier faces, +x is their left hand, +y is up. Lengths are metres at scale 1.
import * as THREE from '../vendor/three.module.min.js';

const { clamp } = THREE.MathUtils;
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _p = Q(), _q = Q(), _r = Q(), _s = Q(), _m = new THREE.Matrix4();

export const KNEEL = .5;                  // how far the hips drop
const HITS = 3, PEAK = .07;               // overlapping reactions, seconds to the strongest moment
const MAGAZINE = [.10, -.17, 0];          // where the wrist meets it, from the pistol grip, in rifle lengths
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The legs walk forwards or backwards, whichever is nearer to the direction of travel. The hips take up the rest.
export function legsFor(angle) {
  const back = Math.abs(angle) > 1.75;
  return { back, yaw: clamp(back ? wrap(angle - Math.PI) : angle, -1.05, 1.05) };
}

// Two bones from a to the target. Returns the position of the joint between them, bent towards the pole.
export function bend(a, target, upper, lower, pole, out) {
  _c.subVectors(target, a); const far = _c.length() || 1e-6, d = clamp(far, Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4);
  _c.divideScalar(far);
  const along = (upper * upper - lower * lower + d * d) / (2 * d), side = Math.sqrt(Math.max(0, upper * upper - along * along));
  _d.copy(pole).addScaledVector(_c, -pole.dot(_c)).normalize();
  return out.copy(a).addScaledVector(_c, along).addScaledVector(_d, side);
}

// Position of a bone in group space, moved up along the bone. World matrices must be current.
export function boneSpot(group, body, name, up, out) {
  const m = body.getObjectByName('mixamorig' + name).matrixWorld;
  _a.setFromMatrixColumn(m, 1).normalize().multiplyScalar(up * group.scale.x);
  return group.worldToLocal(out.setFromMatrixPosition(m).add(_a));
}

export function createSoldierMotion(group, body, size = 1) {
  const bone = (n) => body.getObjectByName('mixamorig' + n) || (() => { throw new Error('missing bone ' + n); })();
  const hips = bone('Hips'), spine = bone('Spine'), spine1 = bone('Spine1'), spine2 = bone('Spine2'), neck = bone('Neck'), head = bone('Head');
  const rightArm = bone('RightArm');
  const leg = (s) => [bone(s + 'UpLeg'), bone(s + 'Leg'), bone(s + 'Foot')], arm = (s) => [bone(s + 'Arm'), bone(s + 'ForeArm'), bone(s + 'Hand')];
  const legs = [leg('Left'), leg('Right')], leftArm = arm('Left');
  // Rotation of the skeleton's root inside the group. No clip touches these nodes.
  const root = Q(); for (let o = hips.parent; o && o !== group; o = o.parent) root.premultiply(o.quaternion);

  const hits = Array.from({ length: HITS }, () => ({ t: 9, x: 0, z: 0 })); let slot = 0;
  let kneel = 0, yaw = 0, time = Math.random() * 9, reloadT = 0, reloadFor = 0, reloadBlend = 0;

  // The mixer skips bones whose clip value did not change, so last frame's additions have to come off before it runs.
  const touched = [hips, spine, spine1, spine2, neck, head, rightArm, ...legs.flat(), ...leftArm].map(b => ({ b, q: b.quaternion.clone() }));
  const hipsAt = hips.position.clone(); let added = false;
  function restore() {
    if (!added) return;
    for (const { b, q } of touched) b.quaternion.copy(q);
    hips.position.copy(hipsAt); added = false;
  }
  function remember() {
    for (const { b, q } of touched) q.copy(b.quaternion);
    hipsAt.copy(hips.position); added = true;
  }

  // Turns a bone in group space. parent is the bone's parent rotation in group space and becomes the bone's own.
  function turn(b, r, parent) {
    if (r) { _q.copy(parent).normalize().invert().multiply(r).multiply(_s.copy(parent).normalize()).normalize(); b.quaternion.premultiply(_q); }
    return parent.multiply(b.quaternion);
  }
  const _t = [Q(), Q(), Q(), Q()], _axis = V();
  function additive(o) {
    let hx = 0, hz = 0;
    for (const h of hits) if (h.t < 1) { const u = h.t / PEAK, k = u * Math.exp(1 - u); hx += h.x * k; hz += h.z * k; }
    const breath = Math.sin(time * 1.7) * .012, down = reloadBlend, lean = .16 * kneel;
    // Leaning towards (x, z) is a turn around (z, 0, -x)
    const amount = Math.min(.6, Math.hypot(hx, hz)); _axis.set(hz, 0, -hx); if (amount > 1e-5) _axis.normalize();
    const parent = _p.copy(root);
    turn(hips, yaw ? _r.setFromAxisAngle(UP, yaw) : null, parent);
    _t[0].setFromAxisAngle(UP, -yaw * .5); _t[1].setFromAxisAngle(X, breath + lean * .5 + down * .05);
    turn(spine, _r.multiplyQuaternions(_t[0], _t[1]), parent);
    _t[1].setFromAxisAngle(X, lean * .5); _t[2].setFromAxisAngle(_axis, amount * .55);
    turn(spine1, _r.multiplyQuaternions(_t[0], _t[1]).multiply(_t[2]), parent);
    turn(spine2, _r.setFromAxisAngle(_axis, amount * .45), parent);
    const chest = _t[3].copy(parent);
    turn(neck, _r.setFromAxisAngle(_axis, -amount * .35), parent);
    turn(head, _r.setFromAxisAngle(X, down * .28 - lean * .8), parent);
    if (down > 0) {
      parent.copy(chest).multiply(rightArm.parent.quaternion);
      turn(rightArm, _r.setFromAxisAngle(X, down * .30), parent);
    }
  }

  // Points a chain at a world position and keeps the last bone's direction, turned by tip.
  function reach([upper, lower, end], a, b, c, target, pole, tip) {
    const joint = bend(a, target, a.distanceTo(b), b.distanceTo(c), pole, _e);
    const pu = upper.parent.getWorldQuaternion(Q()), wu = pu.clone().multiply(upper.quaternion), wl = wu.clone().multiply(lower.quaternion), we = wl.clone().multiply(end.quaternion);
    _a.subVectors(b, a).normalize(); _b.subVectors(joint, a).normalize();
    wu.premultiply(_q.setFromUnitVectors(_a, _b)); wl.premultiply(_q);
    _a.subVectors(c, b).normalize().applyQuaternion(_q); _b.subVectors(target, joint).normalize();
    wl.premultiply(_q.setFromUnitVectors(_a, _b));
    if (tip) we.premultiply(tip); else we.copy(wl).multiply(end.quaternion);
    upper.quaternion.copy(pu.invert()).multiply(wu); lower.quaternion.copy(wu.invert()).multiply(wl); end.quaternion.copy(wl.invert()).multiply(we);
  }
  const place = (o) => V().setFromMatrixPosition(o.matrixWorld);
  function kneelDown() {
    group.updateMatrixWorld(true);
    const s = group.scale.x, k = ease(kneel), facing = group.quaternion, drop = V().set(0, -KNEEL * s * k, 0);
    const points = legs.map((l) => l.map(place));
    // Move the hips in their parent's space
    _m.copy(hips.parent.matrixWorld).invert(); _a.setFromMatrixPosition(hips.matrixWorld).add(drop).applyMatrix4(_m); hips.position.copy(_a);
    legs.forEach((l, i) => {
      const [a, b, c] = points[i], side = i ? -1 : 1, target = V();
      target.set(side * .13, i ? .13 : .15, i ? -.40 : .34).multiplyScalar(s).applyQuaternion(facing).add(group.position).lerp(c, 1 - k);
      a.add(drop); b.add(drop);
      const pole = V().set(side * .12, i ? -.35 : .5, 1).applyQuaternion(facing);
      _b.copy(X).applyQuaternion(facing);
      const moved = V().copy(c).add(drop);
      reach(l, a, b, moved, target, pole, Q().setFromAxisAngle(_b, i ? .95 * k : 0));
    });
  }
  const KEYS = [[0, 'grip'], [.16, 'mag'], [.24, 'mag'], [.40, 'belt'], [.48, 'belt'], [.64, 'below'], [.72, 'mag'], [.80, 'mag'], [1, 'grip']];
  function changeMagazine(gun) {
    group.updateMatrixWorld(true);
    const [a, b, c] = leftArm.map(place), s = group.scale.x, u = reloadFor ? Math.min(1, reloadT / reloadFor) : 1;
    const at = (name) => {
      if (name === 'grip') return V().copy(c);
      if (name === 'belt') return V().set(.17, .98 - KNEEL * ease(kneel), .17).multiplyScalar(s).applyQuaternion(group.quaternion).add(group.position);
      return V().set(...MAGAZINE).add(_a.set(0, name === 'below' ? -.13 : 0, 0)).applyMatrix4(gun.matrixWorld);
    };
    let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < u) i++;
    const [t0, from] = KEYS[i - 1], [t1, to] = KEYS[i];
    const target = at(from).lerp(at(to), ease((u - t0) / (t1 - t0))); target.lerpVectors(c, target, reloadBlend);
    reach(leftArm, a, b, c, target, V().set(.8, -1, -.1).applyQuaternion(group.quaternion));
  }

  // o: kneel (wanted), travel: angle between facing and movement (null while standing), aiming, gun
  function update(dt, o) {
    if (added) throw new Error('call restore() before the mixer');
    remember();
    time += dt;
    for (const h of hits) h.t += dt;
    kneel += clamp((o.kneel ? 1 : 0) - kneel, -3.4 * dt, 2.8 * dt);
    const want = o.aiming && o.travel != null ? legsFor(o.travel).yaw : 0;
    yaw += (want - yaw) * (1 - Math.exp(-9 * dt)); if (Math.abs(yaw) < 1e-4) yaw = 0;
    if (reloadFor) { reloadT += dt; if (reloadT >= reloadFor) reloadFor = 0; }
    reloadBlend += clamp((reloadFor && reloadT < reloadFor - .16 ? 1 : 0) - reloadBlend, -6.5 * dt, 6.5 * dt);
    additive(o);
    if (kneel > 0) kneelDown();
    if (reloadBlend > 0 && o.gun) changeMagazine(o.gun);
  }
  return {
    update, restore,
    // Direction of the push in world space
    hit(x, z, strength) {
      const c = Math.cos(group.rotation.y), s = Math.sin(group.rotation.y), l = Math.hypot(x, z) || 1, h = hits[slot = (slot + 1) % HITS];
      h.t = 0; h.x = (x * c - z * s) / l * strength; h.z = (x * s + z * c) / l * strength;
    },
    reload(seconds) { if (!reloadFor) { reloadFor = seconds; reloadT = 0; } },
    stopReload() { reloadFor = 0; },
    reloading: () => reloadFor > 0,
    kneeling: () => ease(kneel),
  };
}

// ---------------------------------------------------------------- falling
const JOINTS = ['LeftUpLeg', 'RightUpLeg', 'LeftArm', 'RightArm', 'Head', 'LeftForeArm', 'LeftHand', 'RightForeArm', 'RightHand', 'LeftLeg', 'LeftFoot', 'RightLeg', 'RightFoot'];
const [HL, HR, SL, SR, HD, EL, WL, ER, WR, KL, FL, KR, FR] = JOINTS.map((_, i) => i);
const RADIUS = [.11, .11, .12, .12, .11, .05, .045, .05, .045, .065, .06, .065, .06];
const STICKS = [[HL, HR], [SL, SR], [HL, SL], [HR, SR], [HL, SR], [HR, SL], [HD, SL], [HD, SR], [SL, EL], [EL, WL], [SR, ER], [ER, WR], [HL, KL], [KL, FL], [HR, KR], [KR, FR]];
// Closest two points may come, in metres. Keeps limbs from folding through the body.
const APART = [[KL, KR, .17], [FL, FR, .15], [HL, FL, .42], [HR, FR, .42], [KL, SL, .42], [KR, SR, .42], [SL, WL, .26], [SR, WR, .26], [WL, HR, .16], [WR, HL, .16], [EL, HL, .17], [ER, HR, .17], [WL, WR, .10], [HD, HL, .52], [HD, HR, .52]];
const STEP = 1 / 90;

// A fall solved with 13 points and fixed lengths. It starts from the current pose, so no fall looks like another.
// push: {x, y, z} in m/s. velocity: the soldier's movement. back: how far the kit stands out behind the spine.
// floor(x, z, y) returns the ground height. keepOut(point, radius) moves a point out of walls.
export function createFall(group, body, { push, velocity = { x: 0, z: 0 }, headshot = false, blast = false, back = .17, floor = () => 0, keepOut }) {
  group.updateMatrixWorld(true);
  const s = group.scale.x, get = (n) => body.getObjectByName('mixamorig' + n), bones = JOINTS.map(get);
  const p = bones.map((b) => V().setFromMatrixPosition(b.matrixWorld));
  const skull = V().set(0, .11 * s, 0); p[HD].add(skull);
  const old = p.map((v) => v.clone()), radius = RADIUS.map((r) => r * s), rest = STICKS.map(([a, b]) => p[a].distanceTo(p[b]));
  const facing = V().set(0, 0, 1).applyQuaternion(group.quaternion), ground = new Float32Array(p.length);
  const weight = { x: 0, y: 0, z: 0 };

  JOINTS.forEach((_, i) => {
    const high = i === HD ? (headshot ? 2.6 : 1.1) : i === SL || i === SR ? 1.15 : i === HL || i === HR ? .55 : i >= KL ? (blast ? .8 : .05) : .8;
    const uneven = i % 2 ? .82 : 1.12;
    weight.x = velocity.x * .85 + push.x * high * uneven; weight.y = push.y * high; weight.z = velocity.z * .85 + push.z * high * uneven;
    old[i].x -= weight.x * STEP; old[i].y -= weight.y * STEP; old[i].z -= weight.z * STEP;
  });

  const across = V(), up = V(), front = V();
  function frame(a, b, c, d, out) {         // left, right, lower middle pair -> basis
    across.subVectors(a, b); up.copy(a).add(b).sub(c).sub(d); if (out.flip) up.negate();
    up.normalize(); across.addScaledVector(up, -across.dot(up)).normalize(); front.crossVectors(across, up);
    return out.q.setFromRotationMatrix(_m.makeBasis(across, up, front));
  }
  const pelvis = { q: Q(), flip: true }, chest = { q: Q() };
  const measure = () => { frame(p[HL], p[HR], p[SL], p[SR], pelvis); frame(p[SL], p[SR], p[HL], p[HR], chest); };
  measure();
  const start = { pelvis: pelvis.q.clone().invert(), chest: chest.q.clone().invert() };
  const world = (b) => b.getWorldQuaternion(Q());
  const hips = get('Hips'), spine = get('Spine'), spine1 = get('Spine1'), spine2 = get('Spine2'), neck = get('Neck');
  const q0 = { hips: world(hips), spine: world(spine), spine1: world(spine1), spine2: world(spine2), neck: world(neck), l: world(get('LeftShoulder')), r: world(get('RightShoulder')) };
  const above = hips.parent.matrixWorld.clone().invert(), aboveQ = world(hips.parent).invert();
  const hipsAt = V().setFromMatrixPosition(hips.matrixWorld).sub(_a.copy(p[HL]).add(p[HR]).multiplyScalar(.5)).applyQuaternion(start.pelvis);
  const limb = (upper, lower, a, b, c) => ({ upper: bones[upper], lower: bones[lower], end: bones[c], a, b, c, qu: world(bones[upper]), ql: world(bones[lower]),
    du: V().subVectors(p[b], p[a]).normalize(), dl: V().subVectors(p[c], p[b]).normalize() });
  const limbs = [[limb(HL, KL, HL, KL, FL), 'hips'], [limb(HR, KR, HR, KR, FR), 'hips'], [limb(SL, EL, SL, EL, WL), 'l'], [limb(SR, ER, SR, ER, WR), 'r']];
  const neckBase = V().setFromMatrixPosition(neck.matrixWorld).sub(_a.copy(p[SL]).add(p[SR]).multiplyScalar(.5)).applyQuaternion(start.chest);
  const headDir = V().copy(p[HD]).sub(_b.setFromMatrixPosition(neck.matrixWorld)).normalize();

  const mid = V(), delta = V();
  function pull(a, b, want, k) {
    delta.subVectors(p[b], p[a]); const d = delta.length() || 1e-6; delta.multiplyScalar((d - want) / d * .5 * k);
    p[a].add(delta); p[b].sub(delta);
  }
  function hinge(a, j, c, sign) {           // sign 1: bends forward (knee), -1: backward (elbow)
    mid.copy(p[a]).add(p[c]).multiplyScalar(.5); const off = delta.subVectors(p[j], mid).dot(front) * sign;
    if (off < .01 * s) { const k = (.01 * s - off) * sign; p[j].addScaledVector(front, k * .5); p[a].addScaledVector(front, -k * .12); p[c].addScaledVector(front, -k * .25); }
  }
  let age = 0, rest_ = 0, carry = 0, still = 0;
  function step() {
    // Muscles let go over the first moments, which turns the start of a fall into a stagger
    const tone = Math.max(0, 1 - age / (headshot ? .16 : .42)) * (blast ? 0 : 1); let moved = 0;
    for (let i = 0; i < p.length; i++) {
      const v = p[i], o = old[i], vx = (v.x - o.x) * .994, vy = (v.y - o.y) * .994, vz = (v.z - o.z) * .994;
      o.copy(v); v.x += vx; v.y += vy - 9.8 * STEP * STEP; v.z += vz; moved = Math.max(moved, Math.abs(vx) + Math.abs(vy) + Math.abs(vz));
    }
    // Nobody comes to rest arched over their shoulders and feet: the legs slide out until the hips are down
    const arch = (p[HL].y + p[HR].y - ground[HL] - ground[HR]) / 2 - .24 * s;
    if (age > .7 && arch > 0) {
      delta.copy(p[FL]).add(p[FR]).sub(p[SL]).sub(p[SR]).setY(0); if (delta.lengthSq() < .01) delta.copy(up).negate().setY(0);
      delta.normalize().multiplyScalar(Math.min(1, (age - .7) * 2) * Math.min(1.2 * s, arch * 6 + .25) * STEP);
      for (const i of [KL, KR, FL, FR]) { p[i].add(delta); old[i].add(delta); }
      still = 0;
    }
    for (let n = 0; n < 8; n++) {
      STICKS.forEach(([a, b], i) => pull(a, b, rest[i], i < 6 ? .9 : i < 8 ? .6 : 1));
      for (const [a, b, d] of APART) if (p[a].distanceToSquared(p[b]) < d * d * s * s) pull(a, b, d * s, .6);
      if (tone > 0 && n === 0) { pull(HL, FL, .74 * s, tone * .22); pull(HR, FR, .74 * s, tone * .22); }
      frame(p[HL], p[HR], p[SL], p[SR], pelvis); hinge(HL, KL, FL, 1); hinge(HR, KR, FR, 1);
      frame(p[SL], p[SR], p[HL], p[HR], chest); hinge(SL, EL, WL, -1); hinge(SR, ER, WR, -1);
      // On their back a soldier lies on the pack, face down on the pouches
      const lift = Math.max(radius[SL], front.y > 0 ? back * s * front.y : -.15 * s * front.y);
      for (let i = 0; i < p.length; i++) {
        const low = ground[i] + (i === SL || i === SR ? lift : i === HL || i === HR ? Math.max(radius[i], Math.min(lift, .16 * s)) : radius[i]);
        if (p[i].y >= low) continue;
        p[i].y = low; if (n) continue;
        old[i].x += (p[i].x - old[i].x) * .30; old[i].z += (p[i].z - old[i].z) * .30; old[i].y = low - (low - old[i].y) * .1;
      }
    }
    age += STEP; still = moved < .0011 ? still + STEP : 0;
    if (age > 5 || still > .35) rest_ = 1;
  }

  // The rifle leaves the hands
  let gun = null;
  function drop(holder, length = .95) {
    if (!holder || gun) return;
    group.attach(holder); holder.updateMatrixWorld(true);
    const q = world(holder), at = V().setFromMatrixPosition(holder.matrixWorld), along = V().set(1, 0, 0).applyQuaternion(q), l = length * s;
    const a = V().copy(at).addScaledVector(along, l * .69), b = V().copy(at).addScaledVector(along, -l * .31);
    gun = { holder, q, along, l, p: [a, b], old: [a, b].map((v, i) => V().copy(v).addScaledVector(_a.set(velocity.x * .7 + push.x * .3, 0, velocity.z * .7 + push.z * .3), -STEP * (i ? .8 : 1.1))), flat: 0, ground: [0, 0] };
  }
  function stepGun() {
    const [a, b] = gun.p;
    gun.p.forEach((v, i) => { const o = gun.old[i], vx = v.x - o.x, vy = v.y - o.y, vz = v.z - o.z; o.copy(v); v.x += vx; v.y += vy - 9.8 * STEP * STEP; v.z += vz; });
    for (let n = 0; n < 4; n++) {
      delta.subVectors(b, a); const d = delta.length() || 1e-6; delta.multiplyScalar((d - gun.l) / d * .5); a.add(delta); b.sub(delta);
      gun.p.forEach((v, i) => { const low = gun.ground[i] + .035 * s; if (v.y < low) { const o = gun.old[i], fall = v.y - o.y; v.y = low; if (!n) { o.x += (v.x - o.x) * .25; o.z += (v.z - o.z) * .25; o.y = low + Math.min(0, fall) * .28; gun.touch = true; } } });
    }
    if (gun.touch) gun.flat = Math.min(1, gun.flat + STEP * 5);
  }
  function poseGun() {
    const [a, b] = gun.p, dir = _a.subVectors(a, b).normalize(), q = _q.setFromUnitVectors(gun.along, dir).multiply(gun.q);
    // Roll onto its side
    _b.set(0, 1, 0).applyQuaternion(q); _c.crossVectors(dir, UP).normalize(); if (_c.dot(_b) < 0) _c.negate();
    const angle = Math.atan2(_d.crossVectors(_b, _c).dot(dir), _b.dot(_c)) * ease(gun.flat);
    q.premultiply(_r.setFromAxisAngle(dir, angle));
    gun.holder.quaternion.copy(world(group).invert()).multiply(q);
    gun.holder.position.copy(group.worldToLocal(_b.copy(b).addScaledVector(dir, gun.l * .31)));
  }

  function pose() {
    measure();
    const rp = _p.copy(pelvis.q).multiply(start.pelvis), rc = _r.copy(chest.q).multiply(start.chest);
    const now = {}; for (const k in q0) now[k] = q0[k].clone().premultiply(k === 'hips' ? rp : rc);
    now.spine.slerp(q0.spine.clone().premultiply(rp), .6);
    hips.quaternion.copy(aboveQ).multiply(now.hips);
    hips.position.copy(hipsAt).applyQuaternion(pelvis.q).add(_a.copy(p[HL]).add(p[HR]).multiplyScalar(.5)).applyMatrix4(above);
    const local = (b, parent, q) => b.quaternion.copy(parent).invert().multiply(q);
    local(spine, now.hips, now.spine); local(spine1, now.spine, now.spine1); local(spine2, now.spine1, now.spine2);
    local(get('LeftShoulder'), now.spine2, now.l); local(get('RightShoulder'), now.spine2, now.r);
    _a.copy(headDir).applyQuaternion(rc);
    _b.copy(neckBase).applyQuaternion(chest.q).add(_c.copy(p[SL]).add(p[SR]).multiplyScalar(.5)); _b.subVectors(p[HD], _b).normalize();
    local(neck, now.spine2, now.neck.premultiply(_q.setFromUnitVectors(_a, _b)));
    for (const [l, parent] of limbs) {
      const r = parent === 'hips' ? rp : rc;
      _a.copy(l.du).applyQuaternion(r); _b.subVectors(p[l.b], p[l.a]).normalize();
      const turnU = Q().setFromUnitVectors(_a, _b).multiply(r), u = l.qu.clone().premultiply(turnU);
      _a.copy(l.dl).applyQuaternion(turnU); _b.subVectors(p[l.c], p[l.b]).normalize();
      const w = l.ql.clone().premultiply(turnU).premultiply(_q.setFromUnitVectors(_a, _b));
      local(l.upper, now[parent], u); local(l.lower, u, w);
    }
    if (gun) poseGun();
  }
  return {
    points: p, drop, done: () => !!rest_,
    update(dt) {
      if (rest_) return;
      for (let i = 0; i < p.length; i++) { if (keepOut) keepOut(p[i], radius[i]); ground[i] = floor(p[i].x, p[i].z, p[i].y); }
      if (gun) gun.p.forEach((v, i) => { if (keepOut) keepOut(v, .05 * s); gun.ground[i] = floor(v.x, v.z, v.y); });
      carry = Math.min(carry + dt, .1);
      while (carry >= STEP - 1e-9 && !rest_) { carry -= STEP; step(); if (gun) stepGun(); }
      pose();
    },
  };
}
