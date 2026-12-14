import { createBody } from './body.js';
// Main game entry point: wires world, audio, HUD, weapons, enemies, pickups, waves, shop, and input.
import * as THREE from '../vendor/three.module.min.js';
import { buildGrid, flowField, cellIx, GRID_N } from './core.js';
import { setupLaunch } from './launch.js';
import { frameBudget } from './mobile-performance.js';
import { installTouch } from './mobile.js';
import { createMovement, loadCrouchMode, saveCrouchMode } from './movement.js';
import { buildMap } from './map.js';
import { PLAYER as PL, RULES, WAVES, STORY, expandWave } from './config.js';
import { CFG, initAudio, bindSettingsUI, updateAmbience, sfx } from './audio.js';
import { createScene, buildWorld, createFxPool, lam, box, glowTex } from './world.js';
import { setupGraphics } from './graphics.js';
import { createHud, setupCrouchSettings } from './hud.js';
import { createShop } from './shop.js';
import { VIEW, ARMS, FP, createWeapons } from './weapons.js';
import { SOLDIER, createEnemies } from './enemies.js';

const $ = (id) => document.getElementById(id);
const NOLOCK = new URLSearchParams(location.search).has('nolock');

// ============================================================ Scene & World
window.loadStage(15,'ENGINE READY');
const mobile = new URLSearchParams(location.search).get('controls') ??
  (matchMedia('(pointer:coarse)').matches && (navigator.maxTouchPoints || 'ontouchstart' in window) ? 'touch' : 'desktop');
const touchMode=mobile==='touch';
document.body.classList.toggle('mobile',touchMode);
const recovery=$('recovery');
function showRecovery() {
  recovery.hidden=false;
  recovery.querySelector('button').onclick=()=>location.reload();
}
let renderer;
try { renderer=new THREE.WebGLRenderer({antialias:!touchMode}); }
catch (error) { showRecovery(); throw error; }
renderer.domElement.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  showRecovery();
});
const profile = setupGraphics($('graphics'), renderer.capabilities.isWebGL2, touchMode);
document.body.classList.toggle('dusk', !profile.classic);
const [park, armModel] = profile.classic ? [null,null] :
  await Promise.all([import('./park.js'), import('./arms.js')]);
window.loadStage(30,'BUILDING CITY');
// Let each CPU-heavy setup phase paint its label before building more geometry.
const paintStage=()=>new Promise(resolve=>{
  const timer=setTimeout(resolve,100);
  requestAnimationFrame(()=>{clearTimeout(timer);setTimeout(resolve,0);});
});
await paintStage();
const view = createScene(renderer, $('game'), profile, park?.createSky());
const { scene, camera, sky, updateSun } = view;
const lighting = park?.createLighting(renderer, profile, view);
const lastSceneStats = { calls: 0, triangles: 0 };
function renderView() {
  lighting?.begin();
  // Compress foreground depth around the eye, preserving projected size
  // and the simulation pose when the knees come up into view.
  const depth = 1 - .69 * P.stance * THREE.MathUtils.smoothstep(-P.pitch,.32,.97);
  const hand = weapons.gun;
  if (depth < 1) {
    hand.position.multiplyScalar(depth);
    hand.scale.setScalar(depth);
  }
  renderer.render(scene, camera);
  if (depth < 1) {
    hand.position.multiplyScalar(1/depth);
    hand.scale.setScalar(1);
    hand.updateMatrixWorld();
  }
  lastSceneStats.calls = renderer.info.render.calls;
  lastSceneStats.triangles = renderer.info.render.triangles;
  lighting?.finish(camera);
}
const MAP = buildMap();
const colliders = MAP.colliders;
const grid = buildGrid(colliders);
const flow = new Int16Array(GRID_N * GRID_N);
const world = park ? park.buildPark(view, MAP, {...profile, wetMask:!!lighting}) : buildWorld(scene, MAP);
const { updateEnvironment } = world;
window.loadStage(55,'LOADING MODELS');
await paintStage();
const fx = createFxPool(scene);
const body = createBody(scene, profile.classic ? null : view.sunOffset, colliders, world.canopy, profile.preset);
const hud = createHud();

// ============================================================ Shared State
const S = { mode: 'menu', wave: -1, queue: [], spawnT: 0, interT: 0, time: 0, kills: 0, heads: 0, shots: 0, hits: 0, flowT: 0, alive: 0, money: 0, earned: 0 };
const P = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, hp: PL.hp, lastHurt: -99, wi: 0, grenades: PL.grenades, ads: false, bloom: 0, kick: 0 };
const enemies = [], hitMeshes = [], pickups = [];
const crouchMode = loadCrouchMode();
const movement = createMovement(P, colliders, crouchMode);
setupCrouchSettings(crouchMode, mode => {
  movement.setMode(mode);
  saveCrouchMode(mode);
});
const input = { firing: false, fireLatch: false, fireQueued: false, edgeTurn: 0 };

// ============================================================ Subsystems
let enemiesSys;
const weapons = createWeapons({
  scene, camera, colliders, S, P, enemies, hitMeshes, fx, hud, armModel, quality: profile.quality,
  onDamageEnemy: (e, dmg, head) => enemiesSys.damageEnemy(e, dmg, head),
  onDamagePlayer: (dmg, sx, sz) => damagePlayer(dmg, sx, sz),
  onM16Loaded: () => { for (const e of enemies) if (e.body && !e.handGun) enemiesSys.attachHandGun(e); },
});
enemiesSys = createEnemies({
  scene, colliders, grid, flow, MAP, S, P, enemies, hitMeshes, fx, hud,
  protoGuns: weapons.protoGuns,
  onSoldierLoaded: profile.classic ? weapons.buildFpArms : null,
  onDamagePlayer: (dmg, sx, sz) => damagePlayer(dmg, sx, sz),
  onExplode: (pos, r, dmg, byPlayer) => weapons.explode(pos, r, dmg, byPlayer),
  onDropPickup: (type, x, z) => addPickup(type, x, z),
});

// The r160 skinning shader needs GLSL ES 3.0. WebGL 1 uses the existing
// non-skinned characters and arms from the classic fallback.
let loaded=0;
const assetsReady = Promise.allSettled([
  weapons.loadViewModels(),
  renderer.capabilities.isWebGL2 ? enemiesSys.loadSoldier() : null,
  world.ready,
].map(task=>Promise.resolve(task).finally(()=>{
  window.loadStage(55+12*++loaded,loaded===3?'PREPARING VIEW':'LOADING SCENE');
}))).then(async () => {
  window.loadStage(100,'READY');
  await paintStage();
  $('launch').hidden=true;
  setupLaunch(touchMode,world.detailed);
  const btn = $('btnStart');
  btn.disabled = false;
  btn.textContent = 'DEPLOY';
});

// ============================================================ Player
function updatePlayer(dt) {
  if (input.edgeTurn && !document.pointerLockElement) P.yaw -= input.edgeTurn * 2.4 * dt;
  movement.update(dt, camera);
  const motion=body.update(P, dt);
  const sy=Math.sin(P.yaw), cy=Math.cos(P.yaw);
  camera.position.x+=cy*motion.side-sy*motion.forward;
  camera.position.z-=sy*motion.side+cy*motion.forward;
  camera.position.y-=motion.drop;
  if (S.time - P.lastHurt > PL.regenDelay && P.hp < PL.regenCap) P.hp = Math.min(PL.regenCap, P.hp + PL.regenRate * dt);
  camera.rotation.set(P.pitch, P.yaw, motion.roll);
  const cw = weapons.getW()[P.wi], fov = P.ads && cw.reloadT <= 0 ? (cw.def.zoomFov || 48) : P.sprinting ? 80 : 75;
  if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, 14 * dt); camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
}

function damagePlayer(dmg, sx, sz) {
  if (S.mode !== 'playing') return;
  P.hp -= dmg; P.lastHurt = S.time; sfx.hurt();
  let ang;
  if (sx !== undefined) {
    const vx = sx - P.pos.x, vz = sz - P.pos.z, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    ang = Math.atan2(vx * cy - vz * sy, -vx * sy - vz * cy);
  }
  hud.setHurt(Math.min(0.8, 0.3 + dmg / 40), ang);
  if (P.hp <= 0) endGame(false);
}

// ============================================================ Pickups (shared materials)
const pickupRedMat = new THREE.MeshBasicMaterial({ color: 0xd8281e });
const pickupGlowMats = {
  ammo:   new THREE.SpriteMaterial({ map: glowTex, color: 0x9fd36a, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }),
  med:    new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }),
  supply: new THREE.SpriteMaterial({ map: glowTex, color: 0xffb347, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }),
};

function addPickup(type, x, z) {
  const g = new THREE.Group();
  if (type === 'ammo') box(g, lam(0x55702f), 0.5, 0.3, 0.3, 0, 0, 0);
  else if (type === 'med') { box(g, lam(0xeeeeee), 0.42, 0.3, 0.3, 0, 0, 0); box(g, pickupRedMat, 0.14, 0.31, 0.31, 0, 0, 0); }
  else { box(g, lam(0x5a6a3c), 1.1, 0.8, 0.8, 0, 0, 0); box(g, lam(0xffb347), 1.12, 0.1, 0.82, 0, 0.2, 0); }
  const glow = new THREE.Sprite(pickupGlowMats[type] || pickupGlowMats.ammo);
  glow.scale.setScalar(type === 'supply' ? 4 : 1.8); g.add(glow);
  g.position.set(x, type === 'supply' ? 0.6 : 0.5, z); scene.add(g);
  pickups.push({ type, mesh: g, t: 0 });
}

function updatePickups(dt) {
  const W = weapons.getW();
  for (let i = pickups.length - 1; i >= 0; i--) {
    const k = pickups[i], m = k.mesh; k.t += dt; m.rotation.y += dt * 1.5; if (k.type !== 'supply') m.position.y = 0.5 + Math.sin(k.t * 3) * 0.08;
    if (Math.hypot(m.position.x - P.pos.x, m.position.z - P.pos.z) > (k.type === 'supply' ? 2 : 1.4)) { if (k.type !== 'supply' && k.t > 45) { scene.remove(m); pickups.splice(i, 1); } continue; }
    const r = W[0];
    if (k.type === 'ammo') { if (r.reserve >= r.def.maxReserve) continue; const n = Math.min(RULES.ammoPickup, r.def.maxReserve - r.reserve); r.reserve += n; hud.tip('+' + n + ' RIFLE AMMO'); }
    else if (k.type === 'med') { if (P.hp >= PL.hp) continue; P.hp = Math.min(PL.hp, P.hp + RULES.medPickup); hud.tip('+' + RULES.medPickup + ' HEALTH'); }
    else if (r.reserve >= r.def.maxReserve && P.hp >= PL.hp && P.grenades >= PL.maxGrenades) continue;
    else { r.reserve = Math.min(r.def.maxReserve, r.reserve + RULES.supplyAmmo); P.hp = Math.min(PL.hp, P.hp + RULES.supplyHeal); P.grenades = Math.min(PL.maxGrenades, P.grenades + RULES.supplyGrenades); for (const x of W) if (x.def.supply && x.owned) x.reserve = Math.min(x.def.maxReserve, x.reserve + x.def.supply); hud.tip('RESUPPLIED'); }
    sfx.pick(); scene.remove(m); pickups.splice(i, 1);
  }
}

// ============================================================ Waves & Flow
function startWave(n) {
  S.wave = n; const w = WAVES[n];
  S.queue = expandWave(w); S.spawnT = 0.5;
  hud.banner(w.name, `WAVE ${n + 1}`); hud.radio(w.radio);
}
function updateWaves(dt) {
  if (S.interT > 0) { if ((S.interT -= dt) <= 0) startWave(S.wave + 1); return; }
  if (S.queue.length) { if ((S.spawnT -= dt) <= 0 && S.alive < RULES.maxAlive) { enemiesSys.spawnEnemy(S.queue.pop()); S.spawnT = RULES.spawnGap; } }
  else if (S.alive === 0) {
    if (S.wave >= WAVES.length - 1) { endGame(true); return; }
    S.interT = RULES.intermission; hud.banner('REPELLED', `WAVE ${S.wave + 1}`, 2.5); hud.radio(STORY.supply, 6); hud.tip(touchMode?'ARMORY OPEN':'PRESS B — ARMORY');
    if (!pickups.some((p) => p.type === 'supply')) addPickup('supply', MAP.supply.x, MAP.supply.z);
  }
}

function setMode(m) {
  S.mode = m;
  document.body.classList.toggle('inPlay',m==='playing');
  if(m!=='playing') touch?.reset();
  else touch?.layout();
  $('menu').classList.toggle('hidden', m !== 'menu'); $('pause').classList.toggle('hidden', m !== 'paused');
  $('end').classList.toggle('hidden', m !== 'dead' && m !== 'won'); $('hud').classList.toggle('hidden', m === 'menu');
  $('shop').classList.toggle('hidden', m !== 'shop');
  if (m !== 'playing') {
    hud.setScope(false);
    movement.release();
    input.edgeTurn = 0;
  }
  weapons.gun.visible = m !== 'menu';
}

let lockFailed = false;
function lock() { if (NOLOCK || touchMode) return; try { const r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => { lockFailed = true; }); } catch { lockFailed = true; } }

function clearWorld() {
  body.reset();
  lighting?.reset();
  enemiesSys.clearEnemies();
  for (const p of pickups) scene.remove(p.mesh); pickups.length = 0;
  weapons.clearGrenades();
  fx.clearFx();
}

function toMenu() {
  clearWorld(); input.firing = false; P.ads = false;
  camera.fov = 75; camera.updateProjectionMatrix();
  if (document.pointerLockElement) document.exitPointerLock();
  setMode('menu');
}

const shop = createShop({
  S, P, getW: weapons.getW, setMode,
  onPauseInput: () => { input.firing = false; P.ads = false; },
  onResume: () => { last = performance.now(); lock(); },
});

function startGame() {
  initAudio();
  clearWorld();
  Object.assign(S, { wave: -1, queue: [], spawnT: 0, interT: RULES.firstDelay, time: 0, kills: 0, heads: 0, shots: 0, hits: 0, flowT: 0, alive: 0, money: 0, earned: 0 });
  P.pos.set(MAP.playerStart.x, 0, MAP.playerStart.z); P.vel.set(0, 0, 0);
  Object.assign(P, { yaw: 0, pitch: 0, hp: PL.hp, lastHurt: -99, grenades: PL.grenades, ads: false, bloom: 0, kick: 0 });
  movement.reset();
  weapons.resetWeapons(); input.firing = false; input.edgeTurn = 0;
  camera.fov = 75; camera.updateProjectionMatrix();
  hud.reset();
  setMode('playing'); lock();
  hud.banner('THE LAST BLOCK', 'HOLD THE PARK FOR SIX WAVES', 4); hud.radio(STORY.intro, 6.5);
}

function endGame(win) {
  setMode(win ? 'won' : 'dead'); input.firing = false;
  if (document.pointerLockElement) document.exitPointerLock();
  $('end').className = 'screen ' + (win ? 'win' : 'lose');
  $('endKicker').textContent = win ? 'MISSION COMPLETE' : `FELL ON WAVE ${S.wave + 1}`;
  $('endTitle').textContent = win ? 'THE BLOCK HOLDS' : 'LINE BROKEN';
  $('endText').textContent = win ? STORY.win : STORY.loss;
  $('stKills').textContent = S.kills; $('stHead').textContent = S.heads;
  $('stAcc').textContent = (S.shots ? Math.round(S.hits / S.shots * 100) : 0) + '%';
  $('stTime').textContent = Math.floor(S.time / 60) + ':' + String(Math.floor(S.time % 60)).padStart(2, '0');
}

function update(dt) {
  S.time += dt;
  updatePlayer(dt);
  if ((S.flowT -= dt) <= 0) { S.flowT = 0.35; flowField(grid, cellIx(P.pos.x), cellIx(P.pos.z), flow); }
  weapons.updateWeapons(dt, input);
  weapons.updateGrenades(dt);
  S.alive = enemiesSys.updateEnemies(dt);
  if (S.mode !== 'playing') return;
  updatePickups(dt); updateWaves(dt);
  touch?.update();
  hud.update(dt, { S, P, W: weapons.getW(), enemies, pickups, MAP });
}

const budget=profile.preset ? frameBudget(renderer,profile) : null;
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if(!recovery.hidden) return;
  if(budget && !budget(now,S.mode)) return;
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (S.mode === 'playing') update(dt);
  else if (S.mode === 'menu') {
    const t = now / 1000 * .06;
    if (profile.classic) {
      camera.position.set(Math.sin(t)*95, 38, 20+Math.cos(t)*95);
      camera.lookAt(0, 14, -10);
    } else {
      // Keep the entire orbit inside the clearing. Frame the bridge beside the menu.
      camera.position.set(1 + Math.sin(t)*5, 2.65+Math.sin(.7*t)*.45, 21+Math.cos(t)*2);
      camera.lookAt(-31, 7, -33);
    }
  }
  if (park) updateAmbience(dt, S.mode === 'playing', P, MAP);
  if (S.mode !== 'paused') fx.updateFx(dt);
  updateEnvironment(S.mode === 'menu' ? now / 1000 : S.time);
  updateSun(S.mode === 'menu' ? 0 : P.pos.x, S.mode === 'menu' ? 20 : P.pos.z);
  sky.position.copy(camera.position);
  renderView();
}

// ============================================================ Input
addEventListener('keydown', (e) => {
  if (S.mode === 'shop') { if (!e.repeat && (e.code === 'KeyB' || e.code === 'Escape')) { e.preventDefault(); shop.closeShop(); } return; }
  if (S.mode !== 'playing') return;
  if (e.ctrlKey || ['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape' && !document.pointerLockElement) { setMode('paused'); input.firing = false; return; }
  movement.down(e.code);
  if (e.code === 'KeyR') weapons.startReload();
  else if (/^Digit[1-9]$/.test(e.code)) {
    const W = weapons.getW(), w = W[+e.code.slice(5) - 1];
    if (w) { if (w.owned) weapons.switchWeapon(W.indexOf(w)); else hud.tip('BUY THE ' + w.def.name.toUpperCase() + ' IN THE ARMORY — B'); }
  }
  else if (e.code === 'KeyB') shop.openShop();
  else if (e.code === 'KeyG') weapons.throwGrenade();
});
addEventListener('keyup', (e) => movement.up(e.code));
addEventListener('blur', () => { movement.release(); input.firing = false; input.edgeTurn = 0; });
if (!touchMode) addEventListener('mousemove', (e) => {
  if (S.mode !== 'playing') return;
  const ex = e.clientX / innerWidth; input.edgeTurn = document.pointerLockElement ? 0 : ex < 0.12 ? -(1 - ex / 0.12) : ex > 0.88 ? (ex - 0.88) / 0.12 : 0;
  look(e.movementX,e.movementY,1);
});
function look(dx,dy,scale) {
  const s = scale * 0.0022 * CFG.sens * Math.min(1, camera.fov / 75) * (P.ads ? 0.85 : 1);
  P.yaw -= dx * s; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - dy * s));
}
if (!touchMode) addEventListener('mousedown', (e) => {
  if (S.mode !== 'playing') return;
  if (!NOLOCK && document.pointerLockElement !== renderer.domElement) lock();
  if (e.button === 0) { input.firing = true; input.fireLatch = false; input.fireQueued = true; } else if (e.button === 2) P.ads = true;
});
if (!touchMode) addEventListener('mouseup', (e) => { if (e.button === 0) input.firing = false; else if (e.button === 2) P.ads = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
let wheelT = 0;
addEventListener('wheel', () => {
  const t = performance.now(), W = weapons.getW();
  if (S.mode === 'playing' && t - wheelT > 300) { wheelT = t; let i = P.wi; do { i = (i + 1) % W.length; } while (!W[i].owned); weapons.switchWeapon(i); }
}, { passive: true });
document.addEventListener('pointerlockerror', () => { if (!lockFailed) { lockFailed = true; hud.tip('MOUSE LOCK UNAVAILABLE — TRY CHROME'); } });
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) lockFailed = false;
  const locked = document.pointerLockElement === renderer.domElement;
  if (!locked && S.mode === 'playing' && !NOLOCK) { setMode('paused'); input.firing = false; }
  else if (locked && S.mode === 'paused') { setMode('playing'); last = performance.now(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && S.mode === 'playing' && !NOLOCK) { if (document.pointerLockElement) document.exitPointerLock(); else setMode('paused'); } });
$('btnStart').addEventListener('click', () => touch ? touch.start(startGame) : startGame());
$('btnRestart').addEventListener('click', startGame);
$('btnMenu').addEventListener('click', toMenu);
$('btnEndMenu').addEventListener('click', toMenu);
$('btnResume').addEventListener('click', () => { if (touchMode || NOLOCK || lockFailed) { setMode('playing'); last = performance.now(); } else lock(); });
const touch=touchMode ? installTouch({P,S,input,movement,weapons,shop,setMode,look}) : null;
bindSettingsUI();

setMode('menu');
requestAnimationFrame(frame);

// Test/debug hook: step() advances the simulation manually when the tab is in the background (rAF throttled)
window.__game = {
  sceneStats: () => ({ ...lastSceneStats }), postProcessing: !!lighting,
  CFG, assetsReady, profile, sceneryReady: world.detailed || Promise.resolve(), FP, ARMS, poseFpArms: weapons.poseFpArms, fpArms: weapons.fpArms,
  SOLDIER, placeHandGun: enemiesSys.placeHandGun, soldierReady: enemiesSys.soldierReady,
  VIEW, loadViewModels: weapons.loadViewModels, gun: weapons.gun, S, P, W: weapons.getW,
  enemies, pickups, MAP, startGame, spawnEnemy: enemiesSys.spawnEnemy, damageEnemy: enemiesSys.damageEnemy,
  fire: weapons.fire, throwGrenade: weapons.throwGrenade, keys: movement.keys, openShop: shop.openShop,
  closeShop: shop.closeShop, buy: shop.buy, toMenu, switchWeapon: weapons.switchWeapon, setMode,
  setFiring: (v) => { input.firing = v; input.fireLatch = false; },
  step(n = 1, dt = 1 / 60) {
    for (let i = 0; i < n && S.mode === 'playing'; i++) { update(dt); fx.updateFx(dt); }
    updateEnvironment(S.time); updateSun(P.pos.x, P.pos.z);
    sky.position.copy(camera.position);
    renderView();
  },
};
