import { visibleFrom, rememberedRoutes, moveActor, separateActors } from './npc-motion.js';
// Enemy spawning, rigged soldier animation, AI movement/shooting, and resource disposal.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { clone as skeletonClone } from '../vendor/utils/SkeletonUtils.js';
import { raycastWorld, surfaceAt, resolveCircle, groundAt, flowTarget, lerpAngle } from './core.js';
import { buildDrone } from './drone.js';
import { buildGear } from './soldier-gear.js';
import { KNEEL, boneSpot, createFall, createSoldierMotion, legsFor } from './soldier-motion.js';
import { limitMaps } from './weapon-maps.js';
import { ENEMY_TYPES, RULES } from './config.js';
import { sfx } from './audio.js';
import { lam, box, assetUrl } from './world.js';

const rand = Math.random;
const _spot = new THREE.Vector3(), _chest = new THREE.Vector3();
const facingThreshold = Math.cos(20 * Math.PI / 180);
const turnRate = 2 * Math.PI; // radians per second

export const SOLDIER = {
  file: 'soldier', gear: 'soldier-gear', height: 1.78, clips: { die: 0, run: 1, walk: 2, aim: 3 },
  fill: 0x202020,
  tint: { rifle: 0xffffff, assault: 0xb4ccff, heavy: 0xd8cfa6 },
  // How far the kit stands out behind the spine, in metres. Fallen soldiers rest on it.
  back: { rifle: 0.25, assault: 0.17, heavy: 0.27 },
  gun: { len: 0.95, grip: [0.19, -0.1, 0], pos: [0, 0.06, 0], rot: { run: [0.244, -0.728, 0.931], aim: [0.633, -0.743, 1.425] } },
};

const _ft = { x: 0, z: 0 };
const _hs = new THREE.Vector3(), _gq = new THREE.Quaternion(), _ge = new THREE.Euler();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export function createEnemies({ scene, colliders, grid, flow, MAP, S, P, enemies, hitMeshes, fx, hud, protoGuns, plain = false, mapSize = 2048, onSoldierLoaded, onDamagePlayer, onExplode, onDropPickup }) {
  const route=rememberedRoutes(grid);
  let sectorX=0, sectorZ=0, sectorT=0;
  let soldierProto = null, kits = {};
  const soldierMats = new WeakMap();
  const skinMat = lam(0xc49a78), darkMat = lam(0x1f2226), redMat = new THREE.MeshBasicMaterial({ color: 0xd8281e });

  // CLASSIC keeps its flat, evenly lit look
  function flatten(material) {
    for (const map of ['normalMap', 'aoMap', 'roughnessMap', 'metalnessMap']) material[map] = null;
    material.metalness = 0;
  }

  async function loadSoldier() {
    try {
      const gltf = await new GLTFLoader().loadAsync(assetUrl(`assets/models/${SOLDIER.file}.glb`));
      limitMaps(gltf.scene, mapSize);
      let mesh = null; gltf.scene.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; });
      if (plain) flatten(mesh.material);
      mesh.geometry.computeBoundingBox();
      const scale = SOLDIER.height / (mesh.geometry.boundingBox.max.y - mesh.geometry.boundingBox.min.y);
      const clips = {}, speed = {};
      for (const [name, i] of Object.entries(SOLDIER.clips)) {
        const clip = gltf.animations[i]; if (!clip) throw new Error('missing clip ' + name);
        clip.tracks = clip.tracks.filter((t) => !/\.scale$/.test(t.name));
        for (const t of clip.tracks) if (/Hips\.position$/.test(t.name)) {
          const v = t.values, n = v.length;
          speed[name] = Math.hypot(v[n - 3] - v[0], v[n - 1] - v[2]) / clip.duration * scale;
          for (let k = 0; k < n; k += 3) { v[k] = v[0]; v[k + 2] = v[2]; }
        }
        clips[name] = clip;
      }
      try {
        const gear = await new GLTFLoader().loadAsync(assetUrl(`assets/models/${SOLDIER.gear}.glb`));
        limitMaps(gear.scene, mapSize / 2); kits = buildGear(gear.scene, mesh.skeleton);
        if (plain) for (const kit of Object.values(kits)) flatten(kit.material);
      } catch (err) { console.warn('soldier kit not loaded:', err && err.message); }
      soldierProto = { scene: gltf.scene, clips, speed, scale, material: mesh.material };
      if (onSoldierLoaded) {
        try { onSoldierLoaded(soldierProto); }
        catch (err) { console.warn('first-person arms not built, keeping the box arms:', err && err.message); }
      }
    } catch (err) { console.warn('soldier model not loaded, keeping the box figures:', err && err.message); }
  }

  function soldierMat(source, type) {
    // A multi-material character can have independent fabric, glass and metal surfaces.
    if (Array.isArray(source)) return source.map(m => soldierMat(m, type));
    if (!soldierMats.has(source)) soldierMats.set(source, {});
    const variants = soldierMats.get(source);
    if (!variants[type]) {
      const m = variants[type] = source.clone();
      m.color.multiply(new THREE.Color(SOLDIER.tint[type] ?? 0xffffff));
      if (source === soldierProto.material && !m.metalnessMap && !m.roughnessMap && !m.emissiveMap) {
        m.roughness = 0.85;
        m.emissive.setHex(0x505050); m.emissiveMap = m.map;
      } else if (m.map) {
        // A little fill keeps enemies readable against the dusk
        m.emissive.setHex(SOLDIER.fill); m.emissiveMap = m.map;
      }
    }
    return variants[type];
  }

  function placeHandGun(e) {
    const h = e.handGun, c = SOLDIER.gun; if (!h) return;
    h.position.set(...c.pos); h.rotation.set(...(c.rot[e.cur] || c.rot.run));
    h.children[0].position.set(...c.grip);
    e.group.updateMatrixWorld(true); h.scale.setScalar(1); h.parent.getWorldScale(_hs);
    h.scale.setScalar(c.len * e.def.scale / _hs.x);
  }

  function attachHandGun(e) {
    if (!e.body || e.handGun || !protoGuns.m16) return;
    const hand = e.body.getObjectByName('mixamorigRightHand');
    if (!hand) return;
    const holder = new THREE.Group(); holder.add(protoGuns.m16.clone()); hand.add(holder); e.handGun = holder; placeHandGun(e);
  }

  function setAnim(e, name, fade = 0.25) {
    if (e.cur === name) return;
    const next = e.acts[name]; next.reset().play();
    if (e.cur) e.acts[e.cur].crossFadeTo(next, fade, false);
    e.cur = name;
    const rotation = SOLDIER.gun.rot[name === 'walk' ? 'run' : name];
    if (e.handGun && rotation) e.gunQ = _gq.clone().setFromEuler(_ge.set(...rotation));
  }

  function dressSoldier(e) {
    const g = e.group;
    g.traverse((o) => { if (o.isMesh) o.visible = false; });
    const body = skeletonClone(soldierProto.scene); body.scale.setScalar(soldierProto.scale);
    body.traverse(o => {
      if (!o.isMesh) return;
      o.material = soldierMat(o.material, e.type);
      o.castShadow = true;
      if (o.isSkinnedMesh) {
        // A bind-pose box alone would clip the limbs during movement and the fall animation.
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        o.boundingSphere = o.geometry.boundingSphere.clone();
        o.boundingSphere.radius += SOLDIER.height / soldierProto.scale;
      }
    });
    const kit = kits[e.type];
    if (kit) {
      let skin = null; body.traverse(o => { if (o.isSkinnedMesh) skin ??= o; });
      const worn = new THREE.SkinnedMesh(kit.geometry, soldierMat(kit.material, e.type));
      worn.bind(skin.skeleton, skin.bindMatrix); worn.castShadow = true;
      worn.boundingSphere = skin.boundingSphere;
      skin.parent.add(worn); worn.position.copy(skin.position); worn.quaternion.copy(skin.quaternion); worn.scale.copy(skin.scale);
    }
    g.add(body); e.body = body;
    attachHandGun(e);
    e.mixer = new THREE.AnimationMixer(body); e.acts = {};
    for (const k in soldierProto.clips) e.acts[k] = e.mixer.clipAction(soldierProto.clips[k]);
    e.acts.die.setLoop(THREE.LoopOnce); e.acts.die.clampWhenFinished = true;
    e.cur = null; setAnim(e, 'run');
    e.motion = createSoldierMotion(g, body); e.breaks = Math.floor(rand() * 3);
  }

  function disposeEnemy(e) {
    if (e.mixer) { e.mixer.stopAllAction(); if (e.body) e.mixer.uncacheRoot(e.body); e.mixer = null; }
    // Only the cloned skeleton and its GPU bone texture belong to this instance.
    e.body?.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
    scene.remove(e.group);
    e.gone = true;
  }

  function hitPart(e, parent, mat, sx, sy, sz, x, y, z, head) {
    const m = box(parent, mat, sx, sy, sz, x, y, z); m.userData.enemy = e; m.userData.head = !!head; e.hit.push(m); return m;
  }

  function spawnEnemy({ type, dir }) {
    const def = ENEMY_TYPES[type], pts = MAP.spawns[dir];
    let pt = pts[Math.floor(rand() * pts.length)];
    for (let i = 0; i < 6 && Math.hypot(pt[0] - P.pos.x, pt[1] - P.pos.z) < 40; i++) pt = pts[Math.floor(rand() * pts.length)];
    const e = { type, def, drone: type === 'drone', group: new THREE.Group(), hit: [], hp: Math.round(def.hp*S.rules.enemyHP), alive: true, deadT: 0, gone: false, los: false, losT: rand() * 0.2, aimT: 0, burst: def.burst || 0, shotT: 0, pauseT: 0, strafe: 0, strafeT: 0, phase: rand() * 6, cover: null, coverT: 0, hideT: 0, coverCd: 2 + rand() * 3 };
    Object.assign(e,{memory:0,lastX:0,lastZ:0,blocked:0,detour:0,side:1});
    const g = e.group; g.rotation.order = 'YXZ';
    if (e.drone) {
      if (plain) {
        box(g, darkMat, 0.42, 0.12, 0.42, 0, 0, 0); box(g, darkMat, 0.9, 0.03, 0.06, 0, 0.04, 0).rotation.y = Math.PI / 4; box(g, darkMat, 0.9, 0.03, 0.06, 0, 0.04, 0).rotation.y = -Math.PI / 4;
        e.rotors = [[0.32, 0.32], [-0.32, 0.32], [0.32, -0.32], [-0.32, -0.32]].map(([x, z]) => box(g, lam(0x55595f), 0.34, 0.012, 0.04, x, 0.08, z));
        box(g, redMat, 0.08, 0.05, 0.05, 0, -0.05, 0.2);
      } else { const { body, rotors } = buildDrone(); g.add(body); e.craft = body; e.rotors = rotors; }
      hitPart(e, g, darkMat, 1.0, 0.5, 1.0, 0, 0, 0, false).visible = false;
      g.position.set(pt[0], 7, pt[1]);
    } else {
      const u = lam(def.color), helm = lam(new THREE.Color(def.color).multiplyScalar(0.7).getHex());
      hitPart(e, g, u, 0.52, 0.62, 0.3, 0, 1.12, 0); box(g, darkMat, 0.56, 0.38, 0.35, 0, 1.2, 0);
      const headMesh = hitPart(e, g, skinMat, 0.22, 0.24, 0.24, 0, 1.56, 0, true);
      const helmMesh = hitPart(e, g, helm, 0.28, 0.14, 0.3, 0, 1.68, 0, true);
      e.headParts = [headMesh, helmMesh];
      box(g, redMat, 0.07, 0.07, 0.02, 0, 1.68, 0.155);
      const leg = (x) => { const pv = new THREE.Group(); pv.position.set(x, 0.82, 0); g.add(pv); hitPart(e, pv, u, 0.2, 0.82, 0.24, 0, -0.41, 0); return pv; };
      e.legL = leg(-0.14); e.legR = leg(0.14);
      hitPart(e, g, u, 0.15, 0.55, 0.18, -0.34, 1.12, 0.06); hitPart(e, g, u, 0.15, 0.55, 0.18, 0.34, 1.12, 0.06);
      box(g, darkMat, 0.07, 0.1, type === 'heavy' ? 1.0 : 0.75, 0.2, 1.2, 0.42);
      if (type === 'heavy') box(g, darkMat, 0.62, 0.5, 0.2, 0, 1.15, -0.22);
      g.scale.setScalar(def.scale);
      if (soldierProto) dressSoldier(e);
      g.position.set(pt[0] + (rand() - 0.5) * 6, 0, pt[1] + (rand() - 0.5) * 6);
      resolveCircle(g.position, 0.4, 0, 1.7, colliders);
    }
    g.rotation.y=Math.atan2(MAP.playerStart.x-g.position.x,MAP.playerStart.z-g.position.z);
    scene.add(g); g.updateMatrixWorld(true);
    enemies.push(e); hitMeshes.push(...e.hit);
    return e;
  }

  // The hit boxes follow a kneeling soldier. k runs from 0, standing, to 1.
  function settleHits(e, k) {
    const drop = KNEEL * k;
    if (!drop && !e.dropped) return;
    e.group.updateMatrixWorld(true);
    boneSpot(e.group, e.body, 'Spine1', 0, _chest);
    for (const m of e.hit) if (m.parent === e.group) {
      const home = m.userData.home ??= m.position.clone(), head = e.headParts.indexOf(m);
      if (head >= 0) {
        home.z = m.userData.z ?? m.position.z;
        m.position.lerpVectors(home, boneSpot(e.group, e.body, 'Head', head ? .15 : .04, _spot), k);
      } else m.position.set(home.x + _chest.x * k, home.y - drop, home.z + _chest.z * k);
    }
    for (const pv of [e.legL, e.legR]) { pv.position.y = .82 - drop; pv.scale.y = (.82 - drop) / .82; }
    e.dropped = drop;
  }

  function findCoverSpot(e) {
    const ep = e.group.position, px = P.pos.x, pz = P.pos.z, py = P.pos.y + P.eye - 0.25;
    let best = null, bestD = 15;
    for (let i = 0; i < MAP.props.length; i++) {
      const pr = MAP.props[i];
      if (pr.h < 0.9) continue;
      const d = Math.hypot(pr.x - ep.x, pr.z - ep.z);
      if (d < 1.5 || d > bestD) continue;
      const ax = pr.x - px, az = pr.z - pz, al = Math.hypot(ax, az) || 1;
      const nx = ax / al, nz = az / al;
      const off = (Math.abs(nx) * pr.w + Math.abs(nz) * pr.d) * 0.5 + 0.85;
      const cx = pr.x + nx * off, cz = pr.z + nz * off;
      if (raycastWorld(cx, 1.3, cz, px - cx, py - 1.3, pz - cz, colliders) >= 1) continue; // spot must actually block LOS
      if (raycastWorld(ep.x, 1.0, ep.z, cx - ep.x, 0, cz - ep.z, colliders) < 1) continue; // path to cover must be direct
      bestD = d;
      best = { x: cx, z: cz };
    }
    return best;
  }

  // push: {x, y, z, blast} where the damage comes from. Without it the player is the source.
  function damageEnemy(e, dmg, head, push) {
    if (!e.alive) return;
    const from = push || { x: e.group.position.x - P.pos.x, y: 0, z: e.group.position.z - P.pos.z };
    e.push = { from, dmg };
    e.motion?.hit(from.x, from.z, Math.min(.5, .10 + dmg / 260) * (e.type === 'heavy' ? .55 : 1));
    e.hp -= dmg; e.aimT = Math.max(e.aimT, (e.def.react || 0) * 0.5);
    if (e.hp <= 0) { killEnemy(e, head, false); return; }
    if (!e.drone && e.type !== 'heavy' && e.coverCd <= 0 && !e.cover) {
      const spot = findCoverSpot(e);
      if (spot) { e.cover = spot; e.coverT = 2.6; e.hideT = 1.2 + rand() * 0.8; e.coverCd = 9 + rand() * 4; }
    }
  }

  function startFall(e, head) {
    const { from, dmg } = e.push || { from: { x: 0, y: 0, z: 0 }, dmg: 0 }, l = Math.hypot(from.x, from.z) || 1;
    const force = (from.blast ? 3.2 : 1.1) * Math.min(1.7, .7 + dmg / 130) / (e.type === 'heavy' ? 1.35 : 1);
    try {
      e.fall = createFall(e.group, e.body, {
        push: { x: from.x / l * force, y: from.blast ? 2.6 : .25, z: from.z / l * force },
        velocity: e.velocity, headshot: head, blast: !!from.blast, back: SOLDIER.back[e.type],
        floor: (x, z, y) => groundAt(x, z, y, colliders, 0),
        keepOut: (p, r) => resolveCircle(p, r, Math.max(0, p.y - .2), .4, colliders),
      });
      // The body leaves the place its culling sphere belongs to
      e.body.traverse(o => { if (o.isSkinnedMesh) o.frustumCulled = false; });
      e.fall.drop(e.handGun, SOLDIER.gun.len);
    } catch (err) { console.warn('fall not started:', err && err.message); e.fall = null; e.motion = null; e.acts.die.timeScale = 1.4; setAnim(e, 'die', 0.12); }
  }

  function killEnemy(e, head, silent) {
    e.alive = false; e.deadT = 0;
    if (e.motion) startFall(e, head); else if (e.mixer) { e.acts.die.timeScale = 1.4; setAnim(e, 'die', 0.12); }
    for (const m of e.hit) { const i = hitMeshes.indexOf(m); if (i >= 0) hitMeshes.splice(i, 1); }
    if (e.drone) { if (!silent) onExplode(e.group.position, 0, 0, false); disposeEnemy(e); }
    if (silent) return;
    S.kills++; if (head) S.heads++; sfx.kill();
    const pay = Math.round((e.def.score + (head ? RULES.headBonus : 0))*S.rules.income); S.money += pay; S.earned += pay;
    hud.feed((head ? 'HEADSHOT — ' : 'KILLED — ') + e.def.name + '  +$' + pay, head);
    if (!e.drone) {
      const r = rand()/S.rules.drops;
      if (r < RULES.dropAmmo) onDropPickup('ammo', e.group.position.x, e.group.position.z);
      else if (r < RULES.dropAmmo + RULES.dropMed) onDropPickup('med', e.group.position.x, e.group.position.z);
    }
  }

  function enemyShoot(e, dx, dz, dist, chestY) {
    const def = e.def, p = e.group.position, oy = p.y + 1.5 * def.scale;
    const tLos = raycastWorld(p.x, oy, p.z, P.pos.x - p.x, chestY - oy, P.pos.z - p.z, colliders);
    _v.set(p.x + dx * 0.6, 1.3 * def.scale, p.z + dz * 0.6);
    fx.enemyFlash(_v, _v2.set(dx, 0, dz)); sfx.enemy(dist, p);
    if (tLos < 1) {
      e.los = false;
      _v2.set(p.x + (P.pos.x - p.x) * tLos, oy + (chestY - oy) * tLos, p.z + (P.pos.z - p.z) * tLos);
      fx.tracer(_v, _v2, true);
      const face = surfaceAt(_v2.x, _v2.y, _v2.z, colliders);
      if (face) sfx.impact(fx.impact(_v2, _v.set(face.x, face.y, face.z), face.kind), P.pos.distanceTo(_v2), _v2);
      return;
    }
    const acc = RULES.enemyAccuracy * def.acc * Math.max(0.25, Math.min(1, 1.15 - dist / def.range)) * (P.crouch ? 0.65 : 1) * (Math.hypot(P.vel.x, P.vel.z) > 6 ? 0.7 : 1);
    if (rand() < acc) { _v2.set(P.pos.x, chestY, P.pos.z); fx.tracer(_v, _v2, true); onDamagePlayer(def.dmg, p.x, p.z, def.name); }
    else { _v2.set(P.pos.x + (rand() - 0.5) * 3 + dx * 8, chestY + (rand() - 0.3) * 1.6, P.pos.z + (rand() - 0.5) * 3 + dz * 8);
      // Show where the near miss lands.
      let t = raycastWorld(_v.x, _v.y, _v.z, _v2.x - _v.x, _v2.y - _v.y, _v2.z - _v.z, colliders);
      if (_v2.y < 0) t = Math.min(t, _v.y / (_v.y - _v2.y));
      _v2.sub(_v).multiplyScalar(t).add(_v);
      fx.tracer(_v, _v2, true);
      const face = t < 1 && surfaceAt(_v2.x, _v2.y, _v2.z, colliders);
      if (face) sfx.impact(fx.impact(_v2, _v.set(face.x, face.y, face.z), face.kind), P.pos.distanceTo(_v2), _v2);
      sfx.pass();
    }
  }

  function updateEnemy(e, dt) {
    const g = e.group, def = e.def, p = g.position;
    if (!e.alive) {
      e.deadT += dt;
      if (e.fall) { e.fall.update(dt); if (e.deadT > 6.2) p.y -= dt * .45; }
      else if (e.mixer) e.mixer.update(dt); else g.rotation.x = -Math.min(1, e.deadT / 0.4) * 1.5;
      if (e.deadT > 7) disposeEnemy(e);
      return;
    }
    const px = P.pos.x, pz = P.pos.z, chestY = P.pos.y + P.eye - 0.25;
    let dx = px - p.x, dz = pz - p.z; const dist = Math.hypot(dx, dz) || 1e-3; dx /= dist; dz /= dist;
    if (e.drone) {
      const oy = p.y;
      e.los = raycastWorld(p.x, oy, p.z, px - p.x, chestY - oy, pz - p.z, colliders) >= 1;
    }
    const followFlow = (speed) => {
      route(p,sectorX,sectorZ,_ft);
      const vx = _ft.x - p.x, vz = _ft.z - p.z, l = Math.hypot(vx, vz) || 1;
      p.x += vx / l * speed * dt; p.z += vz / l * speed * dt; return Math.atan2(vx, vz);
    };
    if (e.drone) {
      const d3 = Math.hypot(px - p.x, chestY - p.y, pz - p.z);
      if (d3 < 1.7 && e.los) { onExplode(p, 0, 0, false); onDamagePlayer(def.dmg, p.x, p.z, def.name); killEnemy(e, false, true); return; }
      if (e.los && dist < def.range) { const k = def.dive * dt / d3; p.x += (px - p.x) * k; p.y += (chestY - p.y) * k; p.z += (pz - p.z) * k; }
      else { followFlow(def.speed); p.y += (7 + Math.sin(e.phase) * 0.5 - p.y) * Math.min(1, 2 * dt); }
      e.phase += dt * 3; resolveCircle(p, 0.5, p.y - 0.3, 0.6, colliders);
      g.rotation.y = Math.atan2(dx, dz); for (const r of e.rotors) r.rotation.y += dt * 40;
      if (e.craft) { // leans into its flight; the hit box stays level
        const diving = e.los && dist < def.range, k = Math.min(1, 5 * dt);
        e.craft.rotation.x += ((diving ? .62 : .24) - e.craft.rotation.x) * k; e.craft.rotation.z = Math.sin(e.phase * 1.3) * .07;
      }
      if ((e.shotT -= dt) <= 0) { e.shotT = 0.35; sfx.drone(dist, p); }
      return;
    }
    const startX=p.x,startZ=p.z;
    e.los=dist<def.range && visibleFrom(p,g.rotation.y,1.5*def.scale,P.pos,P.eye,colliders);
    if(e.los){
      e.lastX=px; e.lastZ=pz; e.memory=3;
    } else e.memory=Math.max(0,e.memory-dt);
    if (e.coverCd > 0) e.coverCd -= dt;
    const engage = e.los && dist < def.range;
    let face = g.rotation.y, moved = false, animSpeed = 0, seekingCover = false;
    if (e.cover) {
      const cdx = e.cover.x - p.x, cdz = e.cover.z - p.z, cd = Math.hypot(cdx, cdz);
      if (cd > 0.75 && e.coverT > 0) {
        e.coverT -= dt;
        const sp = def.speed * 1.3;
        moveActor(p,cdx/cd*sp*dt,cdz/cd*sp*dt,colliders);
        face = Math.atan2(cdx, cdz); moved = true; seekingCover = true;
      } else if (e.hideT > 0 && !e.los) {
        e.hideT -= dt; if(e.memory>0) face = Math.atan2(e.lastX-p.x,e.lastZ-p.z); seekingCover = true;
      } else {
        e.cover = null;
      }
    }
    if (!seekingCover) {
      if(e.detour>0){
        e.detour-=dt;
        moveActor(p,Math.cos(face)*e.side*def.speed*dt,-Math.sin(face)*e.side*def.speed*dt,colliders);
        moved=true; seekingCover=true;
      } else if (engage) {
        if ((e.strafeT -= dt) <= 0) { e.strafe = Math.floor(rand() * 3) - 1; e.strafeT = 0.8 + rand() * 1.6; }
        let mx = -dz * e.strafe * 0.6, mz = dx * e.strafe * 0.6;
        if (dist > def.pref) { flowTarget(grid, flow, p.x, p.z, px, pz, _ft); const vx = _ft.x - p.x, vz = _ft.z - p.z, l = Math.hypot(vx, vz) || 1; mx += vx / l; mz += vz / l; } else if (dist < def.pref * 0.5) { mx -= dx * 0.6; mz -= dz * 0.6; }
        const ml = Math.hypot(mx, mz);
        if (ml > 0.01) { const sp = def.speed * 0.55; moveActor(p,mx/ml*sp*dt,mz/ml*sp*dt,colliders); moved = true; }
        face = Math.atan2(dx, dz);
      } else {
        // Investigate a frozen location, then rejoin the wave's shared route.
        const remembered=e.memory>0;
        const tx=remembered?e.lastX:sectorX;
        const tz=remembered?e.lastZ:sectorZ;
        if(Math.hypot(tx-p.x,tz-p.z)<1.1){
          face+=dt*3.2;
        } else {
          route(p,tx,tz,_ft);
          const vx=_ft.x-p.x, vz=_ft.z-p.z, length=Math.hypot(vx,vz);
          if(length>.12){
            const stride=Math.min(length,def.speed*(def.run||1)*dt);
            face=Math.atan2(vx,vz);
            // Finish a large pivot before translating along the new path.
            if(Math.cos(face-g.rotation.y)>.35){
              moveActor(p,vx/length*stride,vz/length*stride,colliders);
              moved=true;
            }
          } else face+=dt*3.2;
        }
      }
    }
    const travel=Math.hypot(p.x-startX,p.z-startZ);
    e.blocked=moved && travel<dt*.12 ? e.blocked+dt : 0;
    if(e.blocked>.45){
      e.cover=null; e.blocked=0; e.side*=-1; e.detour=.38;
    }
    moved=travel>dt*.08;
    animSpeed=dt>0?travel/dt:0;
    e.phase+=travel*2.4;
    if(!engage && moved && !seekingCover) face=Math.atan2(p.x-startX,p.z-startZ);
    // Check the rendered heading after movement, including collision correction.
    const toX = px - p.x, toZ = pz - p.z;
    const separation = Math.hypot(toX, toZ);
    const tracking = engage && !seekingCover && separation > 1e-4 &&
      visibleFrom(p,g.rotation.y,1.5*def.scale,P.pos,P.eye,colliders);
    if (tracking) {
      const delta = Math.atan2(toX, toZ) - g.rotation.y;
      const shortest = Math.atan2(Math.sin(delta), Math.cos(delta));
      g.rotation.y += THREE.MathUtils.clamp(shortest, -turnRate * dt, turnRate * dt);
    } else {
      const heading=lerpAngle(g.rotation.y,face,1);
      g.rotation.y+=THREE.MathUtils.clamp(heading-g.rotation.y,-turnRate*dt,turnRate*dt);
    }
    const aligned = tracking && separation < def.range &&
      Math.sin(g.rotation.y)*toX + Math.cos(g.rotation.y)*toZ >= facingThreshold*separation;
    const sw = moved ? Math.sin(e.phase) * 0.6 : 0; e.legL.rotation.x = sw; e.legR.rotation.x = -sw;
    if (e.headParts) {
      // Shift head/helmet hitboxes slightly forward while the rigged soldier leans into the run clip
      const tz = (e.mixer && !tracking && moved) ? 0.16 : 0;
      const k = Math.min(1, 10 * dt);
      for (const hm of e.headParts) {
        if (e.dropped) hm.position.z = hm.userData.z;
        hm.position.z += (tz - hm.position.z) * k; hm.userData.z = hm.position.z;
      }
    }
    if (e.mixer) {
      const name = tracking ? 'aim' : !moved || animSpeed<def.speed*1.15 ? 'walk' : 'run';
      setAnim(e,name,.16);
      const base = (soldierProto.speed[name] || 1) * def.scale;
      e.acts[name].timeScale = !moved && !tracking ? 0 : name==='aim' ? (moved ? Math.min(1.8, Math.max(0.6, animSpeed / base)) : 0.12) : Math.min(2.2, Math.max(0.7, animSpeed / base));
      const vx = (p.x - startX) / Math.max(dt, 1e-4), vz = (p.z - startZ) / Math.max(dt, 1e-4), heading = Math.atan2(vx, vz) - g.rotation.y;
      e.velocity = { x: vx, z: vz };
      const travel = moved ? Math.atan2(Math.sin(heading), Math.cos(heading)) : null;
      if (name === 'aim' && moved && legsFor(travel).back) e.acts.aim.timeScale *= -1;
      e.motion?.restore();
      e.mixer.update(dt);
      if (e.gunQ) e.handGun.quaternion.slerp(e.gunQ, Math.min(1, 10 * dt));
      // Out of sight behind cover they kneel and load. In the open they load during some of the longer breaks.
      const hiding = !!e.cover && !moved && e.hideT > 0 && !e.los && Math.hypot(e.cover.x - p.x, e.cover.z - p.z) < 1;
      if (hiding && !e.hid) e.motion.reload(1.5);
      e.hid = hiding;
      if (e.los && e.burst > 0) e.motion.stopReload();
      e.motion.update(dt, { kneel: hiding, travel, aiming: name === 'aim', gun: e.handGun });
      settleHits(e, e.motion.kneeling());
    }
    if (engage && !aligned) {
      e.aimT = 0;
    } else if (aligned) {
      e.aimT += dt;
      if (e.aimT > def.react) {
        if (e.burst > 0) { if ((e.shotT -= dt) <= 0) { enemyShoot(e, toX/separation, toZ/separation, separation, chestY); e.shotT = def.rof; if (--e.burst === 0) { e.pauseT = def.pause * (0.7 + rand() * 0.6); if (e.motion && ++e.breaks % 3 === 0 && e.pauseT > 1) e.motion.reload(Math.min(1.7, e.pauseT)); } } }
        else if ((e.pauseT -= dt) <= 0) e.burst = def.burst;
      }
    } else e.aimT = 0;
  }

  function updateEnemies(dt) {
    // Wave navigation gets only a periodically refreshed district, never
    // the hidden player's precise position.
    if((sectorT-=dt)<=0){
      sectorT=4;
      sectorX=Math.round(P.pos.x/10)*10;
      sectorZ=Math.round(P.pos.z/10)*10;
    }
    let alive = 0;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i]; updateEnemy(e, dt);
      if (e.gone) enemies.splice(i, 1); else if (e.alive) alive++;
    }
    for (let i = 0; i < enemies.length; i++) {
      const a = enemies[i]; if (!a.alive || a.drone) continue;
      for (let j = i + 1; j < enemies.length; j++) {
        const b = enemies[j]; if (!b.alive || b.drone) continue;
        separateActors(a.group.position,b.group.position,colliders);
      }
    }
    return alive;
  }

  function clearEnemies() {
    sectorT=0;
    for (const e of enemies) disposeEnemy(e);
    enemies.length = 0;
    hitMeshes.length = 0;
  }

  return { loadSoldier, soldierReady: () => !!soldierProto, attachHandGun, placeHandGun, spawnEnemy, damageEnemy, killEnemy, updateEnemies, clearEnemies };
}
