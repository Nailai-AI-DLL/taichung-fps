// Web Audio procedural sound synthesizer + persisted user settings (sensitivity, volume, mute).
import { PLAYER } from './config.js';

const SETTINGS_KEY = 'lastblock_settings';
const rand = Math.random;

export const CFG = { sens: 1, vol: 0.45, mute: false };
try {
  const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  if (typeof saved.sens === 'number' && saved.sens >= 0.2 && saved.sens <= 2.5) CFG.sens = saved.sens;
  if (typeof saved.vol === 'number' && saved.vol >= 0 && saved.vol <= 1) CFG.vol = saved.vol;
  if (typeof saved.mute === 'boolean') CFG.mute = saved.mute;
} catch {}

let AC = null, master = null, noiseBuf = null, street = null;
const ear = { x: 0, z: 0, yaw: 0 };
const SOUND_SPEED = 343;

export function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(CFG)); } catch {}
}

export function applyAudioGain() {
  if (master) master.gain.value = CFG.mute ? 0 : CFG.vol;
}

export function syncSettingsUI() {
  for (const el of document.querySelectorAll('[data-setting="sens"]')) el.value = String(CFG.sens);
  for (const el of document.querySelectorAll('[data-out="sens"]')) el.textContent = CFG.sens.toFixed(1) + '×';
  for (const el of document.querySelectorAll('[data-setting="vol"]')) el.value = String(Math.round(CFG.vol * 100));
  for (const el of document.querySelectorAll('[data-setting="mute"]')) {
    el.textContent = CFG.mute ? 'MUTED' : 'MUTE';
    el.classList.toggle('on', CFG.mute);
  }
}

export function bindSettingsUI() {
  for (const el of document.querySelectorAll('[data-setting="sens"]')) {
    el.addEventListener('input', (e) => { CFG.sens = +e.target.value; syncSettingsUI(); saveSettings(); });
  }
  for (const el of document.querySelectorAll('[data-setting="vol"]')) {
    el.addEventListener('input', (e) => {
      CFG.vol = +e.target.value / 100;
      if (CFG.vol > 0 && CFG.mute) CFG.mute = false;
      applyAudioGain(); syncSettingsUI(); saveSettings();
    });
  }
  for (const el of document.querySelectorAll('[data-setting="mute"]')) {
    el.addEventListener('click', () => { CFG.mute = !CFG.mute; applyAudioGain(); syncSettingsUI(); saveSettings(); });
  }
  syncSettingsUI();
}

export function initAudio() {
  if (AC) { ambience?.(0, false); AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); applyAudioGain(); 
    // Many shots at once are held together by a limiter instead of clipping.
    const limit = AC.createDynamicsCompressor();
    limit.threshold.value = -14; limit.knee.value = 10; limit.ratio.value = 9; limit.attack.value = .002; limit.release.value = .16;
    master.connect(limit).connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
    // Shots and blasts also travel along the street and come back off the towers.
    street = AC.createGain();
    const echo = AC.createConvolver(), wet = AC.createGain();
    echo.normalize = false; echo.buffer = streetEcho(AC); wet.gain.value = 1;
    street.connect(echo).connect(wet).connect(master);
  } catch { AC = null; }
}

// The answer of a street of tall buildings: a few separate returns, then a dull, fading wash.
export function streetEcho(context, seconds = 2.2) {
  const rate = context.sampleRate, buffer = context.createBuffer(2, Math.round(rate * seconds), rate);
  for (let c = 0; c < 2; c++) {
    const d = buffer.getChannelData(c); let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / rate, k = .30 * Math.exp(-t * 1.6) + .02;    // the highs go first
      low += ((rand() * 2 - 1) - low) * k;
      d[i] = low * .052 * Math.exp(-t * 2.7) * Math.min(1, t / .05);
    }
    for (const [at, level] of [[.071, .20], [.118, .15], [.194, .13], [.283, .08], [.41, .05]]) {
      const start = Math.round((at + c * .009 * (1 + at * 6)) * rate); let l = 0;
      for (let i = 0; i < rate * .02 && start + i < d.length; i++) { l += ((rand() * 2 - 1) - l) * .35; d[start + i] += l * level * Math.exp(-i / rate * 190); }
    }
  }
  return buffer;
}

// A fixed set of looping sources, including heel, sole and cloth.
// They share the existing noise sample and master volume. Re-entering play
// never starts a second soundscape or allocates a source for every step.
let ambience;
function createAmbience() {
  const bus = AC.createGain();
  bus.gain.value = 0;
  bus.connect(master);

  function layer(rate, hz, q, pan) {
    const source = AC.createBufferSource(), filter = AC.createBiquadFilter(), gain = AC.createGain();
    source.buffer = noiseBuf;
    source.loop = true;
    source.playbackRate.value = rate;
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain);
    const stereo = AC.createStereoPanner?.();
    if (stereo) {
      stereo.pan.value = pan;
      gain.connect(stereo).connect(bus);
    } else gain.connect(bus);
    source.start(0, rand());
    return { gain: gain.gain, frequency: filter.frequency, pan: stereo?.pan };
  }
  const wind = layer(.223, 354, .74, -.48), leaves = layer(.469, 2590, .87, .57);
  const city = layer(.157, 102, .9, 0), heel = layer(.687, 139, 1.8, 0), sole = layer(.93, 1300, .85, 0);
  const cloth = layer(.76, 1600, .93, 0);
  const movement = [heel, sole, cloth], blaze = layer(.31, 210, .6, 0);
  let nextCrackle = 0;
  let active = false, nextGust = 0;
  let lastStride, lastCrouch, lastLanding, nextStep, nextRustle;
  function silence() {
    if (!active) return;
    const now = AC.currentTime;
    bus.gain.setTargetAtTime(0, now, .028);
    for (const voice of movement) {
      voice.gain.cancelScheduledValues(now);
      voice.gain.setTargetAtTime(0, now, .008);
    }
    active = false;
  }
  // The next animation frame may be suspended as soon as the tab is hidden.
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });

  function impact(voice, time, hz, peak, duration, attack, pan) {
    voice.pan?.setTargetAtTime(pan, time, .005);
    voice.frequency.setValueAtTime(hz * (.92 + rand()*.16), time);
    voice.gain.cancelScheduledValues(time);
    voice.gain.setValueAtTime(0, time);
    voice.gain.linearRampToValueAtTime(peak, time + attack);
    voice.gain.exponentialRampToValueAtTime(.0001, time + duration);
    voice.gain.setValueAtTime(0, time + duration + .005);
  }

  // A jacket swishes down in pitch as folds press together, then opens up
  // on rising. Hold the current level when the movement reverses mid-sweep.
  function rustle(now, from, to, peak, duration, pan) {
    const { gain, frequency } = cloth;
    cloth.pan?.setTargetAtTime(pan, now, .02);
    frequency.cancelScheduledValues(now);
    frequency.setValueAtTime(from, now);
    frequency.exponentialRampToValueAtTime(to, now + duration);
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else {
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
    }
    gain.linearRampToValueAtTime(peak, now + duration*.24);
    gain.linearRampToValueAtTime(peak*.53, now + duration*.55);
    gain.exponentialRampToValueAtTime(.0001, now + duration);
    gain.setValueAtTime(0, now + duration + .005);
  }

  return function update(dt, playing, P, MAP, fires = []) {
    if (!playing || CFG.mute || !CFG.vol || document.hidden || AC.state !== 'running') {
      silence();
      return;
    }
    const now = AC.currentTime, { x, z } = P.pos;
    // The nearest fire roars softly and spits now and then.
    if (now >= nextCrackle) {
      let near = null, gap = 26;
      for (const f of fires) if (f.flames) { const d = Math.hypot(f.x - x, f.z - z); if (d < gap) { gap = d; near = f; } }
      const level = near ? (1 - gap / 26) ** 2 : 0;
      blaze.gain.setTargetAtTime(.16 * level, now, .2);
      if (near) { const at = bearing(near); blaze.pan?.setTargetAtTime(at * .7, now, .1); if (rand() < .7) noise(.16 * level * rand(), .008 + rand() * .03, 1500 + rand() * 4200, 'bandpass', { pan: at * .7 }); }
      nextCrackle = now + .05 + rand() * .22;
    }
    // Use the same grounded gait phase as the camera. Each half-cycle
    // represents one step, independent of frame rate and movement speed.
    const stride = Math.floor(P.bob / Math.PI);
    const landing = P.onGround && P.landing > 0;
    if (!active) {
      lastStride = stride;
      lastCrouch = P.crouch;
      lastLanding = landing;
      nextGust = nextStep = nextRustle = now;
      active = true;
      bus.gain.setTargetAtTime(1, now, .11);
    }
    if (P.crouch !== lastCrouch) {
      const duration = P.crouch ? PLAYER.lowerTime :
        P.sprinting || !P.onGround ? PLAYER.fastRiseTime : PLAYER.riseTime;
      if (P.crouch) rustle(now, 2140, 810, .078, duration, -.07);
      else rustle(now, 940, 2340, .068, duration, .07);
      nextRustle = now + duration;
    }
    const landed = landing && !lastLanding;
    const step = P.onGround && stride !== lastStride && now >= nextStep;
    lastCrouch = P.crouch;
    lastStride = stride;
    lastLanding = landing;
    if (!step && !landed && now < nextGust) return;
    const block = MAP.blocks.find(b => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1);
    const grass = block?.green && P.pos.y < .35;
    if (now >= nextGust) {
      const gust = (.5 + .5*Math.sin(now*.73)*Math.cos(now*.41)) * (.8 + rand()*.28);
      wind.gain.setTargetAtTime(.018 + gust*.022, now, .62);
      wind.frequency.setTargetAtTime(240 + gust*240, now, .52);
      leaves.gain.setTargetAtTime((grass ? .0075 : .002) * (.6 + gust), now, .32);
      city.gain.setTargetAtTime(grass ? .027 : .046, now, .62);
      city.pan?.setTargetAtTime(-.45 * Math.sin(P.yaw), now, .21);
      nextGust = now + .24;
    }
    if (step || landed) {
      if (landed) nextStep = now + .14;
      const side = stride % 2 ? -1 : 1;
      const pan = landed ? 0 : side*.18;
      const low = P.stance ?? Number(P.crouch);
      const scale = (landed ? 1.46 : P.sprinting ? 1.21 : 1) * (.87 + rand()*.18);
      const heelHz = grass ? 112 : block ? 177 : 142;
      const soleHz = grass ? 2460 : block ? 1670 : 1130;
      // Rolling onto a bent leg softens the heel more than the sole.
      impact(heel, now, heelHz*(landed ? .86 : 1), .48*scale*(1-.71*low),
        landed ? .22 : .143, .009+.012*low, pan);
      impact(sole, now+.023, soleHz*(1-.26*low), (grass ? .087 : .125)*scale*(1-.6*low),
        grass ? .2 : block ? .08 : .124, .009+.007*low, pan);
      if (now >= nextRustle) {
        const peak = landed ? .054 : .013 + .025*low;
        rustle(now, 1700+270*side, 1070, peak, landed ? .2 : .13, pan*.5);
      }
    }
  };
}

export function updateAmbience(dt, playing, P, MAP, fires) {
  ear.x = P.pos.x; ear.z = P.pos.z; ear.yaw = P.yaw;
  if (!AC || !master || !noiseBuf) return;
  if (!ambience && playing) ambience = createAmbience();
  ambience?.(dt, playing, P, MAP, fires);
}

// Left (-1) to right (1) of the listener
export function bearing(at, from = ear) {
  const x = at.x - from.x, z = at.z - from.z, l = Math.hypot(x, z);
  return l < .5 ? 0 : (x * Math.cos(from.yaw) - z * Math.sin(from.yaw)) / l;
}

// Every one-shot runs through here. pan: -1 to 1, dull: cut-off of what the air lets through, send: share that reaches
// the street, delay: seconds until it is heard.
function route(gain, { pan = 0, dull = 0, send = 0 } = {}) {
  let out = gain;
  if (dull && dull < 12000) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = dull; out.connect(f); out = f; }
  if (send && street) { const s = AC.createGain(); s.gain.value = send; out.connect(s).connect(street); }
  if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(p); out = p; }
  out.connect(master);
}

function noise(vol, dur, freq, type = 'lowpass', o = {}) {
  if (!AC || vol < 0.004) return;
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), t = AC.currentTime + (o.delay || 0);
  s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = 0.7 + rand() * 0.6; f.type = type; f.frequency.setValueAtTime(freq, t); if (o.q) f.Q.value = o.q;
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(o.rise ? .0001 : vol, t); if (o.rise) g.gain.exponentialRampToValueAtTime(vol, t + o.rise);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  s.connect(f).connect(g); route(g, o); s.start(t, rand() * 0.5); s.stop(t + dur + 0.02);
}

function tone(f0, f1, dur, vol, type = 'sine', o = {}) {
  if (!AC || vol < 0.004) return;
  const n = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + (o.delay || 0);
  n.type = type; n.frequency.setValueAtTime(f0, t); n.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  n.connect(g); route(g, o); n.start(t); n.stop(t + dur + 0.02);
}

// How a sound from there arrives here: quieter, duller, later, and with more of the street in it.
export function reach(d, at, soft = 18) {
  return { v: 1 / (1 + d / soft), pan: at ? bearing(at) * Math.min(.85, d / 6) : 0, dull: 15000 / (1 + d / 22), delay: Math.min(.4, d / SOUND_SPEED), send: Math.min(1.6, .5 + d / 60) };
}

// A shot is a crack, the burst of gas behind it, a thump in the chest and the action running, one on top of the other.
function gunshot({ crack, gas, length, thump, low = 48, action = .1, send = .8 }) {
  noise(crack, .014, 5200, 'highpass');
  noise(gas, length, 5200, 'lowpass', { to: 420, send });
  noise(gas * .55, length * .5, 900, 'bandpass', { q: .8 });
  tone(low * 3.4, low, length * .9, thump, 'sine', { send: send * .4 });
  tone(low * 6, low * 1.6, .035, thump * .4, 'triangle');
  if (action) noise(action, .022, 3600, 'bandpass', { q: 2.5, delay: .045 + rand() * .012 });
}

export const sfx = {
  rifle() { gunshot({ crack: .42, gas: .74, length: .15, thump: .62, low: 50, action: .10, send: .75 }); },
  pistol() { gunshot({ crack: .38, gas: .62, length: .12, thump: .50, low: 70, action: .09, send: .6 }); },
  sniper() { gunshot({ crack: .5, gas: .8, length: .34, thump: .72, low: 36, action: 0, send: 1.5 }); },
  magnum() { gunshot({ crack: .42, gas: .68, length: .22, thump: .6, low: 44, action: 0, send: 1.1 }); },
  enemy(d, at) {
    const o = reach(d, at), v = .42 * o.v;
    noise(v * .5, .012, 4200, 'highpass', o); noise(v, .13, 3400, 'lowpass', { ...o, to: 380 }); tone(150, 48, .10, v * .7, 'sine', o);
  },
  boom(d = 0, at) {
    const o = reach(d, at, 30);
    noise(.55 * o.v, .03, 3800, 'highpass', o); noise(1.0 * o.v, 1.1, 2600, 'lowpass', { ...o, to: 90, send: 1.6 });
    tone(105, 24, .75, .95 * o.v, 'sine', o); tone(58, 20, 1.2, .4 * o.v, 'sine', o);
    // Earth and stones coming down again
    for (let i = 0; i < 9; i++) noise(.11 * o.v * rand(), .02 + rand() * .05, 700 + rand() * 2600, 'bandpass', { ...o, send: 0, delay: o.delay + .35 + rand() * 1.1 });
  },
  // What the bullet struck, by the names in effects.js
  impact(kind = 'block', d = 0, at) {
    const o = { ...reach(d, at, 9), send: .12 }, v = o.v * .95; o.delay = Math.min(.2, d / 800); if (v < .02) return;
    if (kind === 'glass') {
      noise(v * .5, .05, 5200, 'highpass', o);
      for (let i = 0; i < 6; i++) { const f = 2600 + rand() * 4200; tone(f, f * .985, .05 + rand() * .16, v * .16, 'sine', { ...o, delay: o.delay + i * .024 + rand() * .05 }); }
    } else if (kind === 'car' || kind === 'bus' || ['container', 'crate', 'truck', 'kiosk', 'shelter'].includes(kind)) {
      const f = kind === 'container' ? 330 : kind === 'bus' || kind === 'truck' ? 460 : 720;
      noise(v * .7, .03, 3200, 'bandpass', o);
      for (const [k, l] of [[1, .22], [1.51, .15], [2.76, .10], [4.3, .06]]) tone(f * k * (.97 + rand() * .06), f * k * .98, l, v * .26 / k ** .4, 'triangle', o);
    } else if (['sandbag', 'hesco', 'grass', 'pallet', 'planter', 'tree'].includes(kind)) {
      noise(v * .8, .09, 620, 'lowpass', o); tone(140, 60, .06, v * .5, 'sine', o); noise(v * .14, .22, 2400, 'bandpass', { ...o, delay: o.delay + .03 });
    } else if (kind !== 'open') {
      noise(v * .75, .035, 2600, 'bandpass', o); tone(420, 150, .03, v * .3, 'triangle', o);
      for (let i = 0; i < 3; i++) noise(v * .12, .02, 1800 + rand() * 1800, 'bandpass', { ...o, delay: o.delay + .06 + rand() * .22 });
    }
  },
  // A round going by
  pass() { const side = rand() < .5 ? -1 : 1; noise(.34, .018, 4600, 'highpass', { pan: side * .6 }); noise(.26, .19, 3600, 'bandpass', { to: 900, q: 3, pan: side * .8, delay: .006 }); },
  hit() { tone(1700, 1500, 0.035, 0.18, 'square'); },
  head() { tone(2500, 1900, 0.07, 0.22, 'square'); },
  kill() { tone(700, 1050, 0.1, 0.16, 'triangle'); },
  empty() { tone(900, 800, 0.03, 0.12, 'square'); },
  // Short one-shots follow the animation clock, never a wall-clock timer.
  gesture(cue) {
    if(cue==='cloth') noise(.052,.19,850,'bandpass');
    if(cue==='glove') noise(.074,.115,1650,'bandpass');
    if(cue==='unlatch') { noise(.10,.030,3400,'highpass'); tone(820,430,.028,.030,'triangle'); }
    if(cue==='seat') { noise(.17,.050,2300); tone(330,120,.060,.075,'triangle'); }
    // Metal running back on its rails, and home against the barrel
    if(cue==='open') { noise(.12,.095,2900,'bandpass'); tone(640,360,.045,.026,'triangle'); }
    if(cue==='shut') { noise(.21,.055,3100); tone(470,150,.055,.080,'square'); }
    if(cue==='grip') {
      noise(.068,.086,1270);
      tone(195,88,.065,.042);
    }
  },
  hurt() { tone(130, 60, 0.16, 0.5); noise(0.2, 0.1, 500); },
  pick() { tone(620, 930, 0.12, 0.2, 'triangle'); },
  radio() { tone(1250, 1250, 0.06, 0.07, 'square'); setTimeout(() => tone(1650, 1650, 0.06, 0.07, 'square'), 90); },
  drone(d, at) {
    const o = { ...reach(d, at, 10), delay: 0, send: 0 };
    // Four motors, never quite in tune, with the blades on top
    for (const f of [196, 203, 211]) tone(f, f * (.97 + rand() * .06), .38, .075 * o.v, 'sawtooth', { ...o, dull: Math.min(o.dull, 2600) });
    noise(.05 * o.v, .36, 1500, 'bandpass', { ...o, rise: .05, q: 1.4 });
  },
};
