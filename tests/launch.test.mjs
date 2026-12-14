import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const manifest=JSON.parse(read('app.webmanifest'));
const html=read('index.html').toString();

test('standalone install metadata stays relative to the GitHub Pages repository',()=>{
  assert.equal(manifest.scope,'./');
  assert.equal(manifest.start_url,'./');
  assert.equal(manifest.display,'standalone');
  assert.ok(manifest.icons.some(i=>i.purpose==='maskable'));
  for(const icon of [...manifest.icons,{src:'assets/app/icon-180.png',sizes:'180x180'}]){
    const png=read(icon.src);
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);
  }
});

test('the worker can discover the stamped offline inventory and public social card',()=>{
  const {imports}=JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  assert.ok(imports['./src/launch.js']);
  const assets=JSON.parse(html.match(/window\.ASSET_V = (\{.*?\});/)[1]);
  assert.ok(assets['assets/app/dusk.jpg']);
  for(const tag of ['og:image','twitter:image']){
    assert.ok(html.includes(tag+'" content="https://nailai-ai-dll.github.io/taichung-fps/assets/app/share.jpg"'));
  }
  assert.equal(read('assets/app/share.jpg').readUInt16BE(0),0xffd8);
});
