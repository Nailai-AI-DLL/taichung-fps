// DUSK first-person animation, in camera space. The camera, collision body
// and movement clock are inputs only. The returned pose is reused each tick.
import * as THREE from '../vendor/three.module.min.js';
import { PLAYER } from './config.js';

const { sin, cos, exp } = Math;
const limit = x => Math.max(-1, Math.min(1, x));

// Closed form of a critically damped spring under a constant target. This
// keeps velocity continuous through a change of direction, even at low FPS.
function spring() {
  let value = 0, speed = 0;
  return {
    reset() { value = speed = 0; },
    step(target, rate, dt) {
      const offset = value - target, velocity = speed + rate * offset;
      const decay = exp(-rate * dt);
      speed = (speed - velocity * rate * dt) * decay;
      value = target + (offset + velocity * dt) * decay;
      return value;
    },
  };
}

export function createViewMotion() {
  const anchor = new THREE.Vector3(), target = new THREE.Vector3();
  const pose = { inverse: new THREE.Quaternion(), shift: new THREE.Vector3() };
  const momentum = spring(), balance = spring();
  const run = spring(), reach = spring(), lean = spring(), flight = spring();
  const vertical = spring(), contact = spring(), shoulder = spring();
  let lastId, yaw, pitch, turn, nod, weight, focus;
  function reset() {
    lastId = undefined;
    turn = nod = weight = focus = 0;
    for (const damper of [momentum, balance, run, reach, lean, flight, vertical, contact, shoulder]) damper.reset();
  }
  reset();

  function update(group, id, P, dt, time, x, y, z, ads, cycle, phase=0, swap=0) {
    target.set(x, y, z);
    if (lastId === undefined) {
      yaw = P.yaw;
      pitch = P.pitch;
      anchor.copy(target);
      focus = Number(ads);
    }
    lastId = id;
    const follow = 1 - exp(-16 * dt);
    anchor.lerp(target, follow);
    focus += (Number(ads) - focus) * follow;
    const response = dt > 0 ? .16 / dt : 0;
    turn += follow * (limit((P.yaw - yaw) * response) - turn);
    nod += follow * (limit((P.pitch - pitch) * response) - nod);
    yaw = P.yaw;
    pitch = P.pitch;

    // Motion follows planted feet. Preserve momentum between the last
    // running step and takeoff without continuing to stride in mid-air.
    const stride = P.gait ?? 0, low = P.stance ?? 0;
    const offGround = P.onGround === false;
    const lateral = (P.vel.x * cos(yaw) - P.vel.z * sin(yaw)) / PLAYER.walk;
    const strafe = lean.step(limit(lateral) * stride, 23, dt);
    const airborne = flight.step(offGround ? 1 : 0, 23, dt);
    const rise = vertical.step(offGround ? limit(P.vel.y / PLAYER.jump) : 0, 32, dt);
    const landing = contact.step(P.landing ?? 0, 39, dt);
    const drop = low - reach.step(low, 23, dt);
    const settle = landing - shoulder.step(landing, 19, dt);
    const sprint = run.step(P.sprinting ? (offGround ? .48 : stride) : 0, 21, dt);
    weight += (1 - exp(-15 * dt)) * (stride * (1 - .42 * low) - weight);
    // The shoulders coast briefly past the hips when braking or reversing.
    const speed = limit(-(P.vel.x*sin(yaw)+P.vel.z*cos(yaw))/PLAYER.sprint);
    const brake = momentum.step(speed, 17, dt) - speed;
    const transfer = balance.step(lateral, 17, dt) - lateral;
    const drift = (1 - .94 * focus) * (1 - .84 * cycle);

    // Rounded inhalation, slightly longer release. The slow secondary
    // sway keeps consecutive breaths from tracing the same little circle.
    const clock = time * 1.72 + .13 * sin(.68 * time);
    const breath = (.87 * sin(clock) - .13 * cos(2 * clock)) * (1 - .72 * weight);
    const sway = sin(.5 * clock + .37) * (1 - weight);
    const step = P.bob;
    const swing = cos(step - .43) * weight;
    const bounce = (-.77 * cos(2 * step - .96) - .23 * cos(4 * step - 1.68)) * weight;
    const pump = sin(step - .43) * weight;

    // The chest turns across the view in a run. On landing the hands
    // follow the body down, briefly rebound, then settle at their rest pose.
    pose.shift.set(
       .036*transfer + .0026*sway + swing*(.014+.014*sprint) + .015*turn - .016*strafe
        - .024*low - .058*sprint - .025*airborne,
      .004*breath + bounce*(.009+.008*sprint) - .011*nod + .024*drop
        + .012*low - .019*sprint - .029*rise - .031*landing - .021*settle,
      -.046*brake - .002*breath + .007*pump + .012*drop - .018*low + .019*sprint
        + .016*airborne - .021*landing
    ).multiplyScalar(drift);
    group.position.copy(anchor).add(pose.shift);

    const pitchOffset = -.071*brake + .006*breath + .013*bounce - .016*nod + .047*drop
      + .025*low - .092*sprint - .067*rise - .07*landing - .06*settle;
    const yawOffset = .005*sway + .017*turn + .032*strafe + swing*(.018+.039*sprint)
      + .074*low + .78*sprint + .19*airborne;
    const roll = .049*transfer + .005*breath - .023*turn + .063*strafe + .026*pump + .053*low
      + sprint*(.19+.043*swing) + .086*airborne - .044*landing;
    group.rotation.set(pitchOffset*drift, yawOffset*drift, roll*drift, 'YXZ');
    pose.inverse.copy(group.quaternion).invert();
    const smooth=THREE.MathUtils.smoothstep;
    const exchange=smooth(swap,0,1);
    const lift=smooth(phase,0,.23)-smooth(phase,.69,1);
    const reachOut=smooth(phase,.12,.39)-smooth(phase,.54,.83);
    const returnBeat=smooth(phase,.56,.69)-smooth(phase,.69,.87);
    pose.reachOut=reachOut;
    pose.returnBeat=returnBeat;
    pose.exchange=exchange;
    group.position.x+=-.085*lift+.024*returnBeat+.08*exchange;
    group.position.y+=.047*lift-.035*returnBeat-.56*exchange;
    group.position.z+=.043*lift-.03*exchange;
    group.rotation.x+=P.kick*.05+.12*lift-.105*returnBeat-.48*exchange;
    group.rotation.y+=.34*lift+.07*returnBeat+.21*exchange;
    group.rotation.z+=.49*lift-.11*returnBeat+.28*exchange;
    group.translateZ(P.kick*.035);


    pose.focus = focus;
    pose.breath = drift * breath;
    pose.pump = drift * pump;
    pose.swing = drift * swing;
    pose.low = drift * low;
    pose.sprint = drift * sprint;
    pose.air = drift * airborne;
    pose.drop = drift * drop;
    pose.contact = drift * landing;
    pose.turn = drift * (turn + .5 * strafe);
    return pose;
  }
  return { reset, update };
}
