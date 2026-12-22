// Moving parts of the first-person weapons and the hands that work them.
// Presentation only: ammunition, reload time and fire rate stay with the simulation.
//
// Offsets are metres in gun-group space (x right, y up, z toward the camera). Reload keys are fractions
// of the reload time, so they follow config.js. Shot keys are seconds.

const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const between = (x, a, b) => ease((x - a) / (b - a));
const vec = (a = [0, 0, 0]) => a.slice();

// travel:   how far the bolt or slide moves
// kick:     seconds to run back and to close again after a shot (absent: worked by hand)
// drop:     the old magazine falls free. Otherwise the left hand takes it out.
// lean:     how far the magazine moves back for every metre it moves down
// seat:     the new magazine locks in     shut: the bolt or slide is let go, only after an empty magazine
// close:    where the left hand strikes the bolt catch, and press: how far it pushes
// lift:     how much further the gun comes up and tips while the magazine is changed: [up, back, pitch]
const wrap = { rest: [.95, 1.05, .55], thumb: [.6, .3] }, flat = { rest: [.3, .35, .2], thumb: [.3, .15] }, pinch = { rest: [.85, 1.05, .5], thumb: [.75, .3] };
export const MECHANISMS = {
  m16: {
    travel: .062, kick: [.020, .055], drop: true, lean: .03, seat: .58, shut: .765, lift: [.105, .02, .20],
    magazine: { at: [-.012, -.125, -.030], fingers: [.1, .45, -.9], palm: [1, 0, .1], elbow: [-.30, -.44, .25], grip: wrap },
    close: { at: [-.032, -.035, .012], fingers: [.15, .62, -.75], palm: [1, 0, 0], elbow: [-.32, -.36, .28], grip: flat }, press: [.013, 0, 0],
  },
  m9: {
    travel: .036, kick: [.026, .075], drop: true, lean: .15, seat: .56, shut: .765, lift: [.075, .01, .16],
    magazine: { at: [-.010, -.122, -.008], fingers: [.25, .3, -.9], palm: [.7, .75, 0], elbow: [-.24, -.44, .28], grip: wrap },
  },
  m24: {
    travel: .088, drop: false, lean: 0, seat: .54, lift: [.085, .02, .10],
    magazine: { at: [-.022, -.056, -.018], fingers: [.35, .2, -.9], palm: [.45, .9, 0], elbow: [-.34, -.40, .30], grip: wrap },
    // The turning handle, and when the right hand works it after a shot (seconds) and after an empty magazine
    handle: { turn: 1.12, axis: [-.0143, .0407], at: [.048, .020, .056], fingers: [-.38, .22, -.90], palm: [-.75, -.62, .15], elbow: [.20, -.40, .36], grip: pinch },
    //      reach, grab, up, back, hold, forward, down, home
    shot:  [.18, .35, .44, .58, .64, .78, .87, 1.10],
    empty: [.58, .645, .68, .75, .78, .84, .875, .965],
  },
  deagle: {
    travel: .046, kick: [.030, .095], drop: true, lean: .13, seat: .57, shut: .765, lift: [.08, .01, .16],
    magazine: { at: [-.010, -.130, -.026], fingers: [.25, .3, -.9], palm: [.7, .75, 0], elbow: [-.24, -.44, .28], grip: wrap },
  },
};
// Where the left hand meets a new magazine, out of view below the gun
const FETCH = [-.16, -.36, .08, .45];

// Sounds of a reload, in order: [fraction, cue]
export function reloadCues(id, empty) {
  const m = MECHANISMS[id] ?? MECHANISMS.m16;
  const cues = [[.03, 'cloth'], [m.drop ? .09 : .17, 'unlatch'], [.32, 'glove'], [m.seat, 'seat']];
  if (empty) cues.push(...(m.empty ? [[m.empty[2], 'open'], [m.empty[5], 'shut']] : [[m.shut, 'shut']]));
  cues.push([empty ? .93 : .8, 'grip']);
  return cues;
}

// Magazine offset and tilt at a reload fraction
export function magazineAt(m, p, out = [0, 0, 0, 0]) {
  const away = m.drop ? .27 : .36, back = m.drop ? .28 : .40;
  let k = 0, x = 0, y = 0;
  if (p > .09 && p < away && m.drop) {
    const t = (p - .09) / (away - .09); y = -.6 * t * t; k = .35 * t * t;
  } else if (p > .17 && p < back) {
    const out1 = between(p, .17, .24), out2 = between(p, .22, away);
    x = FETCH[0] * out2; y = -.05 * out1 + (FETCH[1] + .05) * out2; k = FETCH[3] * out2;
    out[0] = x; out[1] = y; out[2] = FETCH[2] * out2; out[3] = k; return out;
  } else if (p >= back && p < m.seat) {
    // Up to the well first, then straight in
    const near = between(p, back, m.seat - .09), push = between(p, m.seat - .08, m.seat), gap = -.075;
    x = FETCH[0] * (1 - near); y = FETCH[1] + (gap - FETCH[1]) * near - gap * push; k = FETCH[3] * (1 - near);
    out[0] = x; out[1] = y; out[2] = FETCH[2] * (1 - near) - m.lean * gap * near * (1 - push); out[3] = k; return out;
  }
  out[0] = x; out[1] = y; out[2] = -m.lean * y; out[3] = k;
  return out;
}

// How far a handle is turned and drawn back, and how much of the right hand is on it
function stroke(keys, t, out) {
  const [reach, grab, up, back, hold, forward, down, home] = keys;
  out.hand = between(t, reach, grab) - between(t, down, home);
  out.turn = between(t, grab, up) - between(t, forward, down);
  out.back = between(t, up, back) - between(t, hold, forward);
  return out;
}

const fields = ['at', 'fingers', 'palm', 'elbow', 'elbowAim'];
function copy(from, to, grips) {
  const grip = from.grip ?? grips[from.shape] ?? grips.grip;
  for (const f of fields) { const v = from[f] ?? from.elbow; for (let i = 0; i < 3; i++) to[f][i] = v[i]; }
  for (let i = 0; i < 3; i++) { to.grip.rest[i] = grip.rest[i]; to.grip.Index[i] = (grip.Index ?? grip.rest)[i]; }
  for (let i = 0; i < 2; i++) to.grip.thumb[i] = grip.thumb[i];
  to.padded = from.shape === 'foregrip' ? 1 : 0;
}
function blendTo(to, from, k, x, y, z) {
  if (k <= 0) return;
  for (const f of fields) {
    const v = from[f] ?? from.elbow, shift = f === 'at' ? [x, y, z] : f.startsWith('elbow') ? [x * .75, y * .75, z * .75] : [0, 0, 0];
    for (let i = 0; i < 3; i++) to[f][i] += (v[i] + shift[i] - to[f][i]) * k;
  }
  for (let i = 0; i < 3; i++) { to.grip.rest[i] += (from.grip.rest[i] - to.grip.rest[i]) * k; to.grip.Index[i] += (from.grip.rest[i] - to.grip.Index[i]) * k; }
  for (let i = 0; i < 2; i++) to.grip.thumb[i] += (from.grip.thumb[i] - to.grip.thumb[i]) * k;
  to.padded *= 1 - k;
}
const emptyHand = () => ({ at: vec(), fingers: vec(), palm: vec(), elbow: vec(), elbowAim: vec(), grip: { rest: vec(), Index: vec(), thumb: [0, 0] }, padded: 0 });

// reach: extra offset of the hand on a bolt handle, for arms with other proportions
export function createWeaponAction(arms, grips, sound = () => {}, reach = [0, 0, 0]) {
  const poses = {}, magazine = [0, 0, 0, 0], a = {}, b = {};
  const state = { back: 0, turn: 0, magazine, round: true, eject: false, lift: 0, tip: 0, hands: null };
  let current, clock;
  function reset() { current = undefined; clock = Infinity; }
  reset();

  // phase and blend: the reload gesture, see hand-action.js. empty: nothing left in the magazine. seconds: reload time
  function update(id, phase, blend, empty, seconds, dt) {
    const m = MECHANISMS[id], rest = arms[id];
    if (id !== current) { current = id; clock = Infinity; }
    const before = clock; clock += dt;
    state.eject = false; state.back = state.turn = state.lift = state.tip = 0; state.round = !empty || phase > .28;
    magazine.fill(0);
    if (!m || !rest) { state.hands = rest; return state; }
    const hands = poses[id] ??= { r: emptyHand(), l: emptyHand() };
    for (const key of ['r', 'l']) { copy(rest[key], hands[key], grips); hands[key].wide = key === 'r' && !rest[key].elbowAim; }
    state.hands = hands;

    if (phase > 0) {
      magazineAt(m, phase, magazine);
      for (let i = 0; i < 4; i++) magazine[i] *= blend;
      state.lift = blend * (between(phase, 0, .16) - between(phase, empty ? .84 : .64, empty ? .97 : .9));
    }

    // Bolt and slide
    if (m.kick) {
      if (clock < m.kick[0]) state.back = ease(clock / m.kick[0]);
      else if (clock < m.kick[0] + m.kick[1]) state.back = 1 - ease((clock - m.kick[0]) / m.kick[1]);
      if (empty) {
        const free = phase > 0 ? (phase - m.shut) * seconds : -1;    // seconds since it was let go
        if (clock >= m.kick[0] || free > 0) state.back = Math.max(state.back, .93 * (1 - clamp(free / .04)));
      }
    } else {
      stroke(m.shot, clock, a);
      stroke(m.empty, empty ? phase : 0, b);
      const k = phase > 0 ? blend : 0;
      state.back = Math.max(a.back, b.back * k); state.turn = Math.max(a.turn, b.turn * k);
      state.tip = Math.max(a.hand, b.hand * k);
      state.eject = before < m.shot[3] && clock >= m.shot[3];
      if (before < m.shot[2] && clock >= m.shot[2]) sound('open');
      if (before < m.shot[5] && clock >= m.shot[5]) sound('shut');
      // The palm rides the knob: around the bore, then back with the bolt
      const h = m.handle, angle = state.turn * h.turn, c = Math.cos(angle), s = Math.sin(angle), x = h.at[0] - h.axis[0], y = h.at[1] - h.axis[1];
      blendTo(hands.r, h, state.tip, x * c - y * s - x + reach[0], x * s + y * c - y + reach[1], state.back * m.travel + reach[2]);
    }
    state.back *= m.travel;

    // The left hand leaves the gun, brings a magazine, closes the action if it was empty, and returns.
    if (phase > 0) {
      const holds = !m.drop || phase >= .28;
      const hold = between(phase, .03, m.drop ? .22 : .13), [x, y, z] = holds ? magazine : FETCH;
      const work = empty && m.close ? between(phase, m.seat + .03, .70) : 0;
      // A pistol's slide stop is under the thumb of the returning hand.
      const leave = m.close && empty ? between(phase, m.shut + .02, .95) : between(phase, m.seat + .03, m.kick && !m.close ? m.shut : .80);
      const l = hands.l;
      if (work > 0) {
        blendTo(l, m.magazine, 1, 0, 0, 0);
        const push = between(phase, .71, m.shut) - between(phase, m.shut + .005, m.shut + .05);
        blendTo(l, m.close, work, m.press[0] * push, m.press[1] * push, m.press[2] * push);
      } else blendTo(l, m.magazine, hold, x, y, z);
      const from = poses.rest ??= emptyHand();
      copy(rest.l, from, grips);
      const back = Math.max(leave, 1 - blend);
      const padded = l.padded; blendTo(l, from, back, 0, 0, 0);
      l.padded = padded + (from.padded - padded) * back;
    }
    return state;
  }
  return { reset, update, shot(id) { current = id; clock = 0; } };
}
