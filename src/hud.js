// HUD updates (dirty-checked DOM writes) and throttled 20 FPS minimap rendering.
import { WAVES } from './config.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);

export function setupCrouchSettings(mode, onChange) {
  const controls = document.querySelectorAll('select[data-crouch-mode]');
  const hints = document.querySelectorAll('[data-crouch-help]');
  const help = {
    hybrid: 'Tap C to toggle crouch or hold Ctrl to crouch.',
    toggle: 'Tap C or Ctrl to crouch. Tap again to stand.',
    hold: 'Hold C or Ctrl to crouch. Release to stand.',
  };
  if(document.body.classList.contains('mobile')) Object.assign(help,{
    hybrid:'Tap to toggle crouch. Hold for a temporary crouch.',
    toggle:'Tap to toggle crouch.',hold:'Hold to crouch.'
  });
  function sync(value) {
    for (const control of controls) control.value = value;
    for (const hint of hints) hint.textContent = help[value];
  }
  for (const control of controls) control.addEventListener('change', () => {
    sync(control.value);
    onChange(control.value);
  });
  sync(Object.hasOwn(help, mode) ? mode : 'hybrid');
}

export function createHud() {
  const el = {
    hpbar: $('hpbar'), hpfill: $('hpbar').firstElementChild, hpnum: $('hpnum'), stance: $('stance'),
    ammo: $('ammo'), wname: $('wname'), gren: $('gren'), money: $('money'),
    scope: $('scope'), wave: $('wave'), left: $('left'), banner: $('banner'),
    radio: $('radio'), rtext: $('radiotext'), hit: $('hit'), vign: $('vign'),
    dmg: $('dmgdir'), cross: $('cross'), feed: $('feed'), tip: $('tip'),
  };
  const mobile=document.body.classList.contains('mobile');
  const mapCtx = $('map').getContext('2d');
  let bannerT = 0, radioT = 0, hitT = 0, vignT = 0, dmgT = 0, dmgAng = 0, tipT = 0, mapT = 0;

  // Cached values to avoid redundant DOM writes every frame
  const prev = { hp: -1, stance: '', wname: '', ammoKey: '', gren: -1, money: -1, wave: '', left: '', crossOp: -1, scope: false };

  function banner(big, small, dur = 3.2) {
    el.banner.firstElementChild.textContent = big;
    el.banner.lastElementChild.textContent = small;
    el.banner.style.opacity = 1;
    bannerT = dur;
  }
  function radio(text, dur = 7) { el.rtext.textContent = text; el.radio.style.opacity = 1; radioT = dur; sfx.radio(); }
  function tip(text) { el.tip.textContent = text; el.tip.style.opacity = 1; tipT = 1.6; }
  function feed(text, hs) {
    const d = document.createElement('div'); d.textContent = text; if (hs) d.className = 'hs';
    el.feed.prepend(d); setTimeout(() => d.remove(), 2700);
    while (el.feed.children.length > 5) el.feed.lastChild.remove();
  }
  function hitMarker(head) { el.hit.className = head ? 'head' : ''; hitT = 0.16; head ? sfx.head() : sfx.hit(); }
  function setHurt(vign, ang, source, amount) {
    vignT = Math.max(vignT, vign);
    if (ang !== undefined) {
      dmgAng = ang; dmgT = 1;
      el.dmg.lastElementChild.textContent=source+'  −'+Math.ceil(amount)+' HP';
    }
  }
  function setScope(on) {
    if (prev.scope === on) return;
    prev.scope = on;
    el.scope.style.display = on ? 'block' : 'none';
    el.cross.style.visibility = on ? 'hidden' : 'visible';
  }
  function setStance(stance) {
    if (prev.stance === stance) return;
    prev.stance = stance;
    el.stance.dataset.stance = stance;
    if (stance) el.stance.setAttribute('aria-label', stance === 'crouch' ? 'Crouching' : 'Sprinting');
    else el.stance.removeAttribute('aria-label');
  }
  function reset() {
    dmgT=vignT=0;
    el.dmg.style.opacity=el.vign.style.opacity='0';
    el.dmg.lastElementChild.textContent='';
    prev.hp = -1; prev.wname = ''; prev.ammoKey = ''; prev.gren = -1; prev.money = -1;
    prev.wave = ''; prev.left = ''; prev.crossOp = -1; mapT = 1;
    setScope(false);
    setStance('');
  }

  function drawMap(P, MAP, enemies, pickups) {
    const c = mapCtx, Wd = 340, h = Wd / 2, s = h / 75, cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    c.clearRect(0, 0, Wd, Wd); c.save(); c.beginPath(); c.arc(h, h, h - 2, 0, 7); c.clip();
    c.fillStyle = 'rgba(10,14,18,.7)'; c.fillRect(0, 0, Wd, Wd);
    c.translate(h, h); c.rotate(P.yaw); c.scale(s, s); c.translate(-P.pos.x, -P.pos.z);
    if (mobile) {
      c.fillStyle='#b7ad8e44';
      for(const road of MAP.roads) {
        if(road.axis==='x') c.fillRect(-240,road.c-road.w/2,480,road.w);
        else c.fillRect(road.c-road.w/2,-240,road.w,480);
      }
      for (const b of MAP.blocks) {
        c.fillStyle=b.green?'#49563ab0':'#77695470';
        c.fillRect(b.x0,b.z0,b.x1-b.x0,b.z1-b.z0);
      }
      c.fillStyle='#ddd4b733';
      for(const t of MAP.trees) {
        c.beginPath(); c.arc(t.x,t.z,2,0,7); c.fill();
      }
    }
    c.fillStyle = 'rgba(160,170,180,.5)';
    for (const b of MAP.buildings) {
      if (Math.abs(b.x - P.pos.x) > 150 || Math.abs(b.z - P.pos.z) > 150) continue;
      c.fillRect(b.x - b.w / 2, b.z - b.d / 2, b.w, b.d);
    }
    c.restore();
    if(mobile) {
      c.save(); c.translate(h,h); c.rotate(P.yaw);
      c.fillStyle='#ffcb77'; c.font='bold 33px sans-serif'; c.textAlign='center';
      c.fillText('N',0,-126);
      c.strokeStyle='#fff9'; c.lineWidth=4;
      for(let i=0;i<4;i++){
        c.rotate(Math.PI/2); c.beginPath(); c.moveTo(0,155); c.lineTo(0,169); c.stroke();
      }
      c.restore();
    }
    const dot = (wx, wz, color, r) => {
      const dx = wx - P.pos.x, dz = wz - P.pos.z;
      let x = (dx * cy - dz * sy) * s, y = (dx * sy + dz * cy) * s;
      const l = Math.hypot(x, y), m = h - 9;
      if (l > m) { x *= m / l; y *= m / l; }
      c.fillStyle = color; c.beginPath(); c.arc(h + x, h + y, r, 0, 7); c.fill();
    };
    for (const p of pickups) dot(p.mesh.position.x, p.mesh.position.z, p.type === 'supply' ? '#ffb347' : p.type === 'med' ? '#fff' : '#9fd36a', p.type === 'supply' ? 7 : 4);
    for (const e of enemies) if (e.alive) dot(e.group.position.x, e.group.position.z, e.drone ? '#ff9a3c' : '#ff4a3a', e.drone ? 4 : 5);
    c.fillStyle = '#e9e4d8'; c.beginPath(); const k=mobile?1.85:1;
    c.moveTo(h, h - 11*k); c.lineTo(h + 7*k, h + 8*k); c.lineTo(h, h + 4*k); c.lineTo(h - 7*k, h + 8*k); c.fill();
  }

  function update(dt, { S, P, W, enemies, pickups, MAP }) {
    setStance(!P.onGround ? '' : P.crouch ? 'crouch' : P.sprinting ? 'sprint' : '');
    const w = W[P.wi], hp = Math.max(0, Math.ceil(P.hp));
    if (hp !== prev.hp) {
      prev.hp = hp;
      el.hpfill.style.width = (hp / S.rules.hp * 100) + '%';
      el.hpnum.textContent = hp;
      if(mobile) el.hpnum.style.setProperty('--hp',(hp / S.rules.hp * 100)+'%');
      el.hpbar.classList.toggle('low', hp <= 30);
    }
    const wname = w.reloadT > 0 ? w.def.name + ' — RELOADING' : w.def.name;
    if (wname !== prev.wname) { prev.wname = wname; el.wname.textContent = wname; }

    const ammoKey = w.mag + '/' + w.reserve;
    if (ammoKey !== prev.ammoKey) {
      prev.ammoKey = ammoKey;
      el.ammo.innerHTML = `<b>${w.mag}</b> / ${w.reserve === Infinity ? '∞' : w.reserve}`;
      el.ammo.classList.toggle('low', w.mag <= w.def.mag * 0.2);
    }
    if(mobile && P.grenades!==prev.gren) document.querySelector('[data-act=grenade] small').textContent=P.grenades;
    if (P.grenades !== prev.gren) { prev.gren = P.grenades; el.gren.textContent = 'GRENADES × ' + P.grenades; }
    if (S.money !== prev.money) { prev.money = S.money; el.money.textContent = '$' + S.money.toLocaleString('en-US'); }

    const waveText = mobile ? `WAVE 0${Math.max(1,S.wave+1)} / 0${WAVES.length}` : S.wave < 0 ? 'STAND BY' : `WAVE ${S.wave + 1} / ${WAVES.length}`;
    if (waveText !== prev.wave) { prev.wave = waveText; el.wave.textContent = waveText; }
    const leftText = mobile && S.interT>0 ? '00:'+String(Math.ceil(S.interT)).padStart(2,'0') : S.interT > 0 ? `NEXT WAVE IN ${Math.ceil(S.interT)}s` : `HOSTILES ${S.alive + S.queue.length}`;
    if (leftText !== prev.left) { prev.left = leftText; el.left.textContent = leftText; }

    el.cross.style.setProperty('--gap', (P.ads ? 0 : 4 + P.bloom * 9 + Math.hypot(P.vel.x, P.vel.z) * 0.9) + 'px');
    const crossOp = w.reloadT > 0 ? 0.35 : 1;
    if (crossOp !== prev.crossOp) { prev.crossOp = crossOp; el.cross.style.opacity = crossOp; }

    if (bannerT > 0 && (bannerT -= dt) <= 0) el.banner.style.opacity = 0;
    if (radioT > 0 && (radioT -= dt) <= 0) el.radio.style.opacity = 0;
    if (tipT > 0 && (tipT -= dt) <= 0) el.tip.style.opacity = 0;
    hitT = Math.max(0, hitT - dt); el.hit.style.opacity = hitT > 0 ? 1 : 0;
    vignT = Math.max(0, vignT - dt); el.vign.style.opacity = Math.max(vignT, hp <= 30 ? 0.35 : 0);
    if(dmgT>0){
      dmgT=Math.max(0,dmgT-dt);
      const angle=dmgAng+P.yaw;
      el.dmg.style.opacity=Math.min(1,dmgT*2);
      el.dmg.style.transform=`rotate(${angle}rad)`;
      el.dmg.lastElementChild.style.transform=`rotate(${-angle}rad)`;
    }

    // Throttle minimap canvas redraw to ~20 FPS
    if ((mapT += dt) >= 0.05) { mapT = 0; drawMap(P, MAP, S.rules.name === 'Hardcore' ? [] : enemies, pickups); }
  }

  return { el, banner, radio, tip, feed, hitMarker, setHurt, setScope, reset, update };
}
