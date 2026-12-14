// First-person locomotion. Input edges change intent, while the simulation
// clock drives the body and camera, including when the frame rate varies.
import { PLAYER as PL } from './config.js';
import { groundAt, resolveCircle } from './core.js';

const setting = 'lastblock_crouch_mode';
const modeOf = value => value === 'hold' || value === 'toggle' ? value : 'hybrid';
const clamp = t => Math.min(1, Math.max(0, t));
const ease = t => t * t * (3 - 2 * t);

export function loadCrouchMode() {
  try { return modeOf(localStorage.getItem(setting)); } catch { return 'hybrid'; }
}

export function saveCrouchMode(mode) {
  try { localStorage.setItem(setting, modeOf(mode)); } catch {}
}

export function createMovement(P, colliders, preference) {
  const keys = new Set(), holds = new Set();
  let mode = modeOf(preference), latched = false, jump = false, blockSprint = false;
  let phase = 0, impact = 0, elapsed = 0;
  let stickX=0,stickY=0,threshold=.86;
  function steer(x,y,sprintAt=.86) {
    threshold=sprintAt;
    stickX=x; stickY=y;
    if (!forwardRun()) blockSprint=false;
  }
  function finishTouchCrouch(tap) {
    // A jump or sprint can consume a pending hold before the finger lifts.
    if (tap && mode==='hybrid' && holds.has('ControlLeft')) {
      down('KeyC'); up('KeyC');
    }
    up('ControlLeft');
  }
  const forwardRun = () => stickY>=threshold || keys.has('KeyW') && !keys.has('KeyS') &&
    (keys.has('ShiftLeft') || keys.has('ShiftRight'));

  function down(code) {
    if (keys.has(code)) return;
    keys.add(code);
    if (code === 'Space') jump = true;
    if (code !== 'KeyC' && code !== 'ControlLeft' && code !== 'ControlRight') return;
    if (mode === 'toggle' || (mode === 'hybrid' && code === 'KeyC')) latched = !latched;
    else holds.add(code);
    // A deliberate crouch while running wins until the run chord is released.
    blockSprint = forwardRun() && (latched || holds.size > 0);
  }

  function up(code) {
    keys.delete(code);
    holds.delete(code);
    if (!forwardRun() || (!latched && !holds.size)) blockSprint = false;
  }

  function release() {
    // Pauses clear physical input, but preserve a deliberately latched stance.
    stickX=stickY=0;
    keys.clear();
    holds.clear();
    jump = blockSprint = false;
  }

  function setMode(value) {
    mode = modeOf(value);
    latched = false;
    release();
  }

  function reset() {
    release();
    latched = false;
    phase = impact = elapsed = 0;
    Object.assign(P, { eye: PL.eye, crouch: false, stance: 0, sprinting: false,
      onGround: true, bob: 0, gait: 0, landing: 0 });
  }

  function update(dt, camera) {
    const forward = stickY + Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    const right = stickX + Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    const sprint = forwardRun() && !blockSprint && !P.ads;
    const takeoff = jump && P.onGround;
    jump = false;
    if (sprint || takeoff) {
      // Consume holds too. A Ctrl still physically down after a jump or a
      // sprint must not force the player back down when they land or stop.
      latched = blockSprint = false;
      holds.clear();
    }
    P.sprinting = sprint;
    P.crouch = !takeoff && P.onGround && (latched || holds.size > 0);
    const duration = P.crouch ? PL.lowerTime :
      sprint || takeoff || !P.onGround ? PL.fastRiseTime : PL.riseTime;
    phase = clamp(phase + (P.crouch ? dt : -dt) / duration);
    P.stance = ease(phase);
    P.eye = PL.eye + (PL.eyeCrouch - PL.eye) * P.stance;

    const speed = P.crouch ? PL.crouch : sprint ? PL.sprint : PL.walk;
    const scale = speed * (P.ads ? PL.adsMul : 1) / Math.max(1,Math.hypot(forward, right));
    const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    const {pos, vel, onGround} = P;
    const x = pos.x, z = pos.z;
    const a = Math.min(1, (onGround ? 12 : 2.5) * dt);
    vel.x += ((-sy * forward + cy * right) * scale - vel.x) * a;
    vel.z += ((-cy * forward - sy * right) * scale - vel.z) * a;
    if (takeoff) vel.y = PL.jump;
    vel.y -= PL.gravity * dt;
    pos.addScaledVector(vel, dt);
    resolveCircle(pos, PL.radius, pos.y, 1.7, colliders);
    const floor = groundAt(pos.x, pos.z, pos.y, colliders);
    P.onGround = pos.y <= floor && !takeoff;
    if (P.onGround) {
      if (!onGround) {
        impact = clamp((-vel.y - 1) / (PL.jump - 1));
        elapsed = 0;
      }
      pos.y = floor;
      vel.y = 0;
    }

    // One half-cycle per planted foot. Use actual ground travel so that
    // pushing into a wall cannot generate head bob or audible footsteps.
    const travel = onGround && P.onGround ? Math.hypot(pos.x - x, pos.z - z) : 0;
    const velocity = dt > 0 && travel <= PL.sprint * dt + .001 ? travel / dt : 0;
    const run = clamp((velocity - PL.walk) / (PL.sprint - PL.walk));
    const step = PL.stepWalk + (PL.stepLow - PL.stepWalk) * P.stance + (PL.stepRun - PL.stepWalk) * run;
    if (velocity > 0) P.bob += Math.PI * travel / step;
    P.gait += (clamp(velocity / PL.walk) - P.gait) * (1 - Math.exp(-16 * dt));

    // Settle quickly on contact, then unload the knees over a longer arc.
    elapsed += dt;
    const t = clamp(elapsed / PL.landTime);
    P.landing = impact * 6.75 * t * (1 - t) * (1 - t);
    const swing = P.gait * (P.ads ? .28 : 1);
    const side = Math.cos(P.bob) * .016 * swing * (1 - .32 * P.stance);
    const lift = -Math.cos(2 * P.bob) * swing * (.032 - .018 * P.stance);
    const lean = .032 * P.stance + .022 * P.landing;
    camera.position.set(pos.x + cy * side - sy * lean, pos.y + P.eye + lift - .061 * P.landing,
      pos.z - sy * side - cy * lean);
  }

  reset();
  return { steer, finishTouchCrouch, keys, down, up, release, reset, setMode, update };
}
