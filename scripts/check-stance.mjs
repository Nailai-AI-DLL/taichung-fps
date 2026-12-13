import assert from 'node:assert/strict';
import { PLAYER } from '../src/config.js';

// Run in the regular no-pointer-lock Playwright session. Use the real input
// handlers and fixed steps so assertions do not depend on the display rate.
export async function checkStance(page) {
  const kb=page.keyboard;
  const selectors=page.locator('select[data-crouch-mode]');
  const modes=()=>selectors.evaluateAll(list=>list.map(el=>el.value));
  const restart=()=>page.evaluate(()=>{ __game.startGame(); __game.S.interT=300; });
  async function settled(name) {
    const result=await page.evaluate(()=>{
      const {P,MAP}=__game;
      __game.step(24);
      const icon=document.querySelector('#stance');
      return { crouch:P.crouch, sprint:P.sprinting, stance:P.stance, eye:P.eye,
        travel:MAP.playerStart.z-P.pos.z, icon:icon.dataset.stance, visible:!!icon.getClientRects().length };
    });
    const crouch=name==='crouch';
    assert.equal(result.crouch,crouch);
    assert.equal(result.sprint,name==='sprint');
    assert.equal(result.icon,name);
    assert.equal(result.visible,!!name);
    assert.ok(Math.abs(result.stance-Number(crouch))<.01);
    assert.ok(Math.abs(result.eye-(crouch?PLAYER.eyeCrouch:PLAYER.eye))<.03);
    return result.travel;
  }
  async function changeMode(value) {
    await kb.press('Escape');
    await page.locator('#pause select[data-crouch-mode]').selectOption(value);
    assert.deepEqual(await modes(),[value,value]);
    assert.equal(await page.evaluate(()=>localStorage.getItem('lastblock_crouch_mode')),value);
    await page.locator('#btnResume').click();
  }

  assert.deepEqual(await modes(),['hybrid','hybrid']);
  await restart();
  await kb.down('c');
  await kb.down('c'); // Repeat while held must not toggle back.
  await kb.up('c');
  await kb.down('w');
  assert.ok(await settled('crouch')>.4);
  await kb.up('w');
  await kb.press('ControlLeft');
  await settled('crouch');

  // Modal keystrokes must not change a latched pose.
  await kb.press('b');
  await kb.press('c');
  await kb.press('Escape');
  await settled('crouch');
  await kb.press('Escape');
  await kb.press('c');
  await page.locator('#btnResume').click();
  await settled('crouch');
  await kb.press('c');
  await settled('');

  await kb.down('w');
  await kb.down('ControlLeft');
  await settled('crouch');
  await kb.down('ShiftLeft');
  await settled('sprint');
  await kb.up('ShiftLeft');
  await kb.up('w');
  await settled(''); // Ctrl is still physically down, but sprint cancelled it.
  await kb.up('ControlLeft');
  await kb.down('ControlLeft');
  await settled('crouch');
  await kb.press('Escape');
  await kb.up('ControlLeft');
  await page.locator('#btnResume').click();
  await settled('');

  await kb.press('c');
  await kb.down('w');
  await kb.down('ShiftLeft');
  await settled('sprint');
  await kb.press('KeyC');
  await settled('crouch'); // A deliberate new C press has priority over a held sprint chord.
  await kb.up('ShiftLeft');
  await kb.up('w');
  await settled('crouch');

  // Keep down + up inside a single task to guarantee there is no game
  // frame between them, including on high-refresh-rate displays.
  await restart();
  const jump=await page.evaluate(()=>{
    const g=__game, {P}=g;
    function tap(code) {
      for(const type of ['keydown','keyup']) window.dispatchEvent(new KeyboardEvent(type,{code}));
    }
    tap('KeyC');
    g.step(5);
    const blend=P.stance;
    g.step(20);
    const low=P.crouch;
    tap('Space');
    g.step(6);
    const airborne=!P.onGround && P.pos.y>0 && !P.crouch && !document.querySelector('#stance').dataset.stance;
    g.step(37);
    return { blend, low, airborne, grounded:P.onGround, impact:P.landing };
  });
  assert.ok(jump.blend>0 && jump.blend<1 && jump.low && jump.airborne);
  assert.ok(jump.grounded && jump.impact>0 && jump.impact<=1);
  await settled('');

  await kb.press('c');
  await settled('crouch');
  await changeMode('hold');
  await settled('');
  await kb.down('c');
  await settled('crouch');
  await kb.up('c');
  await settled('');
  await changeMode('toggle');
  await kb.press('ControlRight');
  await settled('crouch');
  await restart();
  await settled('');
  await changeMode('hybrid');
  console.log('Crouch controls, sprint, jump and landing',jump);
}
