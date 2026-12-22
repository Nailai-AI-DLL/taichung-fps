import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { graphicsProfile, usesHDR } from '../src/graphics.js';
import { temporalLimit } from '../src/lighting.js';
import { pixelBudget } from '../src/mobile-performance.js';
import { createField } from '../src/weather.js';
import { stamped, MODULES } from '../scripts/stamp.mjs';

test('graphics preferences, overrides and unsupported presets', () => {
  assert.equal(graphicsProfile('').quality, 'medium');
  assert.equal(graphicsProfile('', 'low').quality, 'low');
  assert.equal(graphicsProfile('?quality=high', 'classic').quality, 'high');
  assert.equal(graphicsProfile('?look=classic&quality=low', 'high').classic, true);
  for (const bad of ['constructor', '__proto__', 'unsupported']) {
    assert.equal(graphicsProfile('?quality='+bad).quality, 'medium');
  }
  const low = graphicsProfile('?quality=low'), high = graphicsProfile('?quality=high');
  for (const key of ['shadow','samples','pixelRatio']) assert.ok(low[key] < high[key]);
});

test('grass and wetness use a reproducible field that wraps in both directions', () => {
  const field = createField(), second = createField();
  for (const [x,z] of [[0,0],[-18.75,9],[13.5,-13.5],[1.0625,2.375]]) {
    const value = field.at(x,z);
    assert.ok(value>=0 && value<=1);
    assert.equal(value,second.at(x,z));
    assert.ok(Math.abs(value-field.at(x+27,z-20))<1e-9);
  }
  assert.notEqual(field.at(0,0),field.at(1,1));
  field.texture.dispose();
  second.texture.dispose();
});

test('asset versions include scenery and nested loaders, exclude drafts, and track HTML edits', () => {
  const html = readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const assets = JSON.parse(html.match(/window\.ASSET_V = (\{.*?\});/)[1]);
  for (const name of ['sunset.hdr','grass.webp','grass-n.webp','asphalt.webp','asphalt-n.webp']) {
    assert.match(assets['assets/terrain/'+name],/^[a-f0-9]{8}$/);
  }
  assert.ok(!Object.keys(assets).some(p=>p.includes('/_wip/')));
  assert.ok(MODULES.includes('vendor/loaders/RGBELoader.js'));
  const build = page => page.match(/<span id="build">Build ([a-f0-9]+)<\/span>/)[1];
  assert.notEqual(build(html),build(stamped(html.replace('<title>', '<title>Test '))));
});

// Regression guard: HIGH once exceeded both limits on Retina displays and had less antialiasing than MEDIUM.
test('desktop HDR presets stay below the size where antialiasing switches off', () => {
  for (const quality of ['medium','high']) for (const [w,h,dpr] of [[1600,900,2],[1920,1080,2],[2560,1440,1],[3840,2160,1]]) {
    const profile = graphicsProfile('?quality='+quality), ratio = pixelBudget(profile,w,h,dpr);
    assert.ok(Math.ceil(w*ratio)*Math.ceil(h*ratio)<=temporalLimit, `${quality} ${w}x${h}@${dpr}`);
  }
  assert.equal(pixelBudget(graphicsProfile('?quality=high'),1920,1080,1),1);
});

test('only presets with their own HDR target skip canvas antialiasing', () => {
  const at = q => graphicsProfile('?quality='+q);
  assert.equal(usesHDR(at('medium'),true,true),true);
  assert.equal(usesHDR(at('high'),true,true),true);
  for (const args of [[at('low'),true,true],[at('classic'),true,true],[at('high'),true,false],[at('high'),false,false]]) assert.equal(usesHDR(...args),false);
});
