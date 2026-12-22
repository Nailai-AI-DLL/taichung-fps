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

let AC = null, master = null, noiseBuf = null;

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
    master = AC.createGain(); applyAudioGain(); master.connect(AC.destination);
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand() * 2 - 1;
  } catch { AC = null; }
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
  const movement = [heel, sole, cloth];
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

  return function update(dt, playing, P, MAP) {
    if (!playing || CFG.mute || !CFG.vol || document.hidden || AC.state !== 'running') {
      silence();
      return;
    }
    const now = AC.currentTime, { x, z } = P.pos;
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

export function updateAmbience(dt, playing, P, MAP) {
  if (!AC || !master || !noiseBuf) return;
  if (!ambience && playing) ambience = createAmbience();
  ambience?.(dt, playing, P, MAP);
}

function noise(vol, dur, freq, type = 'lowpass') {
  if (!AC || vol < 0.005) return;
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(), t = AC.currentTime;
  s.buffer = noiseBuf; s.playbackRate.value = 0.7 + rand() * 0.6; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, rand() * 0.5, dur + 0.02);
}

function tone(f0, f1, dur, vol, type = 'sine') {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}

export const sfx = {
  rifle() { noise(0.55, 0.13, 3200); tone(160, 50, 0.09, 0.4, 'square'); },
  pistol() { noise(0.45, 0.09, 4500); tone(240, 70, 0.06, 0.3, 'square'); },
  sniper() { noise(0.85, 0.4, 1700); tone(130, 34, 0.28, 0.6, 'square'); },
  magnum() { noise(0.7, 0.2, 2600); tone(190, 45, 0.14, 0.5, 'square'); },
  enemy(d) { const v = 0.35 / (1 + d / 18); noise(v, 0.12, 1700); },
  boom(d = 0) { const v = 1 / (1 + d / 30); noise(0.9 * v, 1.0, 600); tone(90, 28, 0.6, 0.8 * v); },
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
  drone(d) { tone(210, 190, 0.12, 0.1 / (1 + d / 10), 'sawtooth'); },
};
